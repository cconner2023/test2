import { useMemo } from 'react'
import { useCalendarStore } from '../stores/useCalendarStore'
import { explicitlyLinkedFeatureIds, resolveOverlayLink } from '../lib/eventLinks'
import type { CalendarEvent } from '../Types/CalendarTypes'

export interface PartiallyLinkedEvent {
  event: CalendarEvent
  featureIds: string[]
}

export interface OverlayLinkedEvents {
  full: CalendarEvent[]
  partial: PartiallyLinkedEvent[]
}

const EMPTY: OverlayLinkedEvents = { full: [], partial: [] }

export function useOverlayLinkedEvents(overlayId: string | null | undefined): OverlayLinkedEvents {
  const events = useCalendarStore(s => s.events)
  return useMemo(() => {
    if (!overlayId) return EMPTY
    const full: CalendarEvent[] = []
    const partial: PartiallyLinkedEvent[] = []
    for (const event of events) {
      const state = resolveOverlayLink(event, overlayId)
      if (state === 'full') full.push(event)
      else if (state === 'partial') partial.push({ event, featureIds: explicitlyLinkedFeatureIds(event, overlayId) })
    }
    const byStart = (a: CalendarEvent, b: CalendarEvent) => a.start_time.localeCompare(b.start_time)
    full.sort(byStart)
    partial.sort((a, b) => byStart(a.event, b.event))
    return { full, partial }
  }, [events, overlayId])
}
