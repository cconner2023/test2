
import { createLogger } from '../../Utilities/Logger'
import { uint8ToBase64, base64ToUint8 } from '../../Utilities/textCodec'
import { bytesToHex, hexToBytes } from '../cryptoUtils'
import { supabase } from '../supabase'
import { dbName } from '../idbEnv'
import { SIGNAL } from '../constants'
import { ok, err, type Result } from '../result'
import { uploadKeyBundle, registerDevice } from './signalService'
import type { PublicKeyBundle } from './types'
import type { VaultDecryptKeys } from './session'

const logger = createLogger('VaultDevice')


export const VAULT_DEVICE_ID = 'vault'

export const VAULT_UNLOCKED_EVENT = 'vault-unlocked'
const VAULT_KDF_ITERATIONS = 600_000
const VAULT_PREKEY_BATCH_SIZE = 500
const VAULT_PREVIOUS_SPK_RETENTION = 10

const VAULT_SPK_ROTATION_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000


interface VaultDeviceKeysRow {
  user_id: string
  encrypted_blob: string
  salt: string
  iv: string
  kdf_iterations: number
  version: number
}

interface VaultStoredSignedPreKey {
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
  signedPreKey: VaultStoredSignedPreKey
  previousSignedPreKeys?: VaultStoredSignedPreKey[]
  preKeys: Array<{
    keyId: number
    privateKey: JsonWebKey
    publicKey: JsonWebKey
    publicKeyBase64: string
  }>
  nextPreKeyId: number
}

interface VaultImportedSignedPreKey {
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
  signedPreKey: VaultImportedSignedPreKey
  previousSignedPreKeys: VaultImportedSignedPreKey[]
  preKeys: Array<{
    keyId: number
    privateKey: CryptoKey
    publicKey: CryptoKey
    publicKeyBase64: string
  }>
  nextPreKeyId: number
}

interface VaultKeyBundle {
  encryptedBlob: string
  salt: string
  iv: string
  publicBundle: PublicKeyBundle
}


let cachedVaultKey: CryptoKey | null = null

let _cachedKeyMeta: { userId: string; salt: string; iterations: number } | null = null

let _cachedVaultDh: { userId: string; dhPrivateKey: CryptoKey; dhPublicKeyBase64: string } | null = null

let _vaultKeyReady: Promise<void> | null = null

export function setVaultKeyReady(promise: Promise<void>): void {
  _vaultKeyReady = promise
}


const VAULT_KEY_DB = 'adtmc-vault-key'
const VAULT_KEY_STORE = 'keys'
const VAULT_KEY_ID = 'wrapping'

const VAULT_ROW_DB = 'adtmc-vault-row'
const VAULT_ROW_STORE = 'rows'
const VAULT_ROW_ID = 'current'

interface StoredVaultKey {
  key: CryptoKey
  userId: string
  salt: string
  iterations: number
}

function openVaultKeyDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName(VAULT_KEY_DB), 1)
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(VAULT_KEY_STORE)) {
        req.result.createObjectStore(VAULT_KEY_STORE)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function persistVaultKeyToIdb(record: StoredVaultKey): Promise<void> {
  const db = await openVaultKeyDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(VAULT_KEY_STORE, 'readwrite')
    tx.objectStore(VAULT_KEY_STORE).put(record, VAULT_KEY_ID)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
}

async function loadVaultKeyFromIdb(): Promise<StoredVaultKey | null> {
  const db = await openVaultKeyDb()
  const rec = await new Promise<StoredVaultKey | null>((resolve, reject) => {
    const tx = db.transaction(VAULT_KEY_STORE, 'readonly')
    const req = tx.objectStore(VAULT_KEY_STORE).get(VAULT_KEY_ID)
    req.onsuccess = () => resolve((req.result as StoredVaultKey) ?? null)
    req.onerror = () => reject(req.error)
  })
  db.close()
  return rec
}

async function clearVaultKeyFromIdb(): Promise<void> {
  const db = await openVaultKeyDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(VAULT_KEY_STORE, 'readwrite')
    tx.objectStore(VAULT_KEY_STORE).delete(VAULT_KEY_ID)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
}

async function restoreVaultKeyFromIdb(
  userId: string,
  currentSalt: string,
  currentIterations: number,
): Promise<void> {
  if (cachedVaultKey) return
  try {
    const stored = await loadVaultKeyFromIdb()
    if (!stored) return
    if (
      stored.userId !== userId ||
      stored.salt !== currentSalt ||
      stored.iterations !== currentIterations
    ) {
      await clearVaultKeyFromIdb().catch(() => {})
      return
    }
    cachedVaultKey = stored.key
    _cachedKeyMeta = { userId, salt: currentSalt, iterations: currentIterations }
    logger.info('Vault wrapping key restored from IDB (live-session resume)')
  } catch {
  }
}


interface StoredVaultRow {
  userId: string
  version: number
  row: VaultDeviceKeysRow
}

function openVaultRowDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName(VAULT_ROW_DB), 1)
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(VAULT_ROW_STORE)) {
        req.result.createObjectStore(VAULT_ROW_STORE)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function persistVaultRowToIdb(record: StoredVaultRow): Promise<void> {
  const db = await openVaultRowDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(VAULT_ROW_STORE, 'readwrite')
    tx.objectStore(VAULT_ROW_STORE).put(record, VAULT_ROW_ID)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
}

async function loadVaultRowFromIdb(): Promise<StoredVaultRow | null> {
  const db = await openVaultRowDb()
  const rec = await new Promise<StoredVaultRow | null>((resolve, reject) => {
    const tx = db.transaction(VAULT_ROW_STORE, 'readonly')
    const req = tx.objectStore(VAULT_ROW_STORE).get(VAULT_ROW_ID)
    req.onsuccess = () => resolve((req.result as StoredVaultRow) ?? null)
    req.onerror = () => reject(req.error)
  })
  db.close()
  return rec
}

async function clearVaultRowFromIdb(): Promise<void> {
  try {
    const db = await openVaultRowDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(VAULT_ROW_STORE, 'readwrite')
      tx.objectStore(VAULT_ROW_STORE).delete(VAULT_ROW_ID)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  } catch {
  }
}

const VAULT_PROBE_TTL_MS = 15_000
let _probeCache: { userId: string; version: number | null; at: number } | null = null

async function fetchVaultRow(userId: string): Promise<VaultDeviceKeysRow | null> {
  let version: number | null
  if (_probeCache && _probeCache.userId === userId && Date.now() - _probeCache.at < VAULT_PROBE_TTL_MS) {
    version = _probeCache.version
  } else {
    const { data: probe, error: probeError } = await supabase
      .from('vault_device_keys')
      .select('version')
      .eq('user_id', userId)
      .maybeSingle()
    if (probeError) throw new VaultUnavailableError(probeError.message)
    version = probe?.version ?? null
    _probeCache = { userId, version, at: Date.now() }
  }

  if (version === null) return null
  const probe = { version }

  try {
    const cached = await loadVaultRowFromIdb()
    if (cached && cached.userId === userId && cached.version === probe.version) {
      return cached.row
    }
  } catch {
  }

  const { data: row, error } = await supabase
    .from('vault_device_keys')
    .select('*')
    .eq('user_id', userId)
    .single()

  if (error) throw new VaultUnavailableError(error.message)
  if (!row) return null
  void persistVaultRowToIdb({ userId, version: row.version, row: row as VaultDeviceKeysRow })
    .catch(() => logger.warn('Failed to cache vault row to IDB'))
  return row as VaultDeviceKeysRow
}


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
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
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
  const wrappingKey = await deriveWrappingKey(password, salt, VAULT_KDF_ITERATIONS)

  const ptBytes = new TextEncoder().encode(JSON.stringify(plaintext))
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    wrappingKey,
    ptBytes
  )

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


export async function generateVaultIdentity(
  userId: string,
  password: string
): Promise<VaultKeyBundle> {
  logger.info('Generating vault identity')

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
  const spkPubBytes = base64ToUint8(spkPubBase64)
  const spkSignature = await signBytes(signingPair.privateKey, spkPubBytes)

  const preKeys: VaultBlobPlaintext['preKeys'] = []
  for (let i = 1; i <= VAULT_PREKEY_BATCH_SIZE; i++) {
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
    preKeys,
    nextPreKeyId: VAULT_PREKEY_BATCH_SIZE + 1,
  }

  const { encryptedBlob, salt, iv } = await encryptBlob(blob, password)

  const publicBundle: PublicKeyBundle = {
    userId,
    deviceId: VAULT_DEVICE_ID,
    identitySigningKey: signingPubBase64,
    identityDhKey: dhPubBase64,
    signedPreKey: {
      keyId: 1,
      publicKey: spkPubBase64,
      signature: spkSignature,
    },
    oneTimePreKeys: preKeys.map(pk => ({
      keyId: pk.keyId,
      publicKey: pk.publicKeyBase64,
    })),
  }

  logger.info('Vault identity generated')
  return { encryptedBlob, salt, iv, publicBundle }
}

export async function uploadVaultDevice(
  userId: string,
  bundle: VaultKeyBundle
): Promise<Result<void>> {
  try {
    const { error: vaultError } = await supabase
      .from('vault_device_keys')
      .upsert({
        user_id: userId,
        encrypted_blob: bundle.encryptedBlob,
        salt: bundle.salt,
        iv: bundle.iv,
        kdf_iterations: VAULT_KDF_ITERATIONS,
        version: 1,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id' })

    if (vaultError) {
      logger.error('Failed to store vault keys:', vaultError)
      return err(vaultError.message)
    }

    const uploadResult = await uploadKeyBundle(bundle.publicBundle)
    if (!uploadResult.ok) return uploadResult

    const deviceResult = await registerDevice(userId, VAULT_DEVICE_ID, 'Vault')
    if (!deviceResult.ok) return deviceResult

    logger.info('Vault device uploaded successfully')
    return ok(undefined)
  } catch (e) {
    logger.error('Failed to upload vault device:', e)
    return err(e instanceof Error ? e.message : 'Unknown error')
  }
}

export async function deriveAndCacheVaultKey(
  password: string,
  userId: string,
  salt?: string,
  iterations?: number
): Promise<void> {
  let saltHex = salt
  let iters = iterations ?? VAULT_KDF_ITERATIONS

  if (!saltHex) {
    const { data } = await supabase
      .from('vault_device_keys')
      .select('salt, kdf_iterations')
      .eq('user_id', userId)
      .maybeSingle()

    if (!data) {
      return
    }
    saltHex = data.salt
    iters = data.kdf_iterations
  }

  if (
    cachedVaultKey && _cachedKeyMeta &&
    _cachedKeyMeta.userId === userId &&
    _cachedKeyMeta.salt === saltHex &&
    _cachedKeyMeta.iterations === iters
  ) {
    window.dispatchEvent(new Event(VAULT_UNLOCKED_EVENT))
    return
  }

  const saltBytes = hexToBytes(saltHex)
  cachedVaultKey = await deriveWrappingKey(password, saltBytes, iters)
  _cachedKeyMeta = { userId, salt: saltHex, iterations: iters }
  void persistVaultKeyToIdb({ key: cachedVaultKey, userId, salt: saltHex, iterations: iters })
    .catch(() => logger.warn('Failed to persist vault key to IDB'))
  logger.info('Vault wrapping key cached')
  window.dispatchEvent(new Event(VAULT_UNLOCKED_EVENT))
}

export function isVaultKeyCached(): boolean {
  return cachedVaultKey !== null
}

export function clearVaultKey(): void {
  cachedVaultKey = null
  _cachedKeyMeta = null
  _cachedVaultDh = null
  _vaultKeyReady = null
  _cachedDecryptKeys = null
  _probeCache = null
  void clearVaultKeyFromIdb().catch(() => {})
  void clearVaultRowFromIdb().catch(() => {})
}

const _ensureInFlight = new Map<string, Promise<void>>()

export function ensureVaultExists(userId: string, password: string): Promise<void> {
  const inFlight = _ensureInFlight.get(userId)
  if (inFlight) return inFlight
  const p = ensureVaultExistsInternal(userId, password)
    .finally(() => _ensureInFlight.delete(userId))
  _ensureInFlight.set(userId, p)
  return p
}

interface VaultParts { row: boolean; bundle: boolean; device: boolean }

async function probeVaultParts(userId: string): Promise<VaultParts> {
  const [rowRes, bundleRes, deviceRes] = await Promise.all([
    supabase.from('vault_device_keys').select('user_id')
      .eq('user_id', userId).maybeSingle(),
    supabase.from('signal_key_bundles').select('user_id')
      .eq('user_id', userId).eq('device_id', VAULT_DEVICE_ID).maybeSingle(),
    supabase.from('user_devices').select('user_id')
      .eq('user_id', userId).eq('device_id', VAULT_DEVICE_ID).maybeSingle(),
  ])
  const probeError = rowRes.error ?? bundleRes.error ?? deviceRes.error
  if (probeError) throw new VaultUnavailableError(probeError.message)
  return { row: !!rowRes.data, bundle: !!bundleRes.data, device: !!deviceRes.data }
}

export const VAULT_UNHEALTHY_EVENT = 'vault-unhealthy'

export type VaultHealth = 'healthy' | 'unhealthy' | 'unknown'

export async function checkVaultHealth(userId: string): Promise<VaultHealth> {
  try {
    const inFlight = _ensureInFlight.get(userId)
    if (inFlight) await inFlight.catch(() => {})
    if (_vaultKeyReady) await _vaultKeyReady.catch(() => {})
    const parts = await probeVaultParts(userId)
    return parts.row && parts.bundle && parts.device ? 'healthy' : 'unhealthy'
  } catch {
    return 'unknown'
  }
}

async function wipeVaultParts(userId: string): Promise<void> {
  await supabase.from('vault_device_keys').delete().eq('user_id', userId)
  await supabase.from('signal_key_bundles').delete()
    .eq('user_id', userId).eq('device_id', VAULT_DEVICE_ID)
  await supabase.from('user_devices').delete()
    .eq('user_id', userId).eq('device_id', VAULT_DEVICE_ID)
  void clearVaultRowFromIdb().catch(() => {})
  _cachedDecryptKeys = null
  _probeCache = null
  cachedVaultKey = null
  _cachedKeyMeta = null
  void clearVaultKeyFromIdb().catch(() => {})
}

async function vaultOpensWith(userId: string, password: string): Promise<'yes' | 'no' | 'unknown'> {
  let row: VaultDeviceKeysRow | null
  try {
    row = await fetchVaultRow(userId)
  } catch {
    return 'unknown'
  }
  if (!row) return 'unknown'
  try {
    const key = await deriveWrappingKey(password, hexToBytes(row.salt), row.kdf_iterations)
    await decryptBlob(row.encrypted_blob, row.iv, key)
    cachedVaultKey = key
    _cachedKeyMeta = { userId, salt: row.salt, iterations: row.kdf_iterations }
    void persistVaultKeyToIdb({ key, userId, salt: row.salt, iterations: row.kdf_iterations })
      .catch(() => {})
    return 'yes'
  } catch (e) {
    return e instanceof DOMException && e.name === 'OperationError' ? 'no' : 'unknown'
  }
}

async function ensureVaultExistsInternal(userId: string, password: string): Promise<void> {
  const parts = await probeVaultParts(userId)

  if (parts.row && parts.bundle) {
    if (await vaultOpensWith(userId, password) !== 'no') {
      if (parts.device) return
      logger.info('Vault device entry missing — re-registering')
      const r = await registerDevice(userId, VAULT_DEVICE_ID, 'Vault')
      if (!r.ok) throw new VaultUnavailableError(r.error)
      return
    }
    logger.error('Vault blob does not open with this password — re-provisioning')
    await wipeVaultParts(userId)
    window.dispatchEvent(new Event(VAULT_UNHEALTHY_EVENT))
  }

  logger.info(parts.row
    ?'Vault row without published bundle — regenerating incomplete vault'
    : 'No vault found — creating vault')

  const bundle = await generateVaultIdentity(userId, password)
  _probeCache = null
  _cachedDecryptKeys = null
  await clearVaultRowFromIdb()
  const result = await uploadVaultDevice(userId, bundle)
  if (!result.ok) throw new VaultUnavailableError(result.error)
}


async function importVaultSpk(spk: VaultStoredSignedPreKey): Promise<VaultImportedSignedPreKey> {
  const [spkPriv, spkPub] = await Promise.all([
    crypto.subtle.importKey('jwk', spk.privateKey,
      { name: 'ECDH', namedCurve: SIGNAL.CURVE }, true, ['deriveKey', 'deriveBits']),
    crypto.subtle.importKey('jwk', spk.publicKey,
      { name: 'ECDH', namedCurve: SIGNAL.CURVE }, true, []),
  ])
  return {
    keyId: spk.keyId,
    privateKey: spkPriv,
    publicKey: spkPub,
    publicKeyBase64: spk.publicKeyBase64,
    signature: spk.signature,
    createdAt: spk.createdAt,
  }
}

async function importVaultKeys(blob: VaultBlobPlaintext): Promise<VaultPrivateKeys> {
  const [signingPriv, signingPub, dhPriv, dhPub] = await Promise.all([
    crypto.subtle.importKey('jwk', blob.signingPrivateKey,
      { name: 'ECDSA', namedCurve: SIGNAL.CURVE }, true, ['sign']),
    crypto.subtle.importKey('jwk', blob.signingPublicKey,
      { name: 'ECDSA', namedCurve: SIGNAL.CURVE }, true, ['verify']),
    crypto.subtle.importKey('jwk', blob.dhPrivateKey,
      { name: 'ECDH', namedCurve: SIGNAL.CURVE }, true, ['deriveKey', 'deriveBits']),
    crypto.subtle.importKey('jwk', blob.dhPublicKey,
      { name: 'ECDH', namedCurve: SIGNAL.CURVE }, true, []),
  ])

  const importedSpk = await importVaultSpk(blob.signedPreKey)
  const importedPrevious = await Promise.all(
    (blob.previousSignedPreKeys ?? []).map(importVaultSpk)
  )

  const preKeys = await Promise.all(blob.preKeys.map(async pk => ({
    keyId: pk.keyId,
    privateKey: await crypto.subtle.importKey('jwk', pk.privateKey,
      { name: 'ECDH', namedCurve: SIGNAL.CURVE }, true, ['deriveKey', 'deriveBits']),
    publicKey: await crypto.subtle.importKey('jwk', pk.publicKey,
      { name: 'ECDH', namedCurve: SIGNAL.CURVE }, true, []),
    publicKeyBase64: pk.publicKeyBase64,
  })))

  return {
    signingPrivateKey: signingPriv,
    signingPublicKey: signingPub,
    dhPrivateKey: dhPriv,
    dhPublicKey: dhPub,
    signingPublicKeyBase64: blob.signingPublicKeyBase64,
    dhPublicKeyBase64: blob.dhPublicKeyBase64,
    signedPreKey: importedSpk,
    previousSignedPreKeys: importedPrevious,
    preKeys,
    nextPreKeyId: blob.nextPreKeyId,
  }
}

async function recoverVaultKeys(row: VaultDeviceKeysRow): Promise<VaultPrivateKeys> {
  if (!cachedVaultKey) {
    throw new Error('Vault wrapping key not cached — call deriveAndCacheVaultKey first')
  }

  const blob = await decryptBlob(row.encrypted_blob, row.iv, cachedVaultKey)
  return importVaultKeys(blob)
}

export async function getVaultIdentityDh(
  userId: string,
): Promise<{ dhPrivateKey: CryptoKey; dhPublicKeyBase64: string } | null> {
  if (_cachedVaultDh && _cachedVaultDh.userId === userId) {
    return { dhPrivateKey: _cachedVaultDh.dhPrivateKey, dhPublicKeyBase64: _cachedVaultDh.dhPublicKeyBase64 }
  }
  const { data: vaultRow } = await supabase
    .from('vault_device_keys')
    .select('*')
    .eq('user_id', userId)
    .single()
  if (!vaultRow) return null
  try { if (_vaultKeyReady) await _vaultKeyReady } catch { }
  if (!cachedVaultKey) {
    const row = vaultRow as VaultDeviceKeysRow
    await restoreVaultKeyFromIdb(userId, row.salt, row.kdf_iterations)
  }
  if (!cachedVaultKey) return null
  const keys = await recoverVaultKeys(vaultRow as VaultDeviceKeysRow)
  _cachedVaultDh = { userId, dhPrivateKey: keys.dhPrivateKey, dhPublicKeyBase64: keys.dhPublicKeyBase64 }
  return { dhPrivateKey: keys.dhPrivateKey, dhPublicKeyBase64: keys.dhPublicKeyBase64 }
}


let _cachedDecryptKeys: { userId: string; version: number; keys: VaultPrivateKeys } | null = null

export class VaultUnavailableError extends Error {
  constructor(reason: string) {
    super(`Vault keys unavailable: ${reason}`)
    this.name = 'VaultUnavailableError'
  }
}

export class VaultLockedError extends Error {
  constructor() {
    super('Vault wrapping key not available on this device')
    this.name = 'VaultLockedError'
  }
}

export async function getVaultDecryptKeys(userId: string): Promise<VaultDecryptKeys | null> {
  const vaultRow = await fetchVaultRow(userId)
  if (!vaultRow) return null

  if (
    _cachedDecryptKeys &&
    _cachedDecryptKeys.userId === userId &&
    _cachedDecryptKeys.version === vaultRow.version
  ) {
    return toDecryptKeys(_cachedDecryptKeys.keys)
  }

  try { if (_vaultKeyReady) await _vaultKeyReady } catch { }

  if (!cachedVaultKey) {
    await restoreVaultKeyFromIdb(userId, vaultRow.salt, vaultRow.kdf_iterations)
  }
  if (!cachedVaultKey) throw new VaultLockedError()

  let vaultKeys: VaultPrivateKeys
  try {
    vaultKeys = await recoverVaultKeys(vaultRow)
  } catch (e) {
    const isAuthTagFailure = e instanceof DOMException && e.name === 'OperationError'
    if (!isAuthTagFailure) throw e
    logger.error('Vault AES-GCM auth failure — password changed; wiping vault for re-provision:', e)
    await wipeVaultParts(userId)
    window.dispatchEvent(new Event(VAULT_UNHEALTHY_EVENT))
    return null
  }

  _cachedDecryptKeys = { userId, version: vaultRow.version, keys: vaultKeys }

  void rotateVaultSignedPreKey(userId, vaultKeys, vaultRow).catch(() => {})

  return toDecryptKeys(vaultKeys)
}

function toDecryptKeys(keys: VaultPrivateKeys): VaultDecryptKeys {
  return {
    dhPrivateKey: keys.dhPrivateKey,
    dhPublicKeyBase64: keys.dhPublicKeyBase64,
    signedPreKeys: [keys.signedPreKey, ...keys.previousSignedPreKeys],
    preKeys: keys.preKeys,
  }
}


async function rotateVaultSignedPreKey(
  userId: string,
  vaultKeys: VaultPrivateKeys,
  vaultRow: VaultDeviceKeysRow
): Promise<void> {
  if (!cachedVaultKey) return

  const spkAgeMs = Date.now() - Date.parse(vaultKeys.signedPreKey.createdAt)
  if (spkAgeMs >= 0 && spkAgeMs < VAULT_SPK_ROTATION_INTERVAL_MS) return

  try {
    const newSpkPair = await generateDhPair()
    const newSpkPubBase64 = await exportPubKey(newSpkPair.publicKey, 'raw')
    const spkPubBytes = base64ToUint8(newSpkPubBase64)
    const newSpkSignature = await signBytes(vaultKeys.signingPrivateKey, spkPubBytes)
    const newSpkId = vaultKeys.signedPreKey.keyId + 1

    const outgoingSpkJwk: VaultStoredSignedPreKey = {
      keyId: vaultKeys.signedPreKey.keyId,
      privateKey: await crypto.subtle.exportKey('jwk', vaultKeys.signedPreKey.privateKey),
      publicKey: await crypto.subtle.exportKey('jwk', vaultKeys.signedPreKey.publicKey),
      publicKeyBase64: vaultKeys.signedPreKey.publicKeyBase64,
      signature: vaultKeys.signedPreKey.signature,
      createdAt: vaultKeys.signedPreKey.createdAt,
    }
    const previousJwk: VaultStoredSignedPreKey[] = await Promise.all(
      vaultKeys.previousSignedPreKeys.map(async s => ({
        keyId: s.keyId,
        privateKey: await crypto.subtle.exportKey('jwk', s.privateKey),
        publicKey: await crypto.subtle.exportKey('jwk', s.publicKey),
        publicKeyBase64: s.publicKeyBase64,
        signature: s.signature,
        createdAt: s.createdAt,
      }))
    )
    const retainedPrevious = [...previousJwk, outgoingSpkJwk]
      .slice(-VAULT_PREVIOUS_SPK_RETENTION)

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
      previousSignedPreKeys: retainedPrevious,
      preKeys: await Promise.all(vaultKeys.preKeys.map(async pk => ({
        keyId: pk.keyId,
        privateKey: await crypto.subtle.exportKey('jwk', pk.privateKey),
        publicKey: await crypto.subtle.exportKey('jwk', pk.publicKey),
        publicKeyBase64: pk.publicKeyBase64,
      }))),
      nextPreKeyId: vaultKeys.nextPreKeyId,
    }

    const newIv = crypto.getRandomValues(new Uint8Array(12))
    const ptBytes = new TextEncoder().encode(JSON.stringify(updatedBlob))
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: newIv },
      cachedVaultKey,
      ptBytes
    )

    const { data: rotateData, error: rotateError } = await supabase
      .from('vault_device_keys')
      .update({
        encrypted_blob: uint8ToBase64(new Uint8Array(ciphertext)),
        iv: uint8ToBase64(newIv),
        version: vaultRow.version + 1,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', userId)
      .eq('version', vaultRow.version)
      .select('user_id')

    if (rotateError || !rotateData?.length) {
      logger.warn('Vault update conflict — another device won the race, skipping')
      return
    }

    await supabase
      .from('signal_key_bundles')
      .update({
        signed_pre_key_id: newSpkId,
        signed_pre_key: newSpkPubBase64,
        signed_pre_key_sig: newSpkSignature,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', userId)
      .eq('device_id', VAULT_DEVICE_ID)

    logger.info(`Vault signed pre-key rotated to ID ${newSpkId}`)
  } catch (e) {
    logger.warn('Failed to rotate vault signed pre-key:', e)
  }
}


async function rewrapVaultBlob(
  userId: string,
  row: { encrypted_blob: string; iv: string; version: number },
  oldWrappingKey: CryptoKey,
  newPassword: string
): Promise<Result<void>> {
  const blob = await decryptBlob(row.encrypted_blob, row.iv, oldWrappingKey)

  const newSalt = crypto.getRandomValues(new Uint8Array(32))
  const newIv = crypto.getRandomValues(new Uint8Array(12))
  const newWrappingKey = await deriveWrappingKey(newPassword, newSalt, VAULT_KDF_ITERATIONS)

  const ptBytes = new TextEncoder().encode(JSON.stringify(blob))
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: newIv },
    newWrappingKey,
    ptBytes
  )

  const { error } = await supabase
    .from('vault_device_keys')
    .update({
      encrypted_blob: uint8ToBase64(new Uint8Array(ciphertext)),
      salt: bytesToHex(newSalt),
      iv: uint8ToBase64(newIv),
      kdf_iterations: VAULT_KDF_ITERATIONS,
      version: row.version + 1,
      updated_at: new Date().toISOString(),
    })
    .eq('user_id', userId)

  if (error) return err(error.message)

  cachedVaultKey = newWrappingKey
  _cachedKeyMeta = { userId, salt: bytesToHex(newSalt), iterations: VAULT_KDF_ITERATIONS }
  void persistVaultKeyToIdb({
    key: newWrappingKey,
    userId,
    salt: bytesToHex(newSalt),
    iterations: VAULT_KDF_ITERATIONS,
  }).catch(() => logger.warn('Failed to persist re-encrypted vault key to IDB'))

  logger.info('Vault keys re-encrypted with new password')
  return ok(undefined)
}

export async function reEncryptVaultKeys(
  userId: string,
  oldPassword: string,
  newPassword: string
): Promise<Result<void>> {
  try {
    const { data: row } = await supabase
      .from('vault_device_keys')
      .select('*')
      .eq('user_id', userId)
      .single()

    if (!row) return ok(undefined)

    const oldWrappingKey = await deriveWrappingKey(oldPassword, hexToBytes(row.salt), row.kdf_iterations)
    return await rewrapVaultBlob(userId, row, oldWrappingKey, newPassword)
  } catch (e) {
    logger.error('Failed to re-encrypt vault keys:', e)
    return err(e instanceof Error ? e.message : 'Unknown error')
  }
}

export async function reEncryptVaultKeysWithCachedKey(
  userId: string,
  newPassword: string
): Promise<Result<boolean>> {
  try {
    const { data: row } = await supabase
      .from('vault_device_keys')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle()

    if (!row) return ok(false)

    if (!cachedVaultKey) {
      await restoreVaultKeyFromIdb(userId, row.salt, row.kdf_iterations)
    }
    if (!cachedVaultKey) return ok(false)

    const res = await rewrapVaultBlob(userId, row, cachedVaultKey, newPassword)
    if (!res.ok) return err(res.error)
    return ok(true)
  } catch (e) {
    logger.warn('Recovery vault preservation skipped:', e)
    return ok(false)
  }
}
