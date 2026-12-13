import { useMemo } from 'react'
import type { AuditEvent } from '../lib/auditTypes'
import { foldOpenFaults, PMCS_EVENT_TYPES } from '../lib/pmcsFold'
import type { OpenFault } from '../lib/pmcsFold'
import { usePropertyAuditEvents } from './usePropertyAuditEvents'

const NO_FAULTS: Map<string, OpenFault[]> = new Map()

export function useVehicleFaults(clinicId: string | null): Map<string, OpenFault[]> {
  const events = usePropertyAuditEvents(clinicId)

  return useMemo(() => {
    if (!clinicId || events.length === 0) return NO_FAULTS
    const bySubject = new Map<string, AuditEvent[]>()
    for (const e of events) {
      if (e.subjectType !== 'location' || !PMCS_EVENT_TYPES.has(e.eventType)) continue
      const arr = bySubject.get(e.subjectId)
      if (arr) arr.push(e)
      else bySubject.set(e.subjectId, [e])
    }
    const out = new Map<string, OpenFault[]>()
    for (const [subjectId, list] of bySubject) {
      const open = foldOpenFaults(list)
      if (open.length > 0) out.set(subjectId, open)
    }
    return out.size > 0 ? out : NO_FAULTS
  }, [clinicId, events])
}
