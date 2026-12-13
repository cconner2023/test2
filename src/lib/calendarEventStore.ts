
import { type DBSchema } from 'idb'
import { createLogger } from '../Utilities/Logger'
import { createIdbSingleton, dropLegacyStore } from './idbFactory'
import type { CalendarEvent } from '../Types/CalendarTypes'

const logger = createLogger('CalendarEventStore')


interface CalendarTombstone {
  id: string
  deletedAt: number
}

export interface PendingVaultSend {
  id: string
  event: Partial<CalendarEvent> & { id: string }
  queuedAt: number
  originId?: string
  fanTargets?: string[]
  remainingTargets?: string[]
}

interface CalendarEventsDB extends DBSchema {
  events: {
    key: string
    value: CalendarEvent
  }
  tombstones: {
    key: string
    value: CalendarTombstone
  }
  pendingVaultSends: {
    key: string
    value: PendingVaultSend
  }
}

const DB_NAME = 'adtmc-calendar-events'
const DB_VERSION = 5

const { getDb, destroy: destroyDb } = createIdbSingleton<CalendarEventsDB>(
  DB_NAME,
  DB_VERSION,
  {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore('events', { keyPath: 'id' })
      }
      if (oldVersion < 2) {
        db.createObjectStore('tombstones', { keyPath: 'id' })
      }
      if (oldVersion < 3) {
        db.createObjectStore('pendingVaultSends', { keyPath: 'id' })
      }
      if (oldVersion < 5) {
        dropLegacyStore(db, 'pendingVaultDeletes')
      }
    },
  },
)


export async function loadCalendarEvents(): Promise<CalendarEvent[]> {
  try {
    const db = await getDb()
    return db.getAll('events')
  } catch (e) {
    logger.warn('Failed to load calendar events from IDB:', e)
    return []
  }
}

export async function putCalendarEvent(event: CalendarEvent): Promise<void> {
  try {
    const db = await getDb()
    await db.put('events', event)
  } catch (e) {
    logger.warn('Failed to put calendar event in IDB:', e)
  }
}

export async function deleteCalendarEvent(id: string): Promise<void> {
  try {
    const db = await getDb()
    await db.delete('events', id)
  } catch (e) {
    logger.warn('Failed to delete calendar event from IDB:', e)
  }
}

export async function saveCalendarEvents(events: CalendarEvent[]): Promise<void> {
  try {
    const db = await getDb()
    const tx = db.transaction('events', 'readwrite')
    await tx.store.clear()
    for (const event of events) {
      tx.store.put(event)
    }
    await tx.done
    logger.info(`Saved ${events.length} calendar events to IDB`)
  } catch (e) {
    logger.warn('Failed to save calendar events to IDB:', e)
  }
}

export async function clearCalendarEvents(): Promise<void> {
  try {
    const db = await getDb()
    await db.clear('events')
    logger.info('Cleared calendar events from IDB')
  } catch (e) {
    logger.warn('Failed to clear calendar events from IDB:', e)
  }
}

export async function deleteCalendarEventsForClinic(clinicId: string): Promise<number> {
  try {
    const db = await getDb()
    const all = await db.getAll('events')
    const victims = all.filter(e => e.clinic_id === clinicId)
    if (victims.length === 0) return 0
    const tx = db.transaction('events', 'readwrite')
    for (const e of victims) tx.store.delete(e.id)
    await tx.done
    logger.info(`Evicted ${victims.length} calendar events for clinic ${clinicId}`)
    return victims.length
  } catch (e) {
    logger.warn('Failed to evict clinic calendar events from IDB:', e)
    return 0
  }
}

export async function destroyCalendarEventStore(): Promise<void> {
  await destroyDb()
}


export async function addCalendarTombstone(eventId: string): Promise<void> {
  try {
    const db = await getDb()
    await db.put('tombstones', { id: eventId, deletedAt: Date.now() })
  } catch (e) {
    logger.warn('Failed to write calendar tombstone:', e)
  }
}

export async function isCalendarTombstoned(eventId: string): Promise<boolean> {
  try {
    const db = await getDb()
    const entry = await db.get('tombstones', eventId)
    return entry !== undefined
  } catch {
    return false
  }
}

export async function loadCalendarTombstones(): Promise<Set<string>> {
  try {
    const db = await getDb()
    const all = await db.getAll('tombstones')
    return new Set(all.map(t => t.id))
  } catch (e) {
    logger.warn('Failed to load calendar tombstones:', e)
    return new Set()
  }
}


export async function queuePendingVaultSend(
  event: Partial<CalendarEvent> & { id: string },
  extras?: Pick<PendingVaultSend, 'originId' | 'fanTargets' | 'remainingTargets'>,
): Promise<void> {
  try {
    const db = await getDb()
    await db.put('pendingVaultSends', { id: event.id, event, queuedAt: Date.now(), ...extras })
  } catch (e) {
    logger.warn('Failed to queue pending vault send:', e)
  }
}

export async function loadPendingVaultSends(): Promise<PendingVaultSend[]> {
  try {
    const db = await getDb()
    return db.getAll('pendingVaultSends')
  } catch (e) {
    logger.warn('Failed to load pending vault sends:', e)
    return []
  }
}

export async function patchPendingVaultSend(
  item: PendingVaultSend,
  patch: Partial<Pick<PendingVaultSend, 'event' | 'originId' | 'fanTargets' | 'remainingTargets'>>,
): Promise<void> {
  try {
    const db = await getDb()
    const tx = db.transaction('pendingVaultSends', 'readwrite')
    const current = await tx.store.get(item.id)
    if (current && current.queuedAt === item.queuedAt) await tx.store.put({ ...current, ...patch })
    await tx.done
  } catch (e) {
    logger.warn('Failed to stamp pending vault send origin:', e)
  }
}

export async function clearPendingVaultSend(id: string, queuedAt?: number): Promise<void> {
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
    logger.warn('Failed to clear pending vault send:', e)
  }
}

export async function clearAllPendingVaultSends(): Promise<void> {
  try {
    const db = await getDb()
    await db.clear('pendingVaultSends')
  } catch (e) {
    logger.warn('Failed to clear pending vault sends:', e)
  }
}

export async function clearExpiredTombstones(maxAgeDays = 180): Promise<void> {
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
    logger.warn('Failed to clear expired tombstones:', e)
  }
}

