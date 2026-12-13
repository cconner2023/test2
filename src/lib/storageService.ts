import { getDb } from './offlineDb'
import { dbName } from './idbEnv'

export interface StorageStats {
  syncQueue: { pending: number; synced: number; failed: number }
  calendar: { events: number; tombstones: number; pendingVaultSends: number }
  property: { items: number; locations: number; discrepancies: number }
  map: { overlays: number; tileSizeBytes: number }
  messages: { messages: number; outboundPending: number }
}

async function countIdbStore(name: string, storeName: string): Promise<number> {
  return new Promise((resolve) => {
    const req = indexedDB.open(name)
    req.onsuccess = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(storeName)) {
        db.close()
        resolve(0)
        return
      }
      const tx = db.transaction(storeName, 'readonly')
      const cr = tx.objectStore(storeName).count()
      cr.onsuccess = () => { db.close(); resolve(cr.result) }
      cr.onerror = () => { db.close(); resolve(0) }
    }
    req.onerror = () => resolve(0)
    req.onblocked = () => resolve(0)
  })
}

export async function getStorageStats(): Promise<StorageStats> {
  const db = await getDb()

  const allSync = await db.getAll('syncQueue')
  const pending = allSync.filter(i => i.status === 'pending').length
  const synced  = allSync.filter(i => i.status === 'synced').length
  const failed  = allSync.filter(i => i.status === 'failed').length

  const [items, locations, discrepancies, overlays] = await Promise.all([
    db.count('propertyItems'),
    db.count('propertyLocations'),
    db.count('propertyDiscrepancies'),
    db.count('mapOverlays'),
  ])

  const tileMetaAll = await db.getAll('tileMetadata')
  const tileSizeBytes = tileMetaAll.reduce((sum, m) => sum + (m.sizeBytes || 0), 0)

  const [events, tombstones, pendingVaultSends, messages, outboundPending] = await Promise.all([
    countIdbStore(dbName('adtmc-calendar-events'), 'events'),
    countIdbStore(dbName('adtmc-calendar-events'), 'tombstones'),
    countIdbStore(dbName('adtmc-calendar-events'), 'pendingVaultSends'),
    countIdbStore(dbName('adtmc-message-store'), 'messages'),
    countIdbStore(dbName('adtmc-outbound-queue'), 'queue'),
  ])

  return {
    syncQueue: { pending, synced, failed },
    calendar:  { events, tombstones, pendingVaultSends },
    property:  { items, locations, discrepancies },
    map:       { overlays, tileSizeBytes },
    messages:  { messages, outboundPending },
  }
}
