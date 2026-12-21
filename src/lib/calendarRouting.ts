
import type { MessageContent, CalendarEventContent } from './signal/messageContent'
import type { CalendarEvent } from '../Types/CalendarTypes'
import { useCalendarStore, allCalendarStoreEvents } from '../stores/useCalendarStore'
import { mergeTrackingData, isTrackingExpired } from '../Types/TrackingTypes'
import { loadCalendarTombstones, addCalendarTombstone, clearPendingVaultSend, deleteCalendarEvent } from './calendarEventStore'

export function isCalendarEvent(content: MessageContent | undefined | null): content is CalendarEventContent {
  return content?.type === 'calendar_event'
}

export function publishFullReplayLiveIds(ids: string[]): void {
  useCalendarStore.getState().appendFullReplayLiveIds(ids)
}

export function poisonFullReplayReconcile(): void {
  useCalendarStore.getState().setFullReplayLiveIds(null)
}

let _tombstones: Set<string> = new Set()

export function getTombstones(): Set<string> {
  return _tombstones
}

export async function initCalendarTombstones(): Promise<void> {
  _tombstones = await loadCalendarTombstones()
}

export function routeCalendarEvent(content: CalendarEventContent): void {
  const { action, data } = content
  const store = useCalendarStore.getState()

  if (action === 'delete') {
    _tombstones.add(data.id)
    addCalendarTombstone(data.id).catch(() => {})
    store.removeEvent(data.id)
    return
  }

  if (_tombstones.has(data.id)) return

  upsertRouted(data as Partial<CalendarEvent> & { id: string })
}

function upsertRouted(data: Partial<CalendarEvent> & { id: string }): void {
  const store = useCalendarStore.getState()
  const existing = allCalendarStoreEvents().find(e => e.id === data.id)
  if (!existing) {
    store.addEvent(data as CalendarEvent)
    return
  }
  if (existing.tracking_data && data.tracking_data) {
    store.updateEvent(data.id, { ...data, tracking_data: mergeTrackingData(existing.tracking_data, data.tracking_data) })
  } else {
    store.updateEvent(data.id, data)
  }
}

export function snapshotCalendarEvents(clinicId: string, vaultLiveIds?: Set<string>): CalendarEvent[] {
  const now = Date.now()
  return allCalendarStoreEvents().filter(e => {
    if (_tombstones.has(e.id)) return false
    if (e.tracking_data && isTrackingExpired(e.tracking_data, now)) return false
    const inClinic = e.clinic_id === clinicId || (e.target_clinic_ids?.includes(clinicId) ?? false)
    if (!inClinic) return false
    if (vaultLiveIds && e.originId && !vaultLiveIds.has(e.id)) return false
    return true
  })
}

export async function applyCalendarTombstones(ids: string[]): Promise<void> {
  if (ids.length === 0) return
  const store = useCalendarStore.getState()
  for (const id of ids) {
    _tombstones.add(id)
    store.removeEvent(id)
  }
  await Promise.all(ids.map(id => addCalendarTombstone(id).catch(() => {})))
}

export async function purgeExpiredTracking(now = Date.now()): Promise<number> {
  const store = useCalendarStore.getState()
  if (!store.hydrated) return 0
  const gone = new Set(store.tracking.filter(e => e.tracking_data && isTrackingExpired(e.tracking_data, now)).map(e => e.id))
  if (gone.size === 0) return 0
  store.setEvents(allCalendarStoreEvents().filter(e => !gone.has(e.id)))
  await Promise.all([...gone].flatMap(id => [deleteCalendarEvent(id).catch(() => {}), clearPendingVaultSend(id).catch(() => {})]))
  return gone.size
}

export function loadSnapshotCalendarEvents(events: CalendarEvent[]): void {
  for (const ev of events) {
    if (_tombstones.has(ev.id)) continue
    upsertRouted(ev)
  }
}
