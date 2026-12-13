import { useMemo } from 'react'
import type { AuditEvent } from '../lib/auditTypes'
import { usePropertyAuditEvents } from './usePropertyAuditEvents'

const ACTIVITY_EVENT_TYPES = new Set<string>([
  'pmcs.clear',
  'dispatch.opened',
  'dispatch.closed',
  'item.expended',
])

const NO_ACTIVITY: AuditEvent[] = []

export const ACTIVITY_WINDOW_DAYS = 7

export function useRecentPropertyActivity(clinicId: string | null): AuditEvent[] {
  const events = usePropertyAuditEvents(clinicId)

  return useMemo(() => {
    if (!clinicId || events.length === 0) return NO_ACTIVITY
    const cutoff = Date.now() - ACTIVITY_WINDOW_DAYS * 86_400_000
    const recent = events
      .filter((e) => ACTIVITY_EVENT_TYPES.has(e.eventType))
      .filter((e) => new Date(e.occurredAt).getTime() >= cutoff)
      .sort((a, b) => {
        const d = new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime()
        if (d !== 0) return d
        const c = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        return c !== 0 ? c : b.id.localeCompare(a.id)
      })
    return recent.length > 0 ? recent : NO_ACTIVITY
  }, [clinicId, events])
}
