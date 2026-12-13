import type { AuditEvent } from './auditTypes'


export const PMCS_EVENT_TYPES = new Set(['fault.opened', 'fault.corrected', 'pmcs.clear'])

export interface PmcsFaultOpened {
  id: string
  description: string
}

export interface PmcsFaultCorrected {
  id: string
  description: string
  note?: string
}

export interface OpenFault {
  id: string
  description: string
  occurredAt: string
}

function asOpened(v: unknown): PmcsFaultOpened[] {
  if (!Array.isArray(v)) return []
  const out: PmcsFaultOpened[] = []
  for (const f of v) {
    if (f && typeof f === 'object'
      && typeof (f as PmcsFaultOpened).id === 'string'
      && typeof (f as PmcsFaultOpened).description === 'string') {
      out.push({ id: (f as PmcsFaultOpened).id, description: (f as PmcsFaultOpened).description })
    }
  }
  return out
}

function asCorrected(v: unknown): PmcsFaultCorrected[] {
  if (!Array.isArray(v)) return []
  const out: PmcsFaultCorrected[] = []
  for (const f of v) {
    if (f && typeof f === 'object' && typeof (f as PmcsFaultCorrected).id === 'string') {
      const c = f as PmcsFaultCorrected
      out.push({
        id: c.id,
        description: typeof c.description === 'string' ? c.description : 'Fault',
        note: typeof c.note === 'string' ? c.note : undefined,
      })
    }
  }
  return out
}

export function pmcsOpened(e: AuditEvent): PmcsFaultOpened[] {
  return asOpened(e.payload?.faultsOpened)
}

export function pmcsCorrected(e: AuditEvent): PmcsFaultCorrected[] {
  return asCorrected(e.payload?.faultsCorrected)
}

export function foldOpenFaults(events: AuditEvent[]): OpenFault[] {
  const corrected = new Set<string>()
  for (const e of events) {
    if (e.eventType === 'pmcs.clear') {
      for (const c of pmcsCorrected(e)) corrected.add(c.id)
    } else if (e.eventType === 'fault.corrected') {
      const id = e.payload?.corrects
      if (typeof id === 'string') corrected.add(id)
    }
  }

  const open: OpenFault[] = []
  for (const e of events) {
    if (e.eventType === 'pmcs.clear') {
      for (const o of pmcsOpened(e)) {
        if (!corrected.has(o.id)) open.push({ id: o.id, description: o.description, occurredAt: e.occurredAt })
      }
    } else if (e.eventType === 'fault.opened') {
      if (!corrected.has(e.id)) {
        const d = e.payload?.description
        open.push({ id: e.id, description: typeof d === 'string' && d ? d : 'Fault', occurredAt: e.occurredAt })
      }
    }
  }
  return open
}

export interface PmcsSummary {
  outcome: string
  title: string
  readings: string
  foundFault: boolean
  correctedFault: boolean
}

export function summarizePmcs(e: AuditEvent): PmcsSummary {
  const p = e.payload ?? {}
  const opened = pmcsOpened(e)
  const corrected = pmcsCorrected(e)

  const bits: string[] = []
  if (corrected.length === 1) bits.push(`Corrected: ${corrected[0].description}`)
  else if (corrected.length > 1) bits.push(`Corrected ${corrected.length} faults`)
  if (opened.length === 1) bits.push(`New fault: ${opened[0].description}`)
  else if (opened.length > 1) bits.push(`${opened.length} new faults`)
  const outcome = bits.length ? bits.join(' · ') : 'No new faults'

  const parts: string[] = []
  if (typeof p.mileage === 'number') parts.push(`${p.mileage.toLocaleString()} mi`)
  if (typeof p.fuelLevel === 'number') parts.push(`Fuel ${p.fuelLevel}%`)
  if (typeof p.operator === 'string' && p.operator) parts.push(p.operator)
  if (typeof p.mechanic === 'string' && p.mechanic) parts.push(`Mech ${p.mechanic}`)

  return {
    outcome,
    title: `PMCS — ${outcome}`,
    readings: parts.join(' · '),
    foundFault: opened.length > 0,
    correctedFault: corrected.length > 0,
  }
}
