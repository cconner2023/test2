
import { useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { useCalendarStore } from '../stores/useCalendarStore'
import { useCalendarVault } from './useCalendarVault'
import { useAuth } from './useAuth'
import { getTombstones } from '../lib/calendarRouting'
import { addCalendarTombstone, clearPendingVaultSend, queuePendingVaultSend } from '../lib/calendarEventStore'
import { generateId, type CalendarEvent } from '../Types/CalendarTypes'
import { mergeTrackingData, type TrackingData } from '../Types/TrackingTypes'
import { createLogger } from '../Utilities/Logger'

const logger = createLogger('TrackingWrite')

async function fetchChain(originClinicId: string): Promise<string[] | null> {
  try {
    const { data, error } = await supabase.rpc('tracking_clinic_chain', { p_clinic_id: originClinicId })
    if (error || !Array.isArray(data)) {
      if (error) logger.warn('tracking_clinic_chain failed:', error.message)
      return null
    }
    const ids = (data as Array<{ clinic_id: string | null }>).map(r => r.clinic_id).filter((x): x is string => !!x)
    return ids.length > 0 ? ids : null
  } catch (e) {
    logger.warn('tracking_clinic_chain threw:', e instanceof Error ? e.message : e)
    return null
  }
}

const findTracking = (id: string) => useCalendarStore.getState().tracking.find(e => e.id === id)

function bumpPush(clinicId: string, kind: TrackingPushKind): void {
  if (!clinicId) return
  supabase.rpc('tracking_push_bump', { p_clinic_id: clinicId, p_kind: kind }).then(({ error }) => {
    if (error) logger.warn('tracking_push_bump failed:', error.message)
  })
}

function commit(next: CalendarEvent, prev: CalendarEvent | undefined): void {
  const store = useCalendarStore.getState()
  if (prev) store.updateEvent(next.id, next)
  else store.addEvent({ ...next, target_clinic_ids: [next.clinic_id] })
}

export type TrackingPushKind = 'checkin' | 'move' | 'transit'

export interface UseTrackingWriteResult {
  checkIn: (originClinicId: string, datas: TrackingData[], createdBy: string) => Promise<TrackingData[]>
  updateEntry: (id: string, mutate: (d: TrackingData) => TrackingData, push?: TrackingPushKind) => Promise<void>
  deleteEntry: (id: string) => Promise<void>
}

export function useTrackingWrite(): UseTrackingWriteResult {
  const { sendEvent, deleteEvents } = useCalendarVault()
  const { user } = useAuth()
  const userId = user?.id ?? null

  const fan = useCallback(async (next: CalendarEvent, prev: CalendarEvent | undefined): Promise<boolean> => {
    const oldTargets = prev?.target_clinic_ids ?? []
    const chain = await fetchChain(next.clinic_id)
    const targets = chain ?? (oldTargets.length > 0 ? oldTargets : [next.clinic_id])
    const latest = findTracking(next.id)
    if (!latest) return true
    const stamped: CalendarEvent = {
      ...next,
      target_clinic_ids: targets,
      tracking_data: latest.tracking_data && next.tracking_data
        ? mergeTrackingData(latest.tracking_data, next.tracking_data)
        : next.tracking_data,
    }
    useCalendarStore.getState().updateEvent(stamped.id, stamped)

    if (prev?.originId) deleteEvents([prev.originId], prev.clinic_id).catch(() => {})

    const fanTo = Array.from(new Set([...oldTargets, ...targets]))
    const originId = await sendEvent('c', stamped, fanTo)
    if (originId) {
      useCalendarStore.getState().updateEvent(stamped.id, { originId })
      return true
    }
    queuePendingVaultSend(stamped).catch(() => {})
    return false
  }, [sendEvent, deleteEvents])

  const send = useCallback(async (next: CalendarEvent, prev: CalendarEvent | undefined): Promise<void> => {
    commit(next, prev)
    await fan(next, prev)
  }, [fan])

  const newEvent = useCallback((originClinicId: string, data: TrackingData, createdBy: string): CalendarEvent => {
    const now = new Date(data.checked_in_at).toISOString()
    return {
      id: generateId(),
      clinic_id: originClinicId,
      title: 'Tracking',
      description: null,
      category: 'other',
      status: 'in_progress',
      start_time: now,
      end_time: now,
      all_day: false,
      location: null,
      opord_notes: null,
      uniform: null,
      report_time: null,
      assigned_to: [],
      property_item_ids: [],
      created_by: createdBy || userId || '',
      created_at: now,
      updated_at: now,
      tracking_data: data,
    }
  }, [userId])

  const checkIn = useCallback(async (originClinicId: string, datas: TrackingData[], createdBy: string): Promise<TrackingData[]> => {
    const events = datas.map(d => newEvent(originClinicId, d, createdBy))
    for (const ev of events) commit(ev, undefined)
    const failed: TrackingData[] = []
    for (const ev of events) {
      if (!(await fan(ev, undefined))) failed.push(ev.tracking_data!)
      bumpPush(originClinicId, 'checkin')
    }
    return failed
  }, [fan, newEvent])

  const updateEntry = useCallback(async (id: string, mutate: (d: TrackingData) => TrackingData, push?: TrackingPushKind) => {
    if (getTombstones().has(id)) return
    const prev = findTracking(id)
    if (!prev?.tracking_data) return
    const next = mutate(prev.tracking_data)
    if (next === prev.tracking_data) return
    await send({ ...prev, tracking_data: next }, prev)
    if (push) bumpPush(prev.clinic_id, push)
  }, [send])

  const deleteEntry = useCallback(async (id: string) => {
    const store = useCalendarStore.getState()
    const prev = findTracking(id)
    getTombstones().add(id)
    addCalendarTombstone(id).catch(() => {})
    clearPendingVaultSend(id).catch(() => {})
    store.removeEvent(id)
    if (!prev) return
    const targets = prev.target_clinic_ids?.length ? prev.target_clinic_ids : [prev.clinic_id]
    await sendEvent('d', { id, clinic_id: prev.clinic_id, target_clinic_ids: targets })
    if (prev.originId) deleteEvents([prev.originId], prev.clinic_id).catch(() => {})
  }, [sendEvent, deleteEvents])

  return { checkIn, updateEntry, deleteEntry }
}
