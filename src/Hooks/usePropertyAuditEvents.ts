import { useEffect, useState } from 'react'
import { loadAuditByClinicDomain } from '../lib/auditService'
import type { AuditEvent } from '../lib/auditTypes'
import { useInvalidation } from '../stores/useInvalidationStore'

const NO_EVENTS: AuditEvent[] = []

const cache = new Map<string, Promise<AuditEvent[]>>()

function readPropertyAudit(clinicId: string, gen: number): Promise<AuditEvent[]> {
  const key = `${clinicId}|${gen}`
  const hit = cache.get(key)
  if (hit) return hit
  const suffix = `|${gen}`
  for (const stale of cache.keys()) {
    if (!stale.endsWith(suffix)) cache.delete(stale)
  }
  const pending = loadAuditByClinicDomain(clinicId, 'property').catch(() => {
    if (cache.get(key) === pending) cache.delete(key)
    return NO_EVENTS
  })
  cache.set(key, pending)
  return pending
}

export function usePropertyAuditEvents(clinicId: string | null): AuditEvent[] {
  const [events, setEvents] = useState<AuditEvent[]>(NO_EVENTS)
  const propGen = useInvalidation('properties')

  useEffect(() => {
    setEvents(NO_EVENTS)
  }, [clinicId])

  useEffect(() => {
    if (!clinicId) return
    let cancelled = false
    readPropertyAudit(clinicId, propGen).then((list) => {
      if (!cancelled) setEvents(list)
    })
    return () => { cancelled = true }
  }, [clinicId, propGen])

  return events
}
