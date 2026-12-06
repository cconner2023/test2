import { deflateRaw, inflateRaw } from 'pako'
import { supabase } from '../supabase'
import { dbName } from '../idbEnv'
import { SIGNAL } from '../constants'
import { createLogger } from '../../Utilities/Logger'
import { base64ToBytes, bytesToBase64 } from '../base64Utils'
import {
  saveMessage,
  setOnMessageSaved,
  loadAllConversations,
  getAllTombstones,
  saveTombstone,
  getAllOriginTombstones,
  saveOriginTombstones,
} from './messageStore'
import { isCalendarEvent, routeCalendarEvent, initCalendarTombstones } from '../calendarRouting'
import { isMapOverlay, isMapFeature, routeMapOverlay, routeMapFeature, initOverlayTombstones } from '../mapOverlayRouting'
import {
  getAllOutsideEntityChannels,
  putOutsideEntityChannel,
  type OutsideEntityChannel,
} from '../outsideEntityChannelStore'
import type { StoredMessage } from './messageStore'
import { currentVaultCursor } from './vaultCursor'

const logger = createLogger('BackupService')

let _backupKey: CryptoKey | null = null

let _backupKeyReady: Promise<void> | null = null

const BACKUP_MASTER_SALT = new Uint8Array([
  0x41, 0x44, 0x54, 0x4d, 0x43, 0x2d, 0x42, 0x4b,
  0x55, 0x50, 0x2d, 0x4d, 0x41, 0x53, 0x54, 0x45,
  0x52, 0x2d, 0x4b, 0x45, 0x59, 0x2d, 0x53, 0x41,
  0x4c, 0x54, 0x2d, 0x56, 0x31, 0x2d, 0x30, 0x30,
])

let _backupTimer: ReturnType<typeof setTimeout> | null = null

let _firstDirtyAt: number | null = null

let _periodicTimer: ReturnType<typeof setInterval> | null = null

let _scheduledUserId: string | null = null

let _pagehideRegistered = false

let _hydrationComplete = false

let _restoreCompleted = false

let _restoreSettled: Promise<void> = new Promise(() => {})
let _resolveRestoreSettled: () => void = () => {}

let _restoredVaultWatermark: string | null = null

export function whenRestoreSettled(): Promise<void> {
  return _restoreSettled
}

export function getRestoredVaultWatermark(): string | null {
  return _restoredVaultWatermark
}

let _createBackupInFlight: Promise<void> | null = null

let _dirtySinceLastBackup = false

export function markHydrationComplete(): void {
  _hydrationComplete = true
}

const BACKUP_MAX_WAIT_MS = 30_000

const BACKUP_PERIODIC_MS = 60_000

const BACKUP_RETAIN_COUNT = 3

const BACKUP_KEY_DB = 'adtmc-backup-key'
const BACKUP_KEY_STORE = 'keys'
const BACKUP_KEY_ID = 'master'

const BACKUP_KEY_LEGACY_ID = 'master-legacy'

function openKeyDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName(BACKUP_KEY_DB), 1)
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(BACKUP_KEY_STORE)) {
        req.result.createObjectStore(BACKUP_KEY_STORE)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function persistKeyToIdb(key: CryptoKey): Promise<void> {
  const db = await openKeyDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(BACKUP_KEY_STORE, 'readwrite')
    tx.objectStore(BACKUP_KEY_STORE).put(key, BACKUP_KEY_ID)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
}

async function loadKeyFromIdb(): Promise<CryptoKey | null> {
  const db = await openKeyDb()
  const key = await new Promise<CryptoKey | null>((resolve, reject) => {
    const tx = db.transaction(BACKUP_KEY_STORE, 'readonly')
    const req = tx.objectStore(BACKUP_KEY_STORE).get(BACKUP_KEY_ID)
    req.onsuccess = () => resolve((req.result as CryptoKey) ?? null)
    req.onerror = () => reject(req.error)
  })
  db.close()
  return key
}

async function clearKeyFromIdb(): Promise<void> {
  const db = await openKeyDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(BACKUP_KEY_STORE, 'readwrite')
    const store = tx.objectStore(BACKUP_KEY_STORE)
    store.delete(BACKUP_KEY_ID)
    store.delete(BACKUP_KEY_LEGACY_ID)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
}

async function persistLegacyKeyToIdb(key: CryptoKey): Promise<void> {
  const db = await openKeyDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(BACKUP_KEY_STORE, 'readwrite')
    tx.objectStore(BACKUP_KEY_STORE).put(key, BACKUP_KEY_LEGACY_ID)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
}

async function loadLegacyKeyFromIdb(): Promise<CryptoKey | null> {
  const db = await openKeyDb()
  const key = await new Promise<CryptoKey | null>((resolve, reject) => {
    const tx = db.transaction(BACKUP_KEY_STORE, 'readonly')
    const req = tx.objectStore(BACKUP_KEY_STORE).get(BACKUP_KEY_LEGACY_ID)
    req.onsuccess = () => resolve((req.result as CryptoKey) ?? null)
    req.onerror = () => reject(req.error)
  })
  db.close()
  return key
}

async function clearLegacyKeyFromIdb(): Promise<void> {
  const db = await openKeyDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(BACKUP_KEY_STORE, 'readwrite')
    tx.objectStore(BACKUP_KEY_STORE).delete(BACKUP_KEY_LEGACY_ID)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
}

export function deriveAndStoreBackupKey(password: string, userId: string): Promise<void> {
  _backupKeyReady = (async () => {
    const enc = new TextEncoder()

    const userSaltBytes = enc.encode(userId)
    const combinedSalt = new Uint8Array(BACKUP_MASTER_SALT.length + userSaltBytes.length)
    combinedSalt.set(BACKUP_MASTER_SALT)
    combinedSalt.set(userSaltBytes, BACKUP_MASTER_SALT.length)

    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      enc.encode(password),
      'PBKDF2',
      false,
      ['deriveKey'],
    )
    _backupKey = await crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: combinedSalt as BufferSource,
        iterations: SIGNAL.BACKUP_PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    )
    persistKeyToIdb(_backupKey).catch(() =>
      logger.warn('Failed to persist backup key to IDB')
    )

    deriveLegacyBackupKey(password).then(legacyKey =>
      persistLegacyKeyToIdb(legacyKey).catch(() =>
        logger.warn('Failed to persist legacy backup key to IDB')
      )
    ).catch(() => {})
  })()
  return _backupKeyReady
}

async function deriveLegacyBackupKey(password: string): Promise<CryptoKey> {
  const enc = new TextEncoder()
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: BACKUP_MASTER_SALT as BufferSource,
      iterations: SIGNAL.BACKUP_PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export function clearBackupKey(): void {
  _backupKey = null
  _backupKeyReady = null
  _hydrationComplete = false
  _restoreCompleted = false
  _restoreSettled = new Promise(() => {})
  _restoredVaultWatermark = null
  _createBackupInFlight = null
  _firstDirtyAt = null
  _dirtySinceLastBackup = false
  _scheduledUserId = null
  if (_backupTimer) {
    clearTimeout(_backupTimer)
    _backupTimer = null
  }
  if (_periodicTimer) {
    clearInterval(_periodicTimer)
    _periodicTimer = null
  }

  setOnMessageSaved(null)
  clearKeyFromIdb().catch(() => {})
}

export const clearBackupPassword = clearBackupKey

async function deriveKeyFromPassword(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder()
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: SIGNAL.BACKUP_PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

async function encryptWithKey(data: Uint8Array, key: CryptoKey): Promise<{ salt: string; ciphertext: string }> {
  const salt = crypto.getRandomValues(new Uint8Array(32))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    data as BufferSource,
  )

  const combined = new Uint8Array(iv.length + encrypted.byteLength)
  combined.set(iv, 0)
  combined.set(new Uint8Array(encrypted), iv.length)
  return {
    salt: bytesToBase64(salt),
    ciphertext: bytesToBase64(combined),
  }
}

async function decryptWithKey(ciphertextB64: string, key: CryptoKey): Promise<Uint8Array> {
  const combined = base64ToBytes(ciphertextB64)
  const iv = combined.slice(0, 12)
  const ciphertext = combined.slice(12)
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    key,
    ciphertext,
  )
  return new Uint8Array(decrypted)
}

export async function decryptWithPassword(ciphertextB64: string, saltB64: string, password: string): Promise<Uint8Array> {
  const salt = base64ToBytes(saltB64)
  const combined = base64ToBytes(ciphertextB64)
  const iv = combined.slice(0, 12)
  const ciphertext = combined.slice(12)
  const key = await deriveKeyFromPassword(password, salt)
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    key,
    ciphertext,
  )
  return new Uint8Array(decrypted)
}

interface BackupPayloadV1 {
  version: 1
  createdAt: string
  messages: StoredMessage[]
}

interface BackupPayloadV2 {
  version: 2
  createdAt: string
  messages: StoredMessage[]
  tombstones: Record<string, string>
}

interface BackupPayloadV3 {
  version: 3
  createdAt: string
  messages: StoredMessage[]
  tombstones: Record<string, string>
  originTombstones: Record<string, string>
  outsideChannels?: OutsideEntityChannel[]
}

type BackupPayload = BackupPayloadV1 | BackupPayloadV2 | BackupPayloadV3

async function loadRawMessages(): Promise<StoredMessage[]> {
  const convos = await loadAllConversations()
  const all: StoredMessage[] = []
  for (const msgs of Object.values(convos)) {
    for (const msg of msgs) {
      all.push(msg as StoredMessage)
    }
  }

  all.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  return all
}

async function flushBackup(userId: string): Promise<void> {
  _firstDirtyAt = null
  if (_backupTimer) {
    clearTimeout(_backupTimer)
    _backupTimer = null
  }
  await createBackup(userId)
}

export async function createBackup(userId: string): Promise<boolean> {
  if (!_restoreCompleted) {
    logger.info('createBackup deferred — restoreBackup has not completed yet')
    return false
  }
  if (_createBackupInFlight) {
    try { await _createBackupInFlight } catch {  }

    return true
  }

  let uploaded = false
  _createBackupInFlight = (async () => {
    try {
      uploaded = await doCreateBackup(userId)
    } finally {
      _createBackupInFlight = null
    }
  })()
  try { await _createBackupInFlight } catch {  }
  return uploaded
}

async function doCreateBackup(userId: string): Promise<boolean> {
  try { if (_backupKeyReady) await _backupKeyReady } catch {  }
  if (!_backupKey) {
    try {
      _backupKey = await loadKeyFromIdb()
    } catch {  }
  }
  if (!_backupKey) {
    logger.warn('No backup key cached, skipping backup')
    return false
  }

  try {
    let messages = await loadRawMessages()
    if (messages.length === 0 && !_hydrationComplete) {
      logger.info('Skipping empty backup — hydration not yet complete')
      return false
    }

    if (messages.length > SIGNAL.BACKUP_MAX_MESSAGES) {
      messages = messages.slice(0, SIGNAL.BACKUP_MAX_MESSAGES)
    }

    const tombstones = await getAllTombstones()
    const originTombstones = await getAllOriginTombstones()

    const outsideChannels = await getAllOutsideEntityChannels().catch(() => [])

    const payload: BackupPayloadV3 = {
      version: 3,
      createdAt: new Date().toISOString(),
      messages,
      tombstones,
      originTombstones,
      ...(outsideChannels.length > 0 ? { outsideChannels } : {}),
    }

    let compressed = deflateRaw(new TextEncoder().encode(JSON.stringify(payload)))
    while (compressed.length > SIGNAL.BACKUP_MAX_BYTES && messages.length > 100) {
      messages = messages.slice(0, Math.floor(messages.length / 2))
      payload.messages = messages
      compressed = deflateRaw(new TextEncoder().encode(JSON.stringify(payload)))
    }

    const { salt, ciphertext } = await encryptWithKey(compressed, _backupKey)

    const { error } = await supabase
      .from('signal_backups')
      .insert({
        user_id: userId,
        salt,
        ciphertext,
        message_count: messages.length,
        backup_version: 3,
        created_at: new Date().toISOString(),

        vault_watermark: currentVaultCursor()?.createdAt ?? null,
      })

    if (error) {
      logger.warn('Failed to insert backup:', error.message)
      return false
    }
    logger.info(`Backup created: ${messages.length} messages, ${compressed.length} bytes compressed`)

    _dirtySinceLastBackup = false

    return true
  } catch (err) {
    logger.warn('Backup creation failed:', err)
    return false
  }
}

export async function exportHistoryForHandoff(): Promise<{
  messages: StoredMessage[]
  tombstones: Record<string, string>
  originTombstones: Record<string, string>
}> {
  let messages = await loadRawMessages()
  if (messages.length > SIGNAL.BACKUP_MAX_MESSAGES) {
    messages = messages.slice(0, SIGNAL.BACKUP_MAX_MESSAGES)
  }
  const tombstones = await getAllTombstones()
  const originTombstones = await getAllOriginTombstones()
  return { messages, tombstones, originTombstones }
}

const RESTORE_HARD_TIMEOUT_MS = 15_000

export async function restoreBackup(userId: string): Promise<void> {
  _restoreSettled = new Promise<void>(resolve => { _resolveRestoreSettled = resolve })
  _restoredVaultWatermark = null
  const hardTimeout = setTimeout(() => {
    if (!_restoreCompleted) {
      logger.warn(`restoreBackup hard-timeout after ${RESTORE_HARD_TIMEOUT_MS}ms — opening createBackup gate`)
      _restoreCompleted = true
    }
  }, RESTORE_HARD_TIMEOUT_MS)

  let usedLegacyKey = false
  try {
    try { await initCalendarTombstones(); await initOverlayTombstones() } catch (err) {
      logger.warn('initCalendarTombstones failed during restoreBackup:', err)
    }

    try { if (_backupKeyReady) await _backupKeyReady } catch {  }
    if (!_backupKey) {
      try {
        _backupKey = await loadKeyFromIdb()
      } catch {  }
    }
    if (!_backupKey) {
      logger.warn('No backup key cached, skipping restore')
      return
    }

    type SnapRow = { snapshot_id: string; salt: string; ciphertext: string; created_at: string; vault_watermark: string | null; message_count: number | null }

    const { data: allSnaps, error } = await supabase
      .from('signal_backups')
      .select('snapshot_id, salt, ciphertext, created_at, vault_watermark, message_count')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(BACKUP_RETAIN_COUNT * 3)

    if (error || !allSnaps || allSnaps.length === 0) {
      logger.info('No backup found for user')
      return
    }
    const recentSnaps = allSnaps.slice(0, BACKUP_RETAIN_COUNT)
    const richSnaps = [allSnaps.reduce((best, s) =>
      (s.message_count ?? 0) > (best.message_count ?? 0) ? s : best)]

    const snapshots: SnapRow[] = []
    const seenSnapIds = new Set<string>()
    for (const s of [...recentSnaps, ...(richSnaps ?? [])] as SnapRow[]) {
      if (seenSnapIds.has(s.snapshot_id)) continue
      seenSnapIds.add(s.snapshot_id)
      snapshots.push(s)
    }

    const legacyKey = await loadLegacyKeyFromIdb().catch(() => null)

    const mergedMessages: StoredMessage[] = []
    const seenMessageIds = new Set<string>()
    const mergedTombstones: Record<string, string> = {}
    const mergedOriginTombstones: Record<string, string> = {}
    const mergedOutsideChannels = new Map<string, OutsideEntityChannel>()
    let foldedCount = 0

    for (const snap of snapshots) {
      try {
        let compressed: Uint8Array
        try {
          compressed = await decryptWithKey(snap.ciphertext, _backupKey)
        } catch {
          if (!legacyKey) throw new Error('primary decrypt failed, no legacy key')
          compressed = await decryptWithKey(snap.ciphertext, legacyKey)
          usedLegacyKey = true
          logger.info('Restored backup using legacy key — will re-encrypt with current key')
        }

        const json = new TextDecoder().decode(inflateRaw(compressed))
        const candidate: BackupPayload = JSON.parse(json)
        if (![1, 2, 3].includes(candidate.version)) {
          logger.warn(`Unknown backup version ${candidate.version} in snapshot ${snap.created_at} — skipping`)
          continue
        }

        for (const msg of candidate.messages) {
          if (!msg?.id || seenMessageIds.has(msg.id)) continue
          seenMessageIds.add(msg.id)
          mergedMessages.push(msg)
        }
        if ((candidate.version === 2 || candidate.version === 3) && candidate.tombstones) {
          for (const [k, deletedAt] of Object.entries(candidate.tombstones)) {
            if (!mergedTombstones[k] || deletedAt > mergedTombstones[k]) mergedTombstones[k] = deletedAt
          }
        }
        if (candidate.version === 3 && candidate.originTombstones) {
          for (const [originId, deletedAt] of Object.entries(candidate.originTombstones)) {
            if (!mergedOriginTombstones[originId] || deletedAt > mergedOriginTombstones[originId]) {
              mergedOriginTombstones[originId] = deletedAt
            }
          }
        }

        if (candidate.version === 3 && Array.isArray(candidate.outsideChannels)) {
          for (const ch of candidate.outsideChannels) {
            if (ch?.entity_id && !mergedOutsideChannels.has(ch.entity_id)) {
              mergedOutsideChannels.set(ch.entity_id, ch)
            }
          }
        }
        if (snap.vault_watermark && (!_restoredVaultWatermark || snap.vault_watermark > _restoredVaultWatermark)) {
          _restoredVaultWatermark = snap.vault_watermark
        }
        foldedCount++
      } catch (e) {
        logger.warn(`Snapshot at ${snap.created_at} failed to decrypt/parse, skipping:`, e instanceof Error ? e.message : e)
      }
    }

    if (foldedCount === 0) {
      logger.warn(`All ${snapshots.length} snapshot(s) failed to restore`)
      return
    }
    if (foldedCount > 1) {
      logger.info(`Folded ${mergedMessages.length} messages from ${foldedCount} snapshots`)
    }

    const localTombstones = await getAllTombstones().catch(() => ({} as Record<string, string>))
    for (const entityId of [...mergedOutsideChannels.keys()]) {
      if (mergedTombstones[entityId] || localTombstones[entityId]) mergedOutsideChannels.delete(entityId)
    }

    const payload: BackupPayloadV3 = {
      version: 3,
      createdAt: new Date().toISOString(),
      messages: mergedMessages,
      tombstones: mergedTombstones,
      originTombstones: mergedOriginTombstones,
      ...(mergedOutsideChannels.size > 0 ? { outsideChannels: [...mergedOutsideChannels.values()] } : {}),
    }

    if (payload.outsideChannels) {
      for (const ch of payload.outsideChannels) {
        await putOutsideEntityChannel(ch).catch(() => {})
      }
      logger.info(`Restored ${payload.outsideChannels.length} outbound outside-contact channels`)
    }

    let restored = 0

    if (payload.tombstones) {
      for (const [conversationKey, deletedAt] of Object.entries(payload.tombstones)) {
        await saveTombstone(conversationKey, deletedAt)
      }
      logger.info(`Restored ${Object.keys(payload.tombstones).length} conversation tombstones`)
    }
    if (payload.version === 3 && payload.originTombstones) {
      const originEntries = Object.entries(payload.originTombstones)

      const byDeletedAt = new Map<string, string[]>()
      for (const [originId, deletedAt] of originEntries) {
        const bucket = byDeletedAt.get(deletedAt) ?? []
        bucket.push(originId)
        byDeletedAt.set(deletedAt, bucket)
      }
      for (const [deletedAt, originIds] of byDeletedAt) {
        await saveOriginTombstones(originIds, deletedAt)
      }
      logger.info(`Restored ${originEntries.length} origin tombstones`)
    }

    const deletedEventIds = new Set<string>()
    const deletedOverlayIds = new Set<string>()
    const deletedFeatureKeys = new Set<string>()
    for (const msg of payload.messages) {
      if (isCalendarEvent(msg.content) && msg.content.action === 'delete') {
        deletedEventIds.add(msg.content.data.id)
      } else if (isMapOverlay(msg.content) && msg.content.action === 'delete') {
        deletedOverlayIds.add(msg.content.data.id)
      } else if (isMapFeature(msg.content) && msg.content.action === 'delete') {
        deletedFeatureKeys.add(`${msg.content.data.overlay_id}::${msg.content.data.feature.id}`)
      }
    }

    for (const msg of payload.messages) {
      if (msg.content?.type === 'reaction' || msg.plaintext === '[reaction]') {
        continue
      }
      await saveMessage(msg, userId, { preserveReadAt: true })

      if (isCalendarEvent(msg.content)) {
        if (msg.content.action === 'delete' || !deletedEventIds.has(msg.content.data.id)) {
          routeCalendarEvent(msg.content)
        }
      } else if (isMapOverlay(msg.content)) {
        if (msg.content.action === 'delete' || !deletedOverlayIds.has(msg.content.data.id)) {
          await routeMapOverlay(msg.content).catch(() => {})
        }
      } else if (isMapFeature(msg.content)) {
        const key = `${msg.content.data.overlay_id}::${msg.content.data.feature.id}`
        if (msg.content.action === 'delete' || !deletedFeatureKeys.has(key)) {
          await routeMapFeature(msg.content).catch(() => {})
        }
      }
      restored++
    }

    logger.info(`Restored ${restored} messages from backup`)

    if (restored > 0) {
      window.dispatchEvent(new CustomEvent('backup-restored'))
    }
  } catch (err) {
    logger.warn('Backup restore failed:', err)
  } finally {
    _restoreCompleted = true
    clearTimeout(hardTimeout)
    _resolveRestoreSettled()
  }

  if (usedLegacyKey) {
    createBackup(userId).catch(() => {})
    clearLegacyKeyFromIdb().catch(() => {})
  }
}

export async function applyHistoryFromHandoff(
  userId: string,
  history: { messages: StoredMessage[]; tombstones: Record<string, string>; originTombstones: Record<string, string> }
): Promise<number> {
  for (const [conversationKey, deletedAt] of Object.entries(history.tombstones)) {
    await saveTombstone(conversationKey, deletedAt)
  }
  const byDeletedAt = new Map<string, string[]>()
  for (const [originId, deletedAt] of Object.entries(history.originTombstones)) {
    const bucket = byDeletedAt.get(deletedAt) ?? []
    bucket.push(originId)
    byDeletedAt.set(deletedAt, bucket)
  }
  for (const [deletedAt, originIds] of byDeletedAt) {
    await saveOriginTombstones(originIds, deletedAt)
  }

  const deletedEventIds = new Set<string>()
  const deletedOverlayIds = new Set<string>()
  const deletedFeatureKeys = new Set<string>()
  for (const msg of history.messages) {
    if (isCalendarEvent(msg.content) && msg.content.action === 'delete') {
      deletedEventIds.add(msg.content.data.id)
    } else if (isMapOverlay(msg.content) && msg.content.action === 'delete') {
      deletedOverlayIds.add(msg.content.data.id)
    } else if (isMapFeature(msg.content) && msg.content.action === 'delete') {
      deletedFeatureKeys.add(`${msg.content.data.overlay_id}::${msg.content.data.feature.id}`)
    }
  }

  let applied = 0
  for (const msg of history.messages) {
    if (msg.content?.type === 'reaction' || msg.plaintext === '[reaction]') continue
    await saveMessage(msg, userId, { preserveReadAt: true })
    if (isCalendarEvent(msg.content)) {
      if (msg.content.action === 'delete' || !deletedEventIds.has(msg.content.data.id)) {
        routeCalendarEvent(msg.content)
      }
    } else if (isMapOverlay(msg.content)) {
      if (msg.content.action === 'delete' || !deletedOverlayIds.has(msg.content.data.id)) {
        await routeMapOverlay(msg.content).catch(() => {})
      }
    } else if (isMapFeature(msg.content)) {
      const key = `${msg.content.data.overlay_id}::${msg.content.data.feature.id}`
      if (msg.content.action === 'delete' || !deletedFeatureKeys.has(key)) {
        await routeMapFeature(msg.content).catch(() => {})
      }
    }
    applied++
  }
  if (applied > 0) window.dispatchEvent(new CustomEvent('backup-restored'))
  logger.info(`Applied ${applied} messages from device handoff`)
  return applied
}

export async function deleteBackup(userId: string): Promise<void> {
  try {
    const { error } = await supabase
      .from('signal_backups')
      .delete()
      .eq('user_id', userId)

    if (error) {
      logger.warn('Failed to delete backup:', error.message)
    }
  } catch (err) {
    logger.warn('Backup deletion failed:', err)
  }
}

export function scheduleBackup(userId: string): void {
  _scheduledUserId = userId

  _dirtySinceLastBackup = true

  setOnMessageSaved(scheduleBackup)

  if (_firstDirtyAt === null) {
    _firstDirtyAt = Date.now()
  }

  const elapsed = Date.now() - _firstDirtyAt
  if (elapsed >= BACKUP_MAX_WAIT_MS) {
    flushBackup(userId).catch(err => logger.warn('Max-wait backup failed:', err))
    return
  }

  if (_backupTimer) clearTimeout(_backupTimer)
  const delay = Math.min(SIGNAL.BACKUP_DEBOUNCE_MS, BACKUP_MAX_WAIT_MS - elapsed)
  _backupTimer = setTimeout(() => {
    _backupTimer = null
    flushBackup(userId).catch(err => logger.warn('Scheduled backup failed:', err))
  }, delay)

  if (!_periodicTimer) {
    _periodicTimer = setInterval(() => {
      if (_scheduledUserId && _dirtySinceLastBackup) {
        createBackup(_scheduledUserId).catch(err => logger.warn('Periodic backup failed:', err))
      }
    }, BACKUP_PERIODIC_MS)
  }

  if (!_pagehideRegistered && typeof window !== 'undefined') {
    _pagehideRegistered = true
    window.addEventListener('pagehide', () => {
      if (_scheduledUserId) {
        flushBackup(_scheduledUserId).catch(() => {})
      }
    })
  }
}
