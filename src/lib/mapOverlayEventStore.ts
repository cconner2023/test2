
import { type DBSchema } from 'idb'
import { createLogger } from '../Utilities/Logger'
import { createIdbSingleton } from './idbFactory'
import type { MapOverlayPayload } from './signal/messageContent'

const logger = createLogger('MapOverlayEventStore')


interface MapOverlayTombstone {
  id: string
  deletedAt: number
}

export interface PendingVaultSend {
  id: string
  overlay: MapOverlayPayload
  queuedAt: number
  originId?: string
  fanTargets?: string[]
  remainingTargets?: string[]
}

interface MapOverlayEventsDB extends DBSchema {
  tombstones: {
    key: string
    value: MapOverlayTombstone
  }
  pendingVaultSends: {
    key: string
    value: PendingVaultSend
  }
}

const DB_NAME = 'adtmc-map-overlay-events'
const DB_VERSION = 1

const { getDb } = createIdbSingleton<MapOverlayEventsDB>(
  DB_NAME,
  DB_VERSION,
  {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore('tombstones', { keyPath: 'id' })
        db.createObjectStore('pendingVaultSends', { keyPath: 'id' })
      }
    },
  },
)


export async function addOverlayTombstone(overlayId: string): Promise<void> {
  try {
    const db = await getDb()
    await db.put('tombstones', { id: overlayId, deletedAt: Date.now() })
  } catch (e) {
    logger.warn('Failed to write overlay tombstone:', e)
  }
}

export async function loadOverlayTombstones(): Promise<Set<string>> {
  try {
    const db = await getDb()
    const all = await db.getAll('tombstones')
    return new Set(all.map(t => t.id))
  } catch (e) {
    logger.warn('Failed to load overlay tombstones:', e)
    return new Set()
  }
}

export async function clearExpiredOverlayTombstones(maxAgeDays = 180): Promise<void> {
  try {
    const db = await getDb()
    const cutoff = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000
    const all = await db.getAll('tombstones')
    const tx = db.transaction('tombstones', 'readwrite')
    for (const entry of all) {
      if (entry.deletedAt < cutoff) tx.store.delete(entry.id)
    }
    await tx.done
  } catch (e) {
    logger.warn('Failed to clear expired overlay tombstones:', e)
  }
}


export async function queuePendingOverlaySend(
  overlay: MapOverlayPayload,
  extras?: Pick<PendingVaultSend, 'originId' | 'fanTargets' | 'remainingTargets'>,
): Promise<void> {
  try {
    const db = await getDb()
    await db.put('pendingVaultSends', { id: overlay.id, overlay, queuedAt: Date.now(), ...extras })
  } catch (e) {
    logger.warn('Failed to queue pending overlay send:', e)
  }
}

export async function loadPendingOverlaySends(): Promise<PendingVaultSend[]> {
  try {
    const db = await getDb()
    return db.getAll('pendingVaultSends')
  } catch (e) {
    logger.warn('Failed to load pending overlay sends:', e)
    return []
  }
}

export async function patchPendingOverlaySend(
  item: PendingVaultSend,
  patch: Partial<Pick<PendingVaultSend, 'originId' | 'fanTargets' | 'remainingTargets'>>,
): Promise<void> {
  try {
    const db = await getDb()
    const tx = db.transaction('pendingVaultSends', 'readwrite')
    const current = await tx.store.get(item.id)
    if (current && current.queuedAt === item.queuedAt) await tx.store.put({ ...current, ...patch })
    await tx.done
  } catch (e) {
    logger.warn('Failed to stamp pending overlay send origin:', e)
  }
}

export async function clearPendingOverlaySend(id: string, queuedAt?: number): Promise<void> {
  try {
    const db = await getDb()
    if (queuedAt === undefined) {
      await db.delete('pendingVaultSends', id)
      return
    }
    const tx = db.transaction('pendingVaultSends', 'readwrite')
    const current = await tx.store.get(id)
    if (current && current.queuedAt === queuedAt) await tx.store.delete(id)
    await tx.done
  } catch (e) {
    logger.warn('Failed to clear pending overlay send:', e)
  }
}

export async function clearAllPendingOverlaySends(): Promise<void> {
  try {
    const db = await getDb()
    await db.clear('pendingVaultSends')
  } catch (e) {
    logger.warn('Failed to clear pending overlay sends:', e)
  }
}
