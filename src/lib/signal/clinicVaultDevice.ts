import { createLogger } from '../../Utilities/Logger'
import { uint8ToBase64, base64ToUint8 } from '../../Utilities/textCodec'
import { bytesToHex, hexToBytes } from '../cryptoUtils'
import { supabase } from '../supabase'
import { SIGNAL } from '../constants'
import { ok, err, type Result } from '../result'
import { unseal } from './sealedSender'
import { x3dhRespond } from './x3dh'
import { initReceiver, ratchetDecrypt } from './ratchet'
import { uploadKeyBundle, registerDevice } from './signalService'
import { isCalendarEvent, routeCalendarEvent, initCalendarTombstones, publishFullReplayLiveIds, poisonFullReplayReconcile, snapshotCalendarEvents, loadSnapshotCalendarEvents, applyCalendarTombstones, getTombstones } from '../calendarRouting'
import { isMapOverlay, isMapFeature, routeMapOverlay, routeMapFeature, initOverlayTombstones, loadSnapshotOverlays, snapshotOverlays, applyOverlayTombstones, getOverlayTombstones } from '../mapOverlayRouting'
import {
  isPropertyEvent, routePropertyEvent, initPropertyTombstones,
  snapshotPropertyItems, snapshotPropertyZones, snapshotPropertyCustody, snapshotPropertyDiscrepancies, snapshotPropertyTags,
  loadSnapshotPropertyItems, loadSnapshotPropertyZones, loadSnapshotPropertyCustody, loadSnapshotPropertyDiscrepancies, loadSnapshotPropertyTags,
  applyItemTombstones, applyZoneTombstones, applyCustodyTombstones, getItemTombstones, getZoneTombstones, getCustodyTombstones,
  type PropertyTagsSnapshot,
} from '../propertyEventRouting'
import {
  isAuditEvent, routeAuditEvent, initAuditTombstones,
  snapshotAuditEvents, loadSnapshotAuditEvents, applyAuditTombstones, getAuditTombstones,
} from '../auditRouting'
import { isReadinessSummary, routeReadinessSummary } from '../echelonRouting'
import { getEchelonSummaries, type LocalAuditLog } from '../offlineDb'
import type { EchelonReadinessSummary } from '../echelonSummary'
import type { CalendarEventContent, MapOverlayContent, MapFeatureContent, PropertyEventContent, AuditEventContent, ReadinessSummaryContent } from './messageContent'
import { parseMessageContent } from './messageContent'
import { deflateRaw, inflateRaw } from 'pako'
import { getCachedClinicSnapshot, putCachedClinicSnapshot, clearCachedClinicSnapshot } from './clinicSnapshotCache'
import type { CalendarEvent } from '../../Types/CalendarTypes'
import type { LocalMapOverlay } from '../../Types/MapOverlayTypes'
import type { LocalPropertyItem, LocalPropertyLocation, LocalCustodyEntry, LocalDiscrepancy } from '../../Types/PropertyTypes'
import type { PublicKeyBundle, InitialMessage, EncryptedMessage, RatchetState } from './types'
import type { SignalMessageRow } from './transportTypes'
import type { SealedEnvelope } from './sealedSender'
import type { Database } from '../../Types/database.types.generated'
import { SYSTEM_USER_ID } from './systemConstants'

const logger = createLogger('ClinicVault')

export const CLINIC_VAULT_DEVICE_ID = 'vault'
const KDF_ITERATIONS = 600_000
const PREKEY_BATCH_SIZE = 500

interface StoredSignedPreKey {
  keyId: number
  privateKey: JsonWebKey
  publicKey: JsonWebKey
  publicKeyBase64: string
  signature: string
  createdAt: string
}

interface VaultBlobPlaintext {
  signingPrivateKey: JsonWebKey
  signingPublicKey: JsonWebKey
  dhPrivateKey: JsonWebKey
  dhPublicKey: JsonWebKey
  signingPublicKeyBase64: string
  dhPublicKeyBase64: string
  signedPreKey: StoredSignedPreKey
  previousSignedPreKeys?: StoredSignedPreKey[]
  preKeys: Array<{
    keyId: number
    privateKey: JsonWebKey
    publicKey: JsonWebKey
    publicKeyBase64: string
  }>
  nextPreKeyId: number
}

interface ImportedSignedPreKey {
  keyId: number
  privateKey: CryptoKey
  publicKey: CryptoKey
  publicKeyBase64: string
  signature: string
  createdAt: string
}

interface VaultPrivateKeys {
  signingPrivateKey: CryptoKey
  signingPublicKey: CryptoKey
  dhPrivateKey: CryptoKey
  dhPublicKey: CryptoKey
  signingPublicKeyBase64: string
  dhPublicKeyBase64: string
  signedPreKey: ImportedSignedPreKey
  previousSignedPreKeys: ImportedSignedPreKey[]
  preKeys: Array<{
    keyId: number
    privateKey: CryptoKey
    publicKey: CryptoKey
    publicKeyBase64: string
  }>
  nextPreKeyId: number
}

interface VaultDeviceKeysRow {
  user_id: string
  encrypted_blob: string
  salt: string
  iv: string
  kdf_iterations: number
  version: number
}

const clinicVaultKeys = new Map<string, CryptoKey>()

async function deriveWrappingKey(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number
): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  )
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

async function encryptBlob(
  plaintext: VaultBlobPlaintext,
  password: string
): Promise<{ encryptedBlob: string; salt: string; iv: string }> {
  const salt = crypto.getRandomValues(new Uint8Array(32))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const wrappingKey = await deriveWrappingKey(password, salt, KDF_ITERATIONS)
  const ptBytes = new TextEncoder().encode(JSON.stringify(plaintext))
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, wrappingKey, ptBytes)
  return {
    encryptedBlob: uint8ToBase64(new Uint8Array(ciphertext)),
    salt: bytesToHex(salt),
    iv: uint8ToBase64(iv),
  }
}

async function decryptBlob(
  encryptedBlob: string,
  iv: string,
  wrappingKey: CryptoKey
): Promise<VaultBlobPlaintext> {
  const ciphertext = base64ToUint8(encryptedBlob)
  const ivBytes = base64ToUint8(iv)
  const ptBuffer = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: ivBytes },
    wrappingKey,
    ciphertext
  )
  return JSON.parse(new TextDecoder().decode(ptBuffer)) as VaultBlobPlaintext
}

async function generateDhPair(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: SIGNAL.CURVE },
    true,
    ['deriveKey', 'deriveBits']
  )
}

async function generateSigningPair(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: SIGNAL.CURVE },
    true,
    ['sign', 'verify']
  )
}

async function exportPubKey(key: CryptoKey, format: 'raw' | 'spki' = 'raw'): Promise<string> {
  const exported = await crypto.subtle.exportKey(format, key)
  return uint8ToBase64(new Uint8Array(exported))
}

async function signBytes(privateKey: CryptoKey, data: Uint8Array): Promise<string> {
  const sig = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    privateKey,
    data as BufferSource
  )
  return uint8ToBase64(new Uint8Array(sig))
}

async function importSignedPreKey(spk: StoredSignedPreKey): Promise<ImportedSignedPreKey> {
  const [priv, pub] = await Promise.all([
    crypto.subtle.importKey('jwk', spk.privateKey, { name: 'ECDH', namedCurve: SIGNAL.CURVE }, true, ['deriveKey', 'deriveBits']),
    crypto.subtle.importKey('jwk', spk.publicKey, { name: 'ECDH', namedCurve: SIGNAL.CURVE }, true, []),
  ])
  return {
    keyId: spk.keyId,
    privateKey: priv,
    publicKey: pub,
    publicKeyBase64: spk.publicKeyBase64,
    signature: spk.signature,
    createdAt: spk.createdAt,
  }
}

async function importVaultKeys(blob: VaultBlobPlaintext): Promise<VaultPrivateKeys> {
  const [signingPriv, signingPub, dhPriv, dhPub] = await Promise.all([
    crypto.subtle.importKey('jwk', blob.signingPrivateKey, { name: 'ECDSA', namedCurve: SIGNAL.CURVE }, true, ['sign']),
    crypto.subtle.importKey('jwk', blob.signingPublicKey, { name: 'ECDSA', namedCurve: SIGNAL.CURVE }, true, ['verify']),
    crypto.subtle.importKey('jwk', blob.dhPrivateKey, { name: 'ECDH', namedCurve: SIGNAL.CURVE }, true, ['deriveKey', 'deriveBits']),
    crypto.subtle.importKey('jwk', blob.dhPublicKey, { name: 'ECDH', namedCurve: SIGNAL.CURVE }, true, []),
  ])

  const currentSpk = await importSignedPreKey(blob.signedPreKey)

  const previousSpks = await Promise.all(
    (blob.previousSignedPreKeys ?? []).map(importSignedPreKey)
  )

  const preKeys = await Promise.all(blob.preKeys.map(async pk => ({
    keyId: pk.keyId,
    privateKey: await crypto.subtle.importKey('jwk', pk.privateKey, { name: 'ECDH', namedCurve: SIGNAL.CURVE }, true, ['deriveKey', 'deriveBits']),
    publicKey: await crypto.subtle.importKey('jwk', pk.publicKey, { name: 'ECDH', namedCurve: SIGNAL.CURVE }, true, []),
    publicKeyBase64: pk.publicKeyBase64,
  })))

  return {
    signingPrivateKey: signingPriv,
    signingPublicKey: signingPub,
    dhPrivateKey: dhPriv,
    dhPublicKey: dhPub,
    signingPublicKeyBase64: blob.signingPublicKeyBase64,
    dhPublicKeyBase64: blob.dhPublicKeyBase64,
    signedPreKey: currentSpk,
    previousSignedPreKeys: previousSpks,
    preKeys,
    nextPreKeyId: blob.nextPreKeyId,
  }
}

export type ClinicVaultRow = Database['public']['Tables']['vault_device_keys']['Row']

export async function readClinicVaultRow(clinicId: string): Promise<Result<ClinicVaultRow | null>> {
  const { data, error } = await supabase
    .from('vault_device_keys')
    .select('*')
    .eq('user_id', clinicId)
    .maybeSingle()
  if (error) return err(error.message)
  return ok(data)
}

export async function deriveAndCacheClinicVaultKey(
  clinicId: string,
  encryptionKey: string,
  knownRow?: ClinicVaultRow | null,
): Promise<void> {
  const data = knownRow !== undefined ? knownRow : (await supabase
    .from('vault_device_keys')
    .select('salt, kdf_iterations')
    .eq('user_id', clinicId)
    .maybeSingle()).data

  if (!data) return

  const saltBytes = hexToBytes(data.salt)
  clinicVaultKeys.set(clinicId, await deriveWrappingKey(encryptionKey, saltBytes, data.kdf_iterations))
  logger.info('Clinic vault wrapping key cached')
}

export function clearClinicVaultKey(clinicId?: string): void {
  if (clinicId) clinicVaultKeys.delete(clinicId)
  else clinicVaultKeys.clear()
  void clearCachedClinicSnapshot(clinicId)
}

interface ClinicVaultMaterial {
  encryptedBlob: string
  salt: string
  iv: string
  signingPubBase64: string
  dhPubBase64: string
  spkPubBase64: string
  spkSignature: string
  publicPreKeys: { keyId: number; publicKey: string }[]
}

async function generateClinicVaultMaterial(encryptionKey: string): Promise<ClinicVaultMaterial> {
  const [signingPair, dhPair] = await Promise.all([
    generateSigningPair(),
    generateDhPair(),
  ])
  const [signingPubBase64, dhPubBase64] = await Promise.all([
    exportPubKey(signingPair.publicKey, 'spki'),
    exportPubKey(dhPair.publicKey, 'raw'),
  ])

  const spkPair = await generateDhPair()
  const spkPubBase64 = await exportPubKey(spkPair.publicKey, 'raw')
  const spkSignature = await signBytes(signingPair.privateKey, base64ToUint8(spkPubBase64))

  const preKeys: VaultBlobPlaintext['preKeys'] = []
  for (let i = 1; i <= PREKEY_BATCH_SIZE; i++) {
    const pair = await generateDhPair()
    const pubBase64 = await exportPubKey(pair.publicKey, 'raw')
    preKeys.push({
      keyId: i,
      privateKey: await crypto.subtle.exportKey('jwk', pair.privateKey),
      publicKey: await crypto.subtle.exportKey('jwk', pair.publicKey),
      publicKeyBase64: pubBase64,
    })
  }

  const blob: VaultBlobPlaintext = {
    signingPrivateKey: await crypto.subtle.exportKey('jwk', signingPair.privateKey),
    signingPublicKey: await crypto.subtle.exportKey('jwk', signingPair.publicKey),
    dhPrivateKey: await crypto.subtle.exportKey('jwk', dhPair.privateKey),
    dhPublicKey: await crypto.subtle.exportKey('jwk', dhPair.publicKey),
    signingPublicKeyBase64: signingPubBase64,
    dhPublicKeyBase64: dhPubBase64,
    signedPreKey: {
      keyId: 1,
      privateKey: await crypto.subtle.exportKey('jwk', spkPair.privateKey),
      publicKey: await crypto.subtle.exportKey('jwk', spkPair.publicKey),
      publicKeyBase64: spkPubBase64,
      signature: spkSignature,
      createdAt: new Date().toISOString(),
    },
    previousSignedPreKeys: [],
    preKeys,
    nextPreKeyId: PREKEY_BATCH_SIZE + 1,
  }

  const { encryptedBlob, salt, iv } = await encryptBlob(blob, encryptionKey)

  return {
    encryptedBlob, salt, iv,
    signingPubBase64, dhPubBase64, spkPubBase64, spkSignature,
    publicPreKeys: preKeys.map(pk => ({ keyId: pk.keyId, publicKey: pk.publicKeyBase64 })),
  }
}

export async function provisionClinicVaultAsAdmin(
  clinicId: string,
  encryptionKey: string,
): Promise<Result<void>> {
  logger.info('Provisioning clinic vault device via admin RPC')

  const m = await generateClinicVaultMaterial(encryptionKey)

  const { error } = await supabase.rpc('admin_provision_clinic_vault', {
    p_clinic_id: clinicId,
    p_encrypted_blob: m.encryptedBlob,
    p_salt: m.salt,
    p_iv: m.iv,
    p_kdf_iterations: KDF_ITERATIONS,
    p_version: 1,
    p_identity_signing_key: m.signingPubBase64,
    p_identity_dh_key: m.dhPubBase64,
    p_signed_pre_key_id: 1,
    p_signed_pre_key: m.spkPubBase64,
    p_signed_pre_key_sig: m.spkSignature,
    p_one_time_pre_keys: m.publicPreKeys,
    p_device_label: 'Clinic Vault',
  })

  if (error) {
    const detail = error.message || error.details || error.hint || error.code || JSON.stringify(error)
    logger.error('admin_provision_clinic_vault failed:', detail, error)
    return err(detail)
  }

  logger.info('Clinic vault device provisioned via admin RPC')
  return ok(undefined)
}

export async function ensureClinicVaultExists(
  clinicId: string,
  encryptionKey: string,
  knownRow?: ClinicVaultRow | null,
): Promise<Result<void>> {
  const { data, error: existsError } = knownRow !== undefined
    ? { data: knownRow, error: null }
    : await supabase
        .from('vault_device_keys')
        .select('user_id')
        .eq('user_id', clinicId)
        .maybeSingle()

  if (existsError) {
    logger.error('Clinic vault existence check failed — refusing to (re)provision:', existsError)
    return err(existsError.message)
  }

  if (data) {
    await registerDevice(clinicId, CLINIC_VAULT_DEVICE_ID, 'Clinic Vault')
    return ok(undefined)
  }

  logger.info('Provisioning clinic vault device')

  const m = await generateClinicVaultMaterial(encryptionKey)

  const { error: vaultError } = await supabase
    .from('vault_device_keys')
    .insert({
      user_id: clinicId,
      encrypted_blob: m.encryptedBlob,
      salt: m.salt,
      iv: m.iv,
      kdf_iterations: KDF_ITERATIONS,
      version: 1,
      updated_at: new Date().toISOString(),
    })

  if (vaultError) {
    if (vaultError.code === '23505') {
      logger.warn('Clinic vault already exists (insert raced) — adopting existing vault, not overwriting')
      await registerDevice(clinicId, CLINIC_VAULT_DEVICE_ID, 'Clinic Vault')
      return ok(undefined)
    }
    logger.error('Failed to store clinic vault keys:', vaultError)
    return err(vaultError.message)
  }

  const publicBundle: PublicKeyBundle = {
    userId: clinicId,
    deviceId: CLINIC_VAULT_DEVICE_ID,
    identitySigningKey: m.signingPubBase64,
    identityDhKey: m.dhPubBase64,
    signedPreKey: { keyId: 1, publicKey: m.spkPubBase64, signature: m.spkSignature },
    oneTimePreKeys: m.publicPreKeys,
  }

  const uploadResult = await uploadKeyBundle(publicBundle)
  if (!uploadResult.ok) return uploadResult

  await registerDevice(clinicId, CLINIC_VAULT_DEVICE_ID, 'Clinic Vault')

  logger.info('Clinic vault device provisioned')
  return ok(undefined)
}

const VAULT_PURGE_MAX_FAIL_RATIO = 0.10

export interface ClinicDrainOptions {
  publishReconcile?: boolean
  vaultRow?: ClinicVaultRow
}

const CLINIC_SNAPSHOT_PAYLOAD_VERSION = 6
const CLINIC_SNAPSHOT_RETAIN = 3

interface ClinicSnapshotPayload {
  v: number
  watermark: string
  events: CalendarEvent[]
  overlays: LocalMapOverlay[]
  tombstones?: string[]
  overlayTombstones?: string[]
  propertyItemTombstones?: string[]
  propertyZoneTombstones?: string[]
  propertyCustodyTombstones?: string[]
  propertyItems?: LocalPropertyItem[]
  propertyZones?: LocalPropertyLocation[]
  propertyCustody?: LocalCustodyEntry[]
  propertyDiscrepancies?: LocalDiscrepancy[]
  propertyTags?: PropertyTagsSnapshot[]
  echelonSummaries?: EchelonReadinessSummary[]
  auditEvents?: LocalAuditLog[]
  auditTombstones?: string[]
}

interface LoadedClinicSnapshot {
  version: number
  payload: ClinicSnapshotPayload
}

type ClinicSnapshotRead =
  | { state: 'loaded'; snapshot: LoadedClinicSnapshot }
  | { state: 'absent' }
  | { state: 'unreadable' }

async function sealClinicSnapshot(payload: ClinicSnapshotPayload, key: CryptoKey): Promise<{ salt: string; ciphertext: string }> {
  const compressed = deflateRaw(new TextEncoder().encode(JSON.stringify(payload)))
  const salt = crypto.getRandomValues(new Uint8Array(32))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, compressed as BufferSource)
  const combined = new Uint8Array(iv.length + encrypted.byteLength)
  combined.set(iv, 0)
  combined.set(new Uint8Array(encrypted), iv.length)
  return { salt: uint8ToBase64(salt), ciphertext: uint8ToBase64(combined) }
}

async function openClinicSnapshot(ciphertextB64: string, key: CryptoKey): Promise<ClinicSnapshotPayload> {
  const combined = base64ToUint8(ciphertextB64)
  const iv = combined.slice(0, 12)
  const ct = combined.slice(12)
  const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct as BufferSource)
  const json = new TextDecoder().decode(inflateRaw(new Uint8Array(decrypted)))
  return JSON.parse(json) as ClinicSnapshotPayload
}

async function readClinicSnapshot(clinicId: string, key: CryptoKey): Promise<ClinicSnapshotRead> {
  const cached = await getCachedClinicSnapshot(clinicId)
  if (cached) {
    const { data: head, error: headError } = await supabase
      .from('signal_backups')
      .select('snapshot_id, backup_version')
      .eq('user_id', clinicId)
      .order('backup_version', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (!headError && head && head.snapshot_id === cached.snapshotId && head.backup_version === cached.version) {
      try {
        const payload = await openClinicSnapshot(cached.ciphertext, key)
        return { state: 'loaded', snapshot: { version: cached.version, payload } }
      } catch (e) {
        logger.warn('Cached clinic snapshot unopenable, refetching:', e)
      }
    }
  }
  const { data, error } = await supabase
    .from('signal_backups')
    .select('ciphertext, backup_version, snapshot_id')
    .eq('user_id', clinicId)
    .order('backup_version', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) {
    logger.warn('Clinic snapshot unreadable — skipping snapshot write this pass:', error.message)
    return { state: 'unreadable' }
  }
  if (!data) return { state: 'absent' }
  try {
    const payload = await openClinicSnapshot(data.ciphertext, key)
    await putCachedClinicSnapshot({
      clinicId,
      snapshotId: data.snapshot_id,
      version: data.backup_version,
      ciphertext: data.ciphertext,
    })
    return { state: 'loaded', snapshot: { version: data.backup_version, payload } }
  } catch (e) {
    logger.warn('Clinic snapshot undecryptable — falling back to archive replay:', e)
    return { state: 'unreadable' }
  }
}

async function writeClinicSnapshot(
  clinicId: string,
  payload: ClinicSnapshotPayload,
  expectedVersion: number,
  key: CryptoKey,
): Promise<number> {
  const sealed = await sealClinicSnapshot(payload, key)
  const { data, error } = await supabase.rpc('write_clinic_snapshot', {
    p_clinic_id: clinicId,
    p_ciphertext: sealed.ciphertext,
    p_salt: sealed.salt,
    p_event_count: payload.events.length,
    p_expected_version: expectedVersion,
    p_retain: CLINIC_SNAPSHOT_RETAIN,
  })
  if (error) {
    logger.warn('write_clinic_snapshot failed:', error.message)
    return -1
  }
  const newVersion = typeof data === 'number' ? data : -1
  if (newVersion > 0) {
    const { data: row } = await supabase
      .from('signal_backups')
      .select('snapshot_id')
      .eq('user_id', clinicId)
      .eq('backup_version', newVersion)
      .maybeSingle()
    if (row) {
      await putCachedClinicSnapshot({
        clinicId,
        snapshotId: row.snapshot_id,
        version: newVersion,
        ciphertext: sealed.ciphertext,
      })
    }
  }
  return newVersion
}

export async function processClinicVaultMessages(
  clinicId: string,
  opts: ClinicDrainOptions = {},
): Promise<number> {
  await initCalendarTombstones()
  await initOverlayTombstones()
  await initPropertyTombstones()
  await initAuditTombstones()

  const vaultRow = opts.vaultRow ?? (await supabase
    .from('vault_device_keys')
    .select('*')
    .eq('user_id', clinicId)
    .single()).data

  if (!vaultRow) {
    logger.info('No clinic vault found — skipping')
    return 0
  }

  const clinicKey = clinicVaultKeys.get(clinicId)
  if (!clinicKey) {
    logger.warn('Clinic vault wrapping key not cached — cannot process')
    return 0
  }

  let vaultKeys: VaultPrivateKeys
  try {
    const blob = await decryptBlob(
      vaultRow.encrypted_blob,
      vaultRow.iv,
      clinicKey
    )
    vaultKeys = await importVaultKeys(blob)
  } catch (e) {
    logger.error('Failed to recover clinic vault keys:', e)
    return 0
  }

  await supabase
    .from('signal_key_bundles')
    .update({
      one_time_pre_keys: vaultKeys.preKeys.map(pk => ({
        keyId: pk.keyId, publicKey: pk.publicKeyBase64,
      })),
      updated_at: new Date().toISOString(),
    })
    .eq('user_id', clinicId)
    .eq('device_id', CLINIC_VAULT_DEVICE_ID)

  const snapRead = await readClinicSnapshot(clinicId, clinicKey)
  const snap = snapRead.state === 'loaded' ? snapRead.snapshot : null
  const baseUnreadable = snapRead.state === 'unreadable'
  let tailFloor = ''
  let baseVersion = 0
  if (snap) {
    baseVersion = snap.version
    tailFloor = snap.payload.watermark
    await applyCalendarTombstones(snap.payload.tombstones ?? [])
    await applyOverlayTombstones(snap.payload.overlayTombstones ?? [])
    await applyItemTombstones(snap.payload.propertyItemTombstones ?? [])
    await applyZoneTombstones(snap.payload.propertyZoneTombstones ?? [])
    await applyCustodyTombstones(snap.payload.propertyCustodyTombstones ?? [])
    await applyAuditTombstones(snap.payload.auditTombstones ?? [])
    loadSnapshotCalendarEvents(snap.payload.events)
    await loadSnapshotOverlays(snap.payload.overlays).catch(() => {})
    await loadSnapshotPropertyItems(snap.payload.propertyItems ?? []).catch(() => {})
    await loadSnapshotPropertyZones(snap.payload.propertyZones ?? []).catch(() => {})
    await loadSnapshotPropertyCustody(snap.payload.propertyCustody ?? []).catch(() => {})
    await loadSnapshotPropertyDiscrepancies(snap.payload.propertyDiscrepancies ?? []).catch(() => {})
    await loadSnapshotPropertyTags(snap.payload.propertyTags ?? []).catch(() => {})
    await loadSnapshotAuditEvents(snap.payload.auditEvents ?? []).catch(() => {})
    for (const s of snap.payload.echelonSummaries ?? []) {
      await routeReadinessSummary({ type: 'readiness_summary', data: s }).catch(() => {})
    }
  }

  let query = supabase
    .from('signal_messages')
    .select('*')
    .eq('recipient_id', clinicId)
    .eq('recipient_device_id', CLINIC_VAULT_DEVICE_ID)
    .order('created_at', { ascending: true })
  if (tailFloor) query = query.gte('created_at', tailFloor)
  const { data: rows, error: fetchError } = await query

  if (fetchError) {
    logger.warn('Failed to fetch clinic vault tail:', fetchError)
    if (opts.publishReconcile) poisonFullReplayReconcile()
    await rotateClinicVaultSPK(clinicId, vaultKeys, vaultRow as VaultDeviceKeysRow, clinicKey)
    return 0
  }

  if (!rows || rows.length === 0) {
    logger.info('No clinic vault tail past snapshot')
    if (opts.publishReconcile) {
      const baseLiveIds = new Set((snap?.payload.events ?? []).map(e => e.id))
      publishFullReplayLiveIds(snapshotCalendarEvents(clinicId, baseLiveIds).map(e => e.id))
    }
    await rotateClinicVaultSPK(clinicId, vaultKeys, vaultRow as VaultDeviceKeysRow, clinicKey)
    return 0
  }

  logger.info(`Processing ${rows.length} clinic vault tail messages`)

  const sessionMap = new Map<string, { state: RatchetState; ad: Uint8Array }>()
  const deadRowIdSet = new Set<string>()
  const markDead = (row: SignalMessageRow) => { deadRowIdSet.add(row.id) }
  let processedCount = 0
  const calendarRoutes: Array<{ content: CalendarEventContent; originId: string | null }> = []
  const overlayRoutes: Array<{ content: MapOverlayContent; originId: string | null }> = []
  const featureRoutes: Array<{ content: MapFeatureContent; originId: string | null }> = []
  const propertyRoutes: Array<{ content: PropertyEventContent; originId: string | null }> = []
  const auditRoutes: Array<{ content: AuditEventContent; originId: string | null }> = []
  const echelonRoutes: Array<{ content: ReadinessSummaryContent }> = []

  for (const row of rows as SignalMessageRow[]) {
    try {
      const envelope = row.payload as unknown as SealedEnvelope
      const senderDeviceId = row.sender_device_id ?? 'unknown'

      let inner: Record<string, unknown>
      let senderUuid: string
      try {
        ;({ inner, senderUuid } = await unseal(
          envelope,
          clinicId,
          vaultKeys.dhPrivateKey,
          vaultKeys.dhPublicKeyBase64,
          { skipExpiry: true }
        ))
      } catch (e) {
        logger.error(`Vault unseal failed for message ${row.id}:`, e)
        markDead(row)
        continue
      }
      if (senderUuid === SYSTEM_USER_ID && row.sender_id !== SYSTEM_USER_ID) {
        logger.warn(`Clinic vault row ${row.id}: SYSTEM certificate on a non-SYSTEM row, dropping`)
        markDead(row)
        continue
      }

      let plaintext: string
      const sessionKey = `${senderUuid}:${senderDeviceId}`

      if ('identitySigningKey' in inner) {
        const initial = inner as unknown as InitialMessage

        const matchedSpk = initial.signedPreKeyId === vaultKeys.signedPreKey.keyId
          ? vaultKeys.signedPreKey
          : vaultKeys.previousSignedPreKeys.find(spk => spk.keyId === initial.signedPreKeyId)

        if (!matchedSpk) {
          logger.warn(`Clinic vault SPK ${initial.signedPreKeyId} not found — message undecryptable, skipping`)
          markDead(row)
          continue
        }

        const spkPair = {
          publicKey: matchedSpk.publicKey,
          privateKey: matchedSpk.privateKey,
        }

        let otpkPair: { publicKey: CryptoKey; privateKey: CryptoKey } | null = null
        if (initial.oneTimePreKeyId !== null) {
          const otpk = vaultKeys.preKeys.find(pk => pk.keyId === initial.oneTimePreKeyId)
          if (otpk) {
            otpkPair = { publicKey: otpk.publicKey, privateKey: otpk.privateKey }
          } else {
            logger.warn(`Vault OTP keyId ${initial.oneTimePreKeyId} absent from blob for message ${row.id} — either never provisioned or evicted by pre-April-19 code. This message is permanently undecryptable.`)
            markDead(row)
            continue
          }
        }

        let x3dh: Awaited<ReturnType<typeof x3dhRespond>>
        try {
          x3dh = await x3dhRespond(
            {
              deviceId: CLINIC_VAULT_DEVICE_ID,
              signingPublicKey: vaultKeys.signingPublicKey,
              signingPrivateKey: vaultKeys.signingPrivateKey,
              dhPublicKey: vaultKeys.dhPublicKey,
              dhPrivateKey: vaultKeys.dhPrivateKey,
              signingPublicKeyBase64: vaultKeys.signingPublicKeyBase64,
              dhPublicKeyBase64: vaultKeys.dhPublicKeyBase64,
              nextPreKeyId: vaultKeys.nextPreKeyId,
              createdAt: '',
            },
            spkPair,
            otpkPair,
            initial.identityDhKey,
            initial.ephemeralKey
          )
        } catch (e) {
          logger.error(`Vault X3DH failed for message ${row.id} (SPK ${initial.signedPreKeyId}):`, e)
          markDead(row)
          continue
        }

        const ratchetState = await initReceiver(x3dh.sharedSecret, {
          publicKey: matchedSpk.publicKey,
          privateKey: matchedSpk.privateKey,
          publicKeyBase64: matchedSpk.publicKeyBase64,
        })

        const { state, plaintext: ptBytes } = await ratchetDecrypt(
          ratchetState, initial.message, x3dh.associatedData
        )
        plaintext = new TextDecoder().decode(ptBytes)
        sessionMap.set(sessionKey, { state, ad: x3dh.associatedData })
      } else {
        const encMsg = inner as unknown as EncryptedMessage
        const existing = sessionMap.get(sessionKey)
        if (!existing) {
          markDead(row)
          continue
        }

        const { state, plaintext: ptBytes } = await ratchetDecrypt(
          existing.state, encMsg, existing.ad
        )
        plaintext = new TextDecoder().decode(ptBytes)
        sessionMap.set(sessionKey, { state, ad: existing.ad })
      }

      const { content } = parseMessageContent(plaintext)
      if (isCalendarEvent(content)) {
        calendarRoutes.push({ content, originId: (row as SignalMessageRow).origin_id ?? null })
      } else if (isMapOverlay(content)) {
        overlayRoutes.push({ content, originId: (row as SignalMessageRow).origin_id ?? null })
      } else if (isMapFeature(content)) {
        featureRoutes.push({ content, originId: (row as SignalMessageRow).origin_id ?? null })
      } else if (isPropertyEvent(content)) {
        propertyRoutes.push({ content, originId: (row as SignalMessageRow).origin_id ?? null })
      } else if (isAuditEvent(content)) {
        auditRoutes.push({ content, originId: (row as SignalMessageRow).origin_id ?? null })
      } else if (isReadinessSummary(content)) {
        echelonRoutes.push({ content })
      }

      processedCount++
    } catch (e) {
      logger.error(`Failed to process clinic vault message ${row.id}:`, e)
      markDead(row)
    }
  }

  if (calendarRoutes.length > 0) {
    const deletedEventIds = new Set<string>()
    for (const { content } of calendarRoutes) {
      if (content.action === 'delete') deletedEventIds.add(content.data.id)
    }
    for (const { content } of calendarRoutes) {
      if (content.action === 'delete' || !deletedEventIds.has(content.data.id)) {
        routeCalendarEvent(content)
      }
    }
  }

  if (overlayRoutes.length > 0) {
    const deletedOverlayIds = new Set<string>()
    for (const { content } of overlayRoutes) {
      if (content.action === 'delete') deletedOverlayIds.add(content.data.id)
    }
    for (const { content } of overlayRoutes) {
      if (content.action === 'delete' || !deletedOverlayIds.has(content.data.id)) {
        await routeMapOverlay(content).catch(() => {})
      }
    }
  }

  if (featureRoutes.length > 0) {
    const deletedFeatureKeys = new Set<string>()
    const keyOf = (c: MapFeatureContent) => `${c.data.overlay_id}::${c.data.feature.id}`
    for (const { content } of featureRoutes) {
      if (content.action === 'delete') deletedFeatureKeys.add(keyOf(content))
    }
    for (const { content } of featureRoutes) {
      if (content.action === 'delete' || !deletedFeatureKeys.has(keyOf(content))) {
        await routeMapFeature(content).catch(() => {})
      }
    }
  }

  if (propertyRoutes.length > 0) {
    const deletedItemIds = new Set<string>()
    const deletedZoneIds = new Set<string>()
    const deletedCustodyIds = new Set<string>()
    for (const { content } of propertyRoutes) {
      if (content.action === 'delete' && content.entity === 'item') deletedItemIds.add(content.data.id)
      if (content.action === 'delete' && content.entity === 'zone') deletedZoneIds.add(content.data.id)
      if (content.action === 'delete' && content.entity === 'custody') deletedCustodyIds.add(content.data.id)
    }
    for (const { content } of propertyRoutes) {
      const suppressed =
        (content.entity === 'item' && content.action !== 'delete' && deletedItemIds.has(content.data.id)) ||
        (content.entity === 'zone' && content.action !== 'delete' && deletedZoneIds.has(content.data.id)) ||
        (content.entity === 'custody' && content.action !== 'delete' && deletedCustodyIds.has(content.data.id))
      if (!suppressed) await routePropertyEvent(content).catch(() => {})
    }
  }

  if (auditRoutes.length > 0) {
    const deletedAuditIds = new Set<string>()
    for (const { content } of auditRoutes) {
      if (content.action === 'delete') deletedAuditIds.add(content.data.id)
    }
    for (const { content } of auditRoutes) {
      if (content.action === 'delete' || !deletedAuditIds.has(content.data.id)) {
        await routeAuditEvent(content).catch(() => {})
      }
    }
  }

  if (echelonRoutes.length > 0) {
    for (const { content } of echelonRoutes) {
      await routeReadinessSummary(content).catch(() => {})
    }
  }

  const vaultLiveIds = new Set<string>()
  for (const e of snap?.payload.events ?? []) vaultLiveIds.add(e.id)
  for (const { content } of calendarRoutes) {
    if (content.action === 'delete') vaultLiveIds.delete(content.data.id)
    else vaultLiveIds.add(content.data.id)
  }

  const overlayVaultLiveIds = new Set<string>()
  for (const ov of snap?.payload.overlays ?? []) overlayVaultLiveIds.add(ov.id)
  for (const { content } of overlayRoutes) {
    if (content.action !== 'delete') overlayVaultLiveIds.add(content.data.id)
  }
  for (const { content } of featureRoutes) overlayVaultLiveIds.add(content.data.overlay_id)
  for (const { content } of overlayRoutes) {
    if (content.action === 'delete') overlayVaultLiveIds.delete(content.data.id)
  }

  const propertyItemVaultLiveIds = new Set<string>()
  for (const r of snap?.payload.propertyItems ?? []) propertyItemVaultLiveIds.add(r.id)
  for (const { content } of propertyRoutes) {
    if (content.entity !== 'item') continue
    if (content.action === 'delete') propertyItemVaultLiveIds.delete(content.data.id)
    else propertyItemVaultLiveIds.add(content.data.id)
  }
  const propertyZoneVaultLiveIds = new Set<string>()
  for (const r of snap?.payload.propertyZones ?? []) propertyZoneVaultLiveIds.add(r.id)
  for (const { content } of propertyRoutes) {
    if (content.entity !== 'zone') continue
    if (content.action === 'delete') propertyZoneVaultLiveIds.delete(content.data.id)
    else propertyZoneVaultLiveIds.add(content.data.id)
  }
  const propertyCustodyVaultLiveIds = new Set<string>()
  for (const r of snap?.payload.propertyCustody ?? []) propertyCustodyVaultLiveIds.add(r.id)
  for (const { content } of propertyRoutes) {
    if (content.entity !== 'custody') continue
    if (content.action === 'delete') propertyCustodyVaultLiveIds.delete(content.data.id)
    else propertyCustodyVaultLiveIds.add(content.data.id)
  }
  const auditVaultLiveIds = new Set<string>()
  for (const r of snap?.payload.auditEvents ?? []) auditVaultLiveIds.add(r.id)
  for (const { content } of auditRoutes) {
    if (content.action === 'delete') auditVaultLiveIds.delete(content.data.id)
    else auditVaultLiveIds.add(content.data.id)
  }

  const propertyDiscrepancyVaultLiveIds = new Set<string>()
  for (const r of snap?.payload.propertyDiscrepancies ?? []) propertyDiscrepancyVaultLiveIds.add(r.id)
  for (const { content } of propertyRoutes) {
    if (content.entity === 'discrepancy') propertyDiscrepancyVaultLiveIds.add(content.data.id)
  }

  const deadCount = deadRowIdSet.size
  const failRatio = rows.length > 0 ? deadCount / rows.length : 0
  const healthy = failRatio <= VAULT_PURGE_MAX_FAIL_RATIO && !baseUnreadable

  if (opts.publishReconcile) {
    if (healthy) {
      publishFullReplayLiveIds(snapshotCalendarEvents(clinicId, vaultLiveIds).map(e => e.id))
    } else {
      poisonFullReplayReconcile()
    }
  }

  let reapWatermark: string | null = (rows as SignalMessageRow[])[rows.length - 1].created_at
  if (deadRowIdSet.size > 0) {
    const earliestDead = (rows as SignalMessageRow[]).find(r => deadRowIdSet.has(r.id))!.created_at
    const safeRows = (rows as SignalMessageRow[]).filter(r => r.created_at < earliestDead)
    reapWatermark = safeRows.length > 0 ? safeRows[safeRows.length - 1].created_at : null
  }
  const hasNewTail = reapWatermark !== null && (snap === null ? true : reapWatermark > tailFloor)
  if (healthy && hasNewTail) {
    try {
      const sealedItems = await snapshotPropertyItems(clinicId, propertyItemVaultLiveIds)
      const sealedZones = await snapshotPropertyZones(clinicId, propertyZoneVaultLiveIds)
      const payload: ClinicSnapshotPayload = {
        v: CLINIC_SNAPSHOT_PAYLOAD_VERSION,
        watermark: reapWatermark as string,
        events: snapshotCalendarEvents(clinicId, vaultLiveIds),
        tombstones: Array.from(getTombstones()),
        overlayTombstones: Array.from(getOverlayTombstones()),
        propertyItemTombstones: Array.from(getItemTombstones()),
        propertyZoneTombstones: Array.from(getZoneTombstones()),
        propertyCustodyTombstones: Array.from(getCustodyTombstones()),
        overlays: await snapshotOverlays(clinicId, overlayVaultLiveIds),
        propertyItems: sealedItems,
        propertyZones: sealedZones,
        propertyCustody: await snapshotPropertyCustody(clinicId, propertyCustodyVaultLiveIds),
        propertyDiscrepancies: await snapshotPropertyDiscrepancies(clinicId, propertyDiscrepancyVaultLiveIds),
        propertyTags: await snapshotPropertyTags(sealedZones, sealedItems),
        auditEvents: await snapshotAuditEvents(clinicId, auditVaultLiveIds),
        auditTombstones: Array.from(getAuditTombstones()),
        echelonSummaries: (await getEchelonSummaries()).filter((s) => s.parent_clinic_id === clinicId),
      }
      const newVersion = await writeClinicSnapshot(clinicId, payload, baseVersion, clinicKey)
      if (newVersion > 0) {
        const { error: reapErr } = await supabase.rpc('reap_clinic_vault_below', {
          p_clinic_id: clinicId,
          p_watermark: reapWatermark as string,
        })
        if (reapErr) logger.warn('reap_clinic_vault_below failed:', reapErr.message)
        else logger.info(`Clinic vault snapshot v${newVersion} written; reaped archive <= ${reapWatermark}`)
      }
    } catch (e) {
      logger.warn('Clinic snapshot write/reap failed (archive preserved):', e)
    }
  }

  await rotateClinicVaultSPK(clinicId, vaultKeys, vaultRow as VaultDeviceKeysRow, clinicKey)

  logger.info(`Processed ${processedCount} clinic vault messages`)
  return processedCount
}

export async function cleanupClinicSnapshot(
  clinicId: string,
  opts: { apply?: boolean } = {},
): Promise<{ ok: boolean; dryRun: boolean; live: number; stale: string[]; version: number }> {
  await initCalendarTombstones()
  await initOverlayTombstones()
  await initPropertyTombstones()
  const clinicKey = clinicVaultKeys.get(clinicId)
  if (!clinicKey) {
    logger.warn('cleanupClinicSnapshot: clinic vault key not cached — log in to this clinic first')
    return { ok: false, dryRun: !opts.apply, live: 0, stale: [], version: -1 }
  }
  const snapRead = await readClinicSnapshot(clinicId, clinicKey)
  const snap = snapRead.state === 'loaded' ? snapRead.snapshot : null
  if (!snap) {
    logger.info('cleanupClinicSnapshot: no snapshot to clean')
    return { ok: false, dryRun: !opts.apply, live: 0, stale: [], version: -1 }
  }

  const liveEvents = snapshotCalendarEvents(clinicId)
  const liveIds = new Set(liveEvents.map(e => e.id))
  const stale = snap.payload.events
    .filter(e =>
      (e.clinic_id === clinicId || (e.target_clinic_ids?.includes(clinicId) ?? false)) &&
      !liveIds.has(e.id),
    )
    .map(e => e.id)

  logger.info(
    `cleanupClinicSnapshot ${opts.apply ? '(APPLY)' : '(dry run)'}: snapshot v${snap.version} ` +
      `has ${snap.payload.events.length} events, this device has ${liveIds.size} live; ` +
      `${stale.length} stale to tombstone`,
    stale,
  )

  if (!opts.apply) {
    return { ok: true, dryRun: true, live: liveIds.size, stale, version: snap.version }
  }

  await applyCalendarTombstones(stale)
  const payload: ClinicSnapshotPayload = {
    ...snap.payload,
    v: CLINIC_SNAPSHOT_PAYLOAD_VERSION,
    events: snapshotCalendarEvents(clinicId),
    tombstones: Array.from(getTombstones()),
    overlayTombstones: Array.from(getOverlayTombstones()),
    propertyItemTombstones: Array.from(getItemTombstones()),
    propertyZoneTombstones: Array.from(getZoneTombstones()),
    propertyCustodyTombstones: Array.from(getCustodyTombstones()),
  }
  const newVersion = await writeClinicSnapshot(clinicId, payload, snap.version, clinicKey)
  logger.info(`cleanupClinicSnapshot: tombstoned ${stale.length}, wrote snapshot v${newVersion}`)
  return { ok: newVersion > 0, dryRun: false, live: payload.events.length, stale, version: newVersion }
}

if (typeof window !== 'undefined') {
  ;(window as unknown as { __cleanupClinicSnapshot?: typeof cleanupClinicSnapshot }).__cleanupClinicSnapshot =
    cleanupClinicSnapshot
}

const SPK_ROTATION_MIN_AGE_MS = 7 * 24 * 60 * 60 * 1000
const SPK_RETENTION_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000

async function exportSignedPreKey(spk: ImportedSignedPreKey): Promise<StoredSignedPreKey> {
  return {
    keyId: spk.keyId,
    privateKey: await crypto.subtle.exportKey('jwk', spk.privateKey),
    publicKey: await crypto.subtle.exportKey('jwk', spk.publicKey),
    publicKeyBase64: spk.publicKeyBase64,
    signature: spk.signature,
    createdAt: spk.createdAt,
  }
}

async function rotateClinicVaultSPK(
  clinicId: string,
  vaultKeys: VaultPrivateKeys,
  vaultRow: VaultDeviceKeysRow,
  key: CryptoKey,
): Promise<void> {
  const spkAge = Date.now() - new Date(vaultKeys.signedPreKey.createdAt).getTime()
  if (spkAge < SPK_ROTATION_MIN_AGE_MS) return

  try {
    const newSpkPair = await generateDhPair()
    const newSpkPubBase64 = await exportPubKey(newSpkPair.publicKey, 'raw')
    const spkPubBytes = base64ToUint8(newSpkPubBase64)
    const newSpkSignature = await signBytes(vaultKeys.signingPrivateKey, spkPubBytes)
    const newSpkId = vaultKeys.signedPreKey.keyId + 1

    const retainedPrevious = vaultKeys.previousSignedPreKeys.filter(
      spk => Date.now() - new Date(spk.createdAt).getTime() < SPK_RETENTION_MAX_AGE_MS
    )
    const allPrevious = [
      ...await Promise.all(retainedPrevious.map(exportSignedPreKey)),
      await exportSignedPreKey(vaultKeys.signedPreKey),
    ]

    const updatedBlob: VaultBlobPlaintext = {
      signingPrivateKey: await crypto.subtle.exportKey('jwk', vaultKeys.signingPrivateKey),
      signingPublicKey: await crypto.subtle.exportKey('jwk', vaultKeys.signingPublicKey),
      dhPrivateKey: await crypto.subtle.exportKey('jwk', vaultKeys.dhPrivateKey),
      dhPublicKey: await crypto.subtle.exportKey('jwk', vaultKeys.dhPublicKey),
      signingPublicKeyBase64: vaultKeys.signingPublicKeyBase64,
      dhPublicKeyBase64: vaultKeys.dhPublicKeyBase64,
      signedPreKey: {
        keyId: newSpkId,
        privateKey: await crypto.subtle.exportKey('jwk', newSpkPair.privateKey),
        publicKey: await crypto.subtle.exportKey('jwk', newSpkPair.publicKey),
        publicKeyBase64: newSpkPubBase64,
        signature: newSpkSignature,
        createdAt: new Date().toISOString(),
      },
      previousSignedPreKeys: allPrevious,
      preKeys: await Promise.all(vaultKeys.preKeys.map(async pk => ({
        keyId: pk.keyId,
        privateKey: await crypto.subtle.exportKey('jwk', pk.privateKey),
        publicKey: await crypto.subtle.exportKey('jwk', pk.publicKey),
        publicKeyBase64: pk.publicKeyBase64,
      }))),
      nextPreKeyId: vaultKeys.nextPreKeyId,
    }

    const iv = crypto.getRandomValues(new Uint8Array(12))
    const ptBytes = new TextEncoder().encode(JSON.stringify(updatedBlob))
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, ptBytes)

    const { data: rotateData, error: rotateError } = await supabase.from('vault_device_keys').update({
      encrypted_blob: uint8ToBase64(new Uint8Array(ciphertext)),
      iv: uint8ToBase64(iv),
      version: vaultRow.version + 1,
      updated_at: new Date().toISOString(),
    }).eq('user_id', clinicId).eq('version', vaultRow.version).select('user_id')

    if (rotateError || !rotateData?.length) {
      logger.warn('Clinic vault SPK update conflict — another device won the race, skipping')
      return
    }

    const publicBundle: PublicKeyBundle = {
      userId: clinicId,
      deviceId: CLINIC_VAULT_DEVICE_ID,
      identitySigningKey: vaultKeys.signingPublicKeyBase64,
      identityDhKey: vaultKeys.dhPublicKeyBase64,
      signedPreKey: { keyId: newSpkId, publicKey: newSpkPubBase64, signature: newSpkSignature },
      oneTimePreKeys: vaultKeys.preKeys.map(pk => ({ keyId: pk.keyId, publicKey: pk.publicKeyBase64 })),
    }
    await uploadKeyBundle(publicBundle)

    logger.info(`Clinic vault SPK rotated (${vaultKeys.signedPreKey.keyId} → ${newSpkId}, retained ${allPrevious.length} previous)`)
  } catch (e) {
    logger.warn('Failed to rotate clinic vault SPK:', e)
  }
}
