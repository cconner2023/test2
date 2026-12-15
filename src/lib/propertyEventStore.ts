import { type DBSchema } from 'idb'
import { createLogger } from '../Utilities/Logger'
import { createIdbSingleton } from './idbFactory'
import type { PropertyEntity, PropertyEventPayload, AuditEventPayload } from './signal/messageContent'

const logger = createLogger('PropertyEventStore')

interface PropertyTombstone {
  id: string
  deletedAt: number
}

export interface PendingPropertySend {
  key: string
  entity: PropertyEntity
  action: 'c' | 'u' | 'd'
  payload: PropertyEventPayload
  holderIds: string[]
  authoringClinicId: string | null
  queuedAt: number
  remainingTargets?: string[]
}

export interface PendingAuditSend {
  key: string
  action: 'c' | 'u' | 'd'
  payload: AuditEventPayload
  authoringClinicId: string | null
  queuedAt: number
  remainingTargets?: string[]
}

interface PropertyEventsDB extends DBSchema {
  itemTombstones: {
    key: string
    value: PropertyTombstone
  }
  zoneTombstones: {
    key: string
    value: PropertyTombstone
  }
  auditTombstones: {
    key: string
    value: PropertyTombstone
  }
  custodyTombstones: {
    key: string
    value: PropertyTombstone
  }
  pendingPropertySends: {
    key: string
    value: PendingPropertySend
  }
  pendingAuditSends: {
    key: string
    value: PendingAuditSend
  }
}

const DB_NAME = 'adtmc-property-events'
const DB_VERSION = 3

const { getDb } = createIdbSingleton<PropertyEventsDB>(
  DB_NAME,
  DB_VERSION,
  {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore('itemTombstones', { keyPath: 'id' })
        db.createObjectStore('zoneTombstones', { keyPath: 'id' })
        db.createObjectStore('pendingPropertySends', { keyPath: 'key' })
      }
      if (oldVersion < 2) {
        db.createObjectStore('auditTombstones', { keyPath: 'id' })
        db.createObjectStore('pendingAuditSends', { keyPath: 'key' })
      }
      if (oldVersion < 3) {
        db.createObjectStore('custodyTombstones', { keyPath: 'id' })
      }
    },
  },
)

type TombstoneStore = 'itemTombstones' | 'zoneTombstones' | 'auditTombstones' | 'custodyTombstones'

async function addTombstone(store: TombstoneStore, id: string): Promise<void> {
  try {
    const db = await getDb()
    await db.put(store, { id, deletedAt: Date.now() })
  } catch (e) {
    logger.warn(`Failed to write ${store} tombstone:`, e)
  }
}

async function loadTombstones(store: TombstoneStore): Promise<Set<string>> {
  try {
    const db = await getDb()
    const all = await db.getAll(store)
    return new Set(all.map(t => t.id))
  } catch (e) {
    logger.warn(`Failed to load ${store} tombstones:`, e)
    return new Set()
  }
}

async function clearExpired(store: TombstoneStore, maxAgeDays: number): Promise<void> {
  try {
    const db = await getDb()
    const cutoff = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000
    const all = await db.getAll(store)
    const tx = db.transaction(store, 'readwrite')
    for (const entry of all) {
      if (entry.deletedAt < cutoff) tx.store.delete(entry.id)
    }
    await tx.done
  } catch (e) {
    logger.warn(`Failed to clear expired ${store} tombstones:`, e)
  }
}

export const addItemTombstone = (id: string) => addTombstone('itemTombstones', id)
export const loadItemTombstones = () => loadTombstones('itemTombstones')
export const clearExpiredItemTombstones = (maxAgeDays = 180) => clearExpired('itemTombstones', maxAgeDays)

export const addZoneTombstone = (id: string) => addTombstone('zoneTombstones', id)
export const loadZoneTombstones = () => loadTombstones('zoneTombstones')
export const clearExpiredZoneTombstones = (maxAgeDays = 180) => clearExpired('zoneTombstones', maxAgeDays)

export const addAuditTombstone = (id: string) => addTombstone('auditTombstones', id)
export const loadAuditTombstones = () => loadTombstones('auditTombstones')
export const clearExpiredAuditTombstones = (maxAgeDays = 180) => clearExpired('auditTombstones', maxAgeDays)

export const addCustodyTombstone = (id: string) => addTombstone('custodyTombstones', id)
export const loadCustodyTombstones = () => loadTombstones('custodyTombstones')
export const clearExpiredCustodyTombstones = (maxAgeDays = 180) => clearExpired('custodyTombstones', maxAgeDays)

export async function queuePendingPropertySend(entry: Omit<PendingPropertySend, 'queuedAt'>): Promise<void> {
  try {
    const db = await getDb()
    await db.put('pendingPropertySends', { ...entry, queuedAt: Date.now() })
  } catch (e) {
    logger.warn('Failed to queue pending property send:', e)
  }
}

export async function patchPendingPropertySend(
  item: PendingPropertySend,
  patch: Partial<Pick<PendingPropertySend, 'remainingTargets' | 'payload'>>,
): Promise<void> {
  try {
    const db = await getDb()
    const tx = db.transaction('pendingPropertySends', 'readwrite')
    const current = await tx.store.get(item.key)
    if (current && current.queuedAt === item.queuedAt) await tx.store.put({ ...current, ...patch })
    await tx.done
  } catch (e) {
    logger.warn('Failed to patch pending property send:', e)
  }
}

export async function loadPendingPropertySends(): Promise<PendingPropertySend[]> {
  try {
    const db = await getDb()
    return db.getAll('pendingPropertySends')
  } catch (e) {
    logger.warn('Failed to load pending property sends:', e)
    return []
  }
}

export async function clearPendingPropertySend(key: string, queuedAt?: number): Promise<void> {
  try {
    const db = await getDb()
    if (queuedAt === undefined) {
      await db.delete('pendingPropertySends', key)
      return
    }
    const tx = db.transaction('pendingPropertySends', 'readwrite')
    const current = await tx.store.get(key)
    if (current && current.queuedAt === queuedAt) await tx.store.delete(key)
    await tx.done
  } catch (e) {
    logger.warn('Failed to clear pending property send:', e)
  }
}

export async function clearPendingPropertySendsForClinic(clinicId: string): Promise<void> {
  try {
    const db = await getDb()
    const all = await db.getAll('pendingPropertySends')
    const stale = all.filter((s) => s.authoringClinicId === clinicId)
    if (stale.length === 0) return
    const tx = db.transaction('pendingPropertySends', 'readwrite')
    await Promise.all([...stale.map((s) => tx.store.delete(s.key)), tx.done])
  } catch (e) {
    logger.warn('Failed to clear pending property sends for clinic:', e)
  }
}

export async function clearAllPendingPropertySends(): Promise<void> {
  try {
    const db = await getDb()
    await db.clear('pendingPropertySends')
  } catch (e) {
    logger.warn('Failed to clear pending property sends:', e)
  }
}

export async function queuePendingAuditSend(entry: Omit<PendingAuditSend, 'queuedAt'>): Promise<void> {
  try {
    const db = await getDb()
    await db.put('pendingAuditSends', { ...entry, queuedAt: Date.now() })
  } catch (e) {
    logger.warn('Failed to queue pending audit send:', e)
  }
}

export async function patchPendingAuditSend(
  item: PendingAuditSend,
  patch: Partial<Pick<PendingAuditSend, 'remainingTargets' | 'payload'>>,
): Promise<void> {
  try {
    const db = await getDb()
    const tx = db.transaction('pendingAuditSends', 'readwrite')
    const current = await tx.store.get(item.key)
    if (current && current.queuedAt === item.queuedAt) await tx.store.put({ ...current, ...patch })
    await tx.done
  } catch (e) {
    logger.warn('Failed to patch pending audit send:', e)
  }
}

export async function loadPendingAuditSends(): Promise<PendingAuditSend[]> {
  try {
    const db = await getDb()
    return db.getAll('pendingAuditSends')
  } catch (e) {
    logger.warn('Failed to load pending audit sends:', e)
    return []
  }
}

export async function clearPendingAuditSend(key: string, queuedAt?: number): Promise<void> {
  try {
    const db = await getDb()
    if (queuedAt === undefined) {
      await db.delete('pendingAuditSends', key)
      return
    }
    const tx = db.transaction('pendingAuditSends', 'readwrite')
    const current = await tx.store.get(key)
    if (current && current.queuedAt === queuedAt) await tx.store.delete(key)
    await tx.done
  } catch (e) {
    logger.warn('Failed to clear pending audit send:', e)
  }
}

export async function clearPendingAuditSendsForClinic(clinicId: string): Promise<void> {
  try {
    const db = await getDb()
    const all = await db.getAll('pendingAuditSends')
    const stale = all.filter((s) => s.authoringClinicId === clinicId)
    if (stale.length === 0) return
    const tx = db.transaction('pendingAuditSends', 'readwrite')
    await Promise.all([...stale.map((s) => tx.store.delete(s.key)), tx.done])
  } catch (e) {
    logger.warn('Failed to clear pending audit sends for clinic:', e)
  }
}

export async function clearAllPendingAuditSends(): Promise<void> {
  try {
    const db = await getDb()
    await db.clear('pendingAuditSends')
  } catch (e) {
    logger.warn('Failed to clear pending audit sends:', e)
  }
}
