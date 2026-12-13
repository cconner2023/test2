import type { AuditEvent } from './auditTypes'
import { parseLocalDate, toDateKey } from '../Utilities/dates'

export const DISPATCH_EVENT_TYPES = new Set<string>(['dispatch.opened', 'dispatch.closed'])

export const DISPATCH_EXPIRING_DAYS = 2

export type DispatchStatus = 'active' | 'expiring' | 'expired'

export interface OpenDispatch {
  dispatchId: string
  expDate: string
  status: DispatchStatus
  subjectId: string
  openedAt: string
  odoOut?: number
}

export function dispatchStatusOf(expDate: string, now: number): DispatchStatus {
  const exp = parseLocalDate(expDate)
  if (!Number.isFinite(exp.getTime())) return 'active'
  const expKey = toDateKey(exp)
  const today = new Date(now)
  if (expKey <= toDateKey(today)) return 'expired'
  const limit = new Date(today.getFullYear(), today.getMonth(), today.getDate() + DISPATCH_EXPIRING_DAYS)
  if (expKey <= toDateKey(limit)) return 'expiring'
  return 'active'
}

export function foldOpenDispatches(events: AuditEvent[], now: number): Map<string, OpenDispatch> {
  const closedIds = new Set<string>()
  for (const e of events) {
    if (e.eventType === 'dispatch.closed' && typeof e.payload?.dispatches === 'string') {
      closedIds.add(e.payload.dispatches)
    }
  }

  const open = new Map<string, OpenDispatch>()
  for (const e of events) {
    if (e.eventType !== 'dispatch.opened' || e.subjectType !== 'location' || closedIds.has(e.id)) continue
    const expDate = typeof e.payload?.exp_date === 'string' ? e.payload.exp_date : null
    if (!expDate) continue
    const prev = open.get(e.subjectId)
    if (prev && new Date(prev.openedAt).getTime() >= new Date(e.occurredAt).getTime()) continue
    open.set(e.subjectId, {
      dispatchId: e.id,
      expDate,
      status: dispatchStatusOf(expDate, now),
      subjectId: e.subjectId,
      openedAt: e.occurredAt,
      odoOut: typeof e.payload?.odo_out === 'number' ? e.payload.odo_out : undefined,
    })
  }
  return open
}
