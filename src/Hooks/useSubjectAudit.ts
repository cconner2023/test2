import { useEffect, useState } from 'react'
import { loadAuditBySubject } from '../lib/auditService'
import type { AuditEvent } from '../lib/auditTypes'
import { useAuthStore } from '../stores/useAuthStore'
import { useInvalidation } from '../stores/useInvalidationStore'
import { createLogger } from '../Utilities/Logger'

const logger = createLogger('useSubjectAudit')

export function useSubjectAudit(
  subjectId: string,
  clinicId: string,
  opts: { enabled?: boolean; filter?: ReadonlySet<string> } = {},
): { events: AuditEvent[]; loading: boolean } {
  const { enabled = true, filter } = opts
  const [events, setEvents] = useState<AuditEvent[]>([])
  const [loading, setLoading] = useState(true)
  const propGen = useInvalidation('properties')
  const supervisingClinicId = useAuthStore((s) => s.supervisingClinicId)
  const scopeClinicId = clinicId || supervisingClinicId || ''

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    setLoading(true)
    ;(async () => {
      const loaded = await loadAuditBySubject(subjectId, scopeClinicId).catch((err) => {
        logger.warn('subject audit read failed:', err); return [] as AuditEvent[]
      })
      if (cancelled) return
      const rows = (filter ? loaded.filter((e) => filter.has(e.eventType)) : loaded)
        .sort((a, b) => {
          const d = new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime()
          if (d !== 0) return d
          const c = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          return c !== 0 ? c : b.id.localeCompare(a.id)
        })
      setEvents(rows)
      setLoading(false)
    })()
    return () => { cancelled = true }
  }, [enabled, subjectId, scopeClinicId, propGen, filter])

  return { events, loading }
}
