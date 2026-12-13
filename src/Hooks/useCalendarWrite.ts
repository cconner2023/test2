
import { useState, useCallback } from 'react'
import { useCalendarStore } from '../stores/useCalendarStore'
import { useCalendarVault, resolveTargetClinics } from './useCalendarVault'
import { useAuth } from './useAuth'
import { getTombstones } from '../lib/calendarRouting'
import { addCalendarTombstone, clearPendingVaultSend } from '../lib/calendarEventStore'
import { deleteCompletionsByCalendarOriginId, relinkCompletionsByOriginId } from '../lib/trainingService'
import { fireNotification } from '../lib/notifyDispatcher'
import type { CalendarEvent } from '../Types/CalendarTypes'
import { createLogger } from '../Utilities/Logger'

const logger = createLogger('CalendarWrite')

export interface UseCalendarWriteResult {
  writeEvent: (event: CalendarEvent) => Promise<boolean>

  vaultUpdate: (event: CalendarEvent) => void

  deleteEvent: (id: string) => Promise<void>

  isWriting: boolean

  isDeleting: boolean
}

export function useCalendarWrite(): UseCalendarWriteResult {
  const [isWriting, setIsWriting] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const { sendEvent, deleteEvents } = useCalendarVault()
  const { user } = useAuth()
  const userId = user?.id ?? null

  const relinkIfNeeded = useCallback((oldOriginId: string | null, newOriginId: string | null): void => {
    if (!oldOriginId || !newOriginId || !userId) return
    relinkCompletionsByOriginId(oldOriginId, newOriginId, userId).catch(() => {})
  }, [userId])

  const writeEvent = useCallback(async (event: CalendarEvent): Promise<boolean> => {
    const store = useCalendarStore.getState()
    const existing = store.events.find(e => e.id === event.id)
    const oldOriginId = existing?.originId ?? null
    const oldTargets = existing?.target_clinic_ids ?? (existing?.clinic_id ? [existing.clinic_id] : [])

    const oldAssigned = existing?.assigned_to ?? []
    const newlyAssigned = (event.assigned_to ?? []).filter(
      id => id !== userId && !oldAssigned.includes(id)
    )

    setIsWriting(true)
    try {
      const newTargets = await resolveTargetClinics(event.clinic_id, event.assigned_to ?? [])
      const stamped: CalendarEvent = { ...event, target_clinic_ids: newTargets }

      const fanUnion = Array.from(new Set([...oldTargets, ...newTargets]))

      if (oldOriginId) deleteEvents([oldOriginId], existing?.clinic_id ?? event.clinic_id)

      const originId = await sendEvent('c', stamped, fanUnion)
      const committed = { ...stamped, ...(originId ? { originId } : {}) }

      if (existing) {
        store.updateEvent(event.id, committed)
      } else {
        store.addEvent(committed)
      }

      relinkIfNeeded(oldOriginId, originId)

      if (newlyAssigned.length > 0) {
        fireNotification({ type: 'calendar_assignment', user_ids: newlyAssigned, author_id: userId ?? undefined })
      }
      return !!originId
    } catch (e) {
      logger.warn('writeEvent failed, committing without originId:', e)
      if (existing) {
        useCalendarStore.getState().updateEvent(event.id, event)
      } else {
        useCalendarStore.getState().addEvent(event)
      }
      return false
    } finally {
      setIsWriting(false)
    }
  }, [sendEvent, deleteEvents, relinkIfNeeded])

  const vaultUpdate = useCallback((event: CalendarEvent): void => {
    const existing = useCalendarStore.getState().events.find(e => e.id === event.id)
    const oldOriginId = existing?.originId ?? null
    const oldTargets = existing?.target_clinic_ids ?? (existing?.clinic_id ? [existing.clinic_id] : [])

    if (oldOriginId) deleteEvents([oldOriginId], existing?.clinic_id ?? event.clinic_id)

    resolveTargetClinics(event.clinic_id, event.assigned_to ?? []).then(newTargets => {
      const stamped: CalendarEvent = { ...event, target_clinic_ids: newTargets }
      const fanUnion = Array.from(new Set([...oldTargets, ...newTargets]))
      useCalendarStore.getState().updateEvent(event.id, { target_clinic_ids: newTargets })
      sendEvent('c', stamped, fanUnion).then(originId => {
        if (originId) useCalendarStore.getState().updateEvent(event.id, { originId })
        relinkIfNeeded(oldOriginId, originId)
      })
    })
  }, [sendEvent, deleteEvents, relinkIfNeeded])

  const deleteEvent = useCallback(async (id: string): Promise<void> => {
    if (getTombstones().has(id)) {
      useCalendarStore.getState().removeEvent(id)
      useCalendarStore.getState().selectEvent(null)
      return
    }

    const store = useCalendarStore.getState()
    const event = store.events.find(e => e.id === id)
    const originId = event?.originId ?? null
    const eventClinicId = event?.clinic_id
    const targets = event?.target_clinic_ids ?? (eventClinicId ? [eventClinicId] : [])

    getTombstones().add(id)
    addCalendarTombstone(id).catch(() => {})

    clearPendingVaultSend(id).catch(() => {})

    setIsDeleting(true)
    try {
      await sendEvent('d', { id, ...(eventClinicId ? { clinic_id: eventClinicId } : {}), target_clinic_ids: targets })

      if (originId && userId) {
        deleteCompletionsByCalendarOriginId(originId, userId).catch(() => {})
      }
    } finally {
      setIsDeleting(false)
      useCalendarStore.getState().removeEvent(id)
      useCalendarStore.getState().selectEvent(null)
    }
  }, [sendEvent, userId])

  return { writeEvent, vaultUpdate, deleteEvent, isWriting, isDeleting }
}
