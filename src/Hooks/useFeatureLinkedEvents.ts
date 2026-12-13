import { useMemo } from 'react'
import { useCalendarStore } from '../stores/useCalendarStore'
import { isFeatureLinked } from '../lib/eventLinks'
import type { CalendarEvent } from '../Types/CalendarTypes'

export function useFeatureLinkedEvents(
  overlayId: string | null | undefined,
  featureId: string | null | undefined,
): CalendarEvent[] {
  const events = useCalendarStore(s => s.events)
  return useMemo(() => {
    if (!overlayId || !featureId) return []
    return events
      .filter(e => isFeatureLinked(e, overlayId, featureId))
      .sort((a, b) => a.start_time.localeCompare(b.start_time))
  }, [events, overlayId, featureId])
}
