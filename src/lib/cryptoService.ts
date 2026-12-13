
import { type DBSchema, type IDBPDatabase } from 'idb'
import { supabase } from './supabase'
import { createLogger } from '../Utilities/Logger'
import { createIdbSingleton } from './idbFactory'
import { withTimeout } from '../Utilities/withTimeout'
import { uint8ToBase64, base64ToUint8 } from '../Utilities/textCodec'
import { aesGcmEncrypt, aesGcmDecrypt } from './aesGcm'
import { succeed, fail, type ServiceResult } from './result'
import { getErrorMessage } from '../Utilities/errorUtils'

const logger = createLogger('CryptoService')


const ENCRYPTED_PREFIX = 'enc.v1:'


interface KeyStoreDB extends DBSchema {
  keys: {
    key: string
    value: CryptoKey
  }
}

const KEY_DB_NAME = 'packagebackend-keystore'
const KEY_DB_VERSION = 1

const { getDb: getKeyDb, reset: resetKeyDb } = createIdbSingleton<KeyStoreDB>(KEY_DB_NAME, KEY_DB_VERSION, {
  upgrade(db) {
    if (!db.objectStoreNames.contains('keys')) {
      db.createObjectStore('keys')
    }
  },
})

const KEY_DB_TIMEOUT_MS = 5000

async function runKeyDb<T>(label: string, op: (db: IDBPDatabase<KeyStoreDB>) => Promise<T>): Promise<T> {
  try {
    return await withTimeout(getKeyDb().then(op), KEY_DB_TIMEOUT_MS, label)
  } catch (err) {
    logger.warn(`${label} failed, retrying on a fresh connection:`, err)
    resetKeyDb()
    return withTimeout(getKeyDb().then(op), KEY_DB_TIMEOUT_MS, label)
  }
}


const keyCache = new Map<string, CryptoKey>()

let barcodeKeyCache: CryptoKey | null = null
let barcodeKeyPersisted = false
let barcodeKeyInflight: Promise<CryptoKey | null> | null = null
let barcodePersistInflight: Promise<boolean> | null = null
let barcodeKeyGen = 0
const BARCODE_KEY_ID = 'barcode_v1'
const BARCODE_STORE_KEY = `app:${BARCODE_KEY_ID}`

function storeKey(clinicId: string): string {
  return `clinic:${clinicId}`
}


async function importKey(rawKeyBase64: string): Promise<CryptoKey> {
  const keyBytes = base64ToUint8(rawKeyBase64)
  return crypto.subtle.importKey(
    'raw',
    keyBytes.buffer as ArrayBuffer,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

export function generateClinicKeyBase64(): string {
  const keyBytes = crypto.getRandomValues(new Uint8Array(32))
  return uint8ToBase64(keyBytes)
}

async function loadKeyFromStore(clinicId: string): Promise<CryptoKey | null> {
  try {
    const key = await runKeyDb('keyStore.loadClinic', db => db.get('keys', storeKey(clinicId)))
    return key ?? null
  } catch (err) {
    logger.warn('Failed to load clinic key from store:', err)
    return null
  }
}

async function saveKeyToStore(clinicId: string, key: CryptoKey): Promise<void> {
  await runKeyDb('keyStore.saveClinic', db => db.put('keys', key, storeKey(clinicId)))
}

async function fetchClinicKeyFromServer(clinicId: string): Promise<string | null> {
  try {
    const { data, error } = await supabase
      .from('clinics')
      .select('encryption_key')
      .eq('id', clinicId)
      .single()

    if (error || !data?.encryption_key) {
      logger.warn(`Failed to fetch encryption key for clinic ${clinicId}:`, error?.message)
      return null
    }

    return data.encryption_key as string
  } catch (err) {
    logger.warn('Failed to fetch clinic encryption key:', err)
    return null
  }
}

async function getClinicKey(clinicId: string): Promise<CryptoKey | null> {
  const cached = keyCache.get(clinicId)
  if (cached) return cached

  const stored = await loadKeyFromStore(clinicId)
  if (stored) {
    keyCache.set(clinicId, stored)
    return stored
  }

  const rawKeyBase64 = await fetchClinicKeyFromServer(clinicId)
  if (!rawKeyBase64) return null

  const cryptoKey = await importKey(rawKeyBase64)

  keyCache.set(clinicId, cryptoKey)
  await saveKeyToStore(clinicId, cryptoKey)

  return cryptoKey
}

export async function getClinicRawKeyBase64(clinicId: string): Promise<string | null> {
  return fetchClinicKeyFromServer(clinicId)
}

export async function prefetchClinicKey(clinicId: string): Promise<void> {
  const key = await getClinicKey(clinicId)
  if (key) {
    logger.info('Clinic encryption key cached for offline use')
  } else {
    logger.warn('Could not prefetch clinic encryption key')
  }
}

export async function prefetchClinicKeys(clinicIds: string[]): Promise<void> {
  await Promise.all(clinicIds.map((id) => getClinicKey(id)))
}


export async function getBarcodeKey(): Promise<CryptoKey | null> {
  if (barcodeKeyCache) {
    if (!barcodeKeyPersisted) void persistBarcodeKey(barcodeKeyCache)
    return barcodeKeyCache
  }
  barcodeKeyInflight ??= loadBarcodeKey().finally(() => { barcodeKeyInflight = null })
  return barcodeKeyInflight
}

async function loadBarcodeKey(): Promise<CryptoKey | null> {
  const gen = barcodeKeyGen

  try {
    const stored = await runKeyDb('keyStore.loadBarcode', db => db.get('keys', BARCODE_STORE_KEY))
    if (stored) {
      if (gen === barcodeKeyGen) { barcodeKeyCache = stored; barcodeKeyPersisted = true }
      return stored
    }
  } catch (err) {
    logger.warn('Failed to load barcode key from store:', err)
  }

  const abort = new AbortController()
  const abortTimer = setTimeout(() => abort.abort(), 8000)
  let cryptoKey: CryptoKey
  try {
    const { data, error } = await supabase
      .from('app_keys')
      .select('key_base64')
      .eq('id', BARCODE_KEY_ID)
      .abortSignal(abort.signal)
      .single()

    if (error || !data?.key_base64) {
      logger.warn('Failed to fetch barcode key from server:', error?.message)
      return null
    }
    cryptoKey = await importKey(data.key_base64)
  } catch (err) {
    logger.warn('Failed to fetch barcode encryption key:', err)
    return null
  } finally {
    clearTimeout(abortTimer)
  }

  if (gen !== barcodeKeyGen) return cryptoKey

  barcodeKeyCache = cryptoKey
  barcodeKeyPersisted = false
  void persistBarcodeKey(cryptoKey)
  return cryptoKey
}

function persistBarcodeKey(key: CryptoKey): Promise<boolean> {
  barcodePersistInflight ??= (async () => {
    const gen = barcodeKeyGen
    requestStoragePersistence()
    try {
      const landed = await runKeyDb('keyStore.saveBarcode', async db => {
        if (gen !== barcodeKeyGen) return false
        await db.put('keys', key, BARCODE_STORE_KEY)
        return !!(await db.get('keys', BARCODE_STORE_KEY))
      })
      if (gen !== barcodeKeyGen) return false
      if (!landed) throw new Error('barcode key did not persist')
      if (gen === barcodeKeyGen && barcodeKeyCache === key) barcodeKeyPersisted = true
      return true
    } catch (err) {
      logger.warn('Failed to persist barcode key (will retry):', err)
      return false
    }
  })().finally(() => { barcodePersistInflight = null })
  return barcodePersistInflight
}

let storagePersistRequested = false
function requestStoragePersistence(): void {
  if (storagePersistRequested) return
  storagePersistRequested = true
  navigator.storage?.persist?.().catch(() => { })
}

export async function prefetchBarcodeKey(): Promise<void> {
  const key = await getBarcodeKey()
  if (!key) {
    logger.warn('Could not prefetch barcode encryption key')
    return
  }
  if (barcodeKeyPersisted || await persistBarcodeKey(key)) {
    logger.info('Barcode encryption key cached')
  } else {
    logger.warn('Barcode key held in memory only; disk write will be retried')
  }
}



function isEncrypted(value: string): boolean {
  return value.startsWith(ENCRYPTED_PREFIX)
}

async function encryptField(key: CryptoKey, plaintext: string): Promise<string> {
  const encoded = new TextEncoder().encode(plaintext)
  const combined = await aesGcmEncrypt(key, encoded)
  return ENCRYPTED_PREFIX + uint8ToBase64(combined)
}

async function decryptField(key: CryptoKey, value: string): Promise<string> {
  if (!value.startsWith(ENCRYPTED_PREFIX)) {
    return value
  }

  const payload = value.slice(ENCRYPTED_PREFIX.length)
  const combined = base64ToUint8(payload)

  const plainBytes = await aesGcmDecrypt(key, combined)
  return new TextDecoder().decode(plainBytes)
}


export async function encryptAuditPayload(
  clinicId: string,
  payload: unknown
): Promise<string | null> {
  const key = await getClinicKey(clinicId)
  if (!key) {
    logger.warn('Cannot encrypt audit payload: clinic key not available')
    return null
  }
  return encryptField(key, JSON.stringify(payload))
}

export async function decryptAuditPayload<T = unknown>(
  clinicId: string,
  value: string | null | undefined
): Promise<T | null> {
  if (!value) return null
  const key = await getClinicKey(clinicId)
  if (!key) {
    logger.warn('Cannot decrypt audit payload: clinic key not available')
    return null
  }
  try {
    return JSON.parse(await decryptField(key, value)) as T
  } catch (err) {
    logger.warn('Failed to decrypt audit payload:', err)
    return null
  }
}


export async function encryptWithRawKey(
  rawKeyBase64: string,
  plaintext: string | null
): Promise<string | null> {
  if (!plaintext) return plaintext
  if (isEncrypted(plaintext)) return plaintext
  const key = await importKey(rawKeyBase64)
  return encryptField(key, plaintext)
}

export async function decryptWithRawKey(
  rawKeyBase64: string,
  ciphertext: string | null
): Promise<string | null> {
  if (!ciphertext) return ciphertext
  if (!isEncrypted(ciphertext)) return ciphertext
  const key = await importKey(rawKeyBase64)
  return decryptField(key, ciphertext)
}

export async function encryptClinicField(
  clinicId: string,
  plaintext: string | null
): Promise<string | null> {
  if (!plaintext) return plaintext
  if (isEncrypted(plaintext)) return plaintext
  const key = await getClinicKey(clinicId)
  if (!key) {
    logger.warn('Cannot encrypt clinic field: key not available')
    return plaintext
  }
  return encryptField(key, plaintext)
}


export async function clearKeyStore(): Promise<void> {
  try {
    keyCache.clear()
    barcodeKeyCache = null
    barcodeKeyPersisted = false
    barcodeKeyGen++
    await runKeyDb('keyStore.clear', async db => {
      const tx = db.transaction('keys', 'readwrite')
      await tx.objectStore('keys').clear()
      await tx.done
    })
    logger.info('Cleared crypto key store')
  } catch (err) {
    logger.warn('Failed to clear crypto key store:', err)
  }
}


export async function rotateClinicKey(
  clinicId: string
): Promise<ServiceResult> {
  try {
    const oldRawKey = await fetchClinicKeyFromServer(clinicId)
    if (!oldRawKey) return fail('Could not fetch current clinic key')

    const newRawKeyBase64 = generateClinicKeyBase64()

    const { error: updateError } = await supabase
      .from('clinics')
      .update({ encryption_key: newRawKeyBase64 })
      .eq('id', clinicId)

    if (updateError) return fail(updateError.message)

    const newCryptoKey = await importKey(newRawKeyBase64)
    keyCache.set(clinicId, newCryptoKey)
    await saveKeyToStore(clinicId, newCryptoKey)

    logger.info(`Rotated encryption key for clinic ${clinicId}`)
    return succeed()
  } catch (err) {
    const message = getErrorMessage(err)
    logger.error('Key rotation failed:', message)
    return fail(message)
  }
}

