
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { dbName } from './idbEnv'

const DB_BASE = 'adtmc-attachment-cache'
const CAP_BYTES = 150 * 1024 * 1024

interface CacheDB extends DBSchema {
  blobs: { key: string; value: { key: string; bytes: ArrayBuffer } }
  meta: { key: string; value: { key: string; size: number; at: number }; indexes: { 'by-at': number } }
}

let dbPromise: Promise<IDBPDatabase<CacheDB>> | null = null

function db(): Promise<IDBPDatabase<CacheDB>> {
  dbPromise ??= openDB<CacheDB>(dbName(DB_BASE), 1, {
    upgrade(d) {
      d.createObjectStore('blobs', { keyPath: 'key' })
      d.createObjectStore('meta', { keyPath: 'key' }).createIndex('by-at', 'at')
    },
  })
  return dbPromise
}

export const cacheKeyFor = (objectKey: string) => objectKey

export async function getCachedCiphertext(cacheKey: string): Promise<Uint8Array | null> {
  try {
    const d = await db()
    const row = await d.get('blobs', cacheKey)
    if (!row) return null
    const meta = await d.get('meta', cacheKey)
    if (meta) await d.put('meta', { ...meta, at: Date.now() })
    return new Uint8Array(row.bytes)
  } catch {
    return null
  }
}

export async function hasCachedCiphertext(cacheKey: string): Promise<boolean> {
  try {
    const d = await db()
    return (await d.getKey('blobs', cacheKey)) !== undefined
  } catch {
    return false
  }
}

export async function putCachedCiphertext(cacheKey: string, bytes: Uint8Array): Promise<void> {
  try {
    if (bytes.byteLength > CAP_BYTES / 4) return
    const d = await db()
    const tx = d.transaction(['blobs', 'meta'], 'readwrite')
    const copy = bytes.slice().buffer
    await tx.objectStore('blobs').put({ key: cacheKey, bytes: copy })
    await tx.objectStore('meta').put({ key: cacheKey, size: bytes.byteLength, at: Date.now() })
    await tx.done
    await evict(d)
  } catch {
  }
}

export async function deleteCachedCiphertext(objectKeys: string[]): Promise<void> {
  try {
    const d = await db()
    const tx = d.transaction(['blobs', 'meta'], 'readwrite')
    for (const k of objectKeys) {
      await tx.objectStore('blobs').delete(k)
      await tx.objectStore('meta').delete(k)
    }
    await tx.done
  } catch { }
}

export async function clearAttachmentCache(): Promise<void> {
  try {
    const d = await db()
    const tx = d.transaction(['blobs', 'meta'], 'readwrite')
    await tx.objectStore('blobs').clear()
    await tx.objectStore('meta').clear()
    await tx.done
  } catch { }
}

async function evict(d: IDBPDatabase<CacheDB>): Promise<void> {
  const all = await d.getAllFromIndex('meta', 'by-at')
  let total = all.reduce((n, m) => n + m.size, 0)
  if (total <= CAP_BYTES) return
  const tx = d.transaction(['blobs', 'meta'], 'readwrite')
  for (const m of all) {
    if (total <= CAP_BYTES) break
    await tx.objectStore('blobs').delete(m.key)
    await tx.objectStore('meta').delete(m.key)
    total -= m.size
  }
  await tx.done
}
