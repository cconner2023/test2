import type { MessageContent, AuditEventContent } from './signal/messageContent'
import {
  getAllLocalAuditLogs,
  getLocalAuditLog,
  saveLocalAuditLog,
  deleteLocalAuditLog,
  type LocalAuditLog,
} from './offlineDb'
import { addAuditTombstone, loadAuditTombstones } from './propertyEventStore'
import { invalidate } from '../stores/useInvalidationStore'
import { createLogger } from '../Utilities/Logger'

const logger = createLogger('AuditRouting')

export const AUDIT_SNAPSHOT_WINDOW_DAYS = 180

const SYNC_META = {
  _sync_status: 'synced' as const,
  _sync_retry_count: 0,
  _last_sync_error: null,
  _last_sync_error_message: null,
}

export function isAuditEvent(content: MessageContent | undefined | null): content is AuditEventContent {
  return content?.type === 'audit_event'
}

let _auditTombstones: Set<string> = new Set()

export function getAuditTombstones(): Set<string> { return _auditTombstones }

export async function initAuditTombstones(): Promise<void> {
  _auditTombstones = await loadAuditTombstones()
}

const _routeQueue: Map<string, Promise<void>> = new Map()

function enqueueRoute(key: string, task: () => Promise<void>): Promise<void> {
  const prior = _routeQueue.get(key) ?? Promise.resolve()
  const next = prior.then(task, task).catch(() => {})
  _routeQueue.set(key, next)
  next.then(() => {
    if (_routeQueue.get(key) === next) _routeQueue.delete(key)
  })
  return next
}

export function routeAuditEvent(content: AuditEventContent): Promise<void> {
  const { data } = content
  if (!data?.id) return Promise.resolve()
  return enqueueRoute(`audit:${data.id}`, () => applyAuditEvent(content))
}

function toLocalRow(data: AuditEventContent['data'], existing?: LocalAuditLog): LocalAuditLog {
  return {
    ...(existing ?? {}),
    id: data.id,
    clinic_id: data.clinic_id,
    target_clinic_ids: data.target_clinic_ids,
    originId: data.originId,
    actor_id: data.actor_id,
    domain: data.domain,
    event_type: data.event_type,
    subject_type: data.subject_type,
    subject_id: data.subject_id,
    occurred_at: data.occurred_at,
    created_at: data.created_at,
    payload: data.payload ?? null,
    payload_enc: null,
    payload_plain: null,
    ...SYNC_META,
  }
}

async function applyAuditEvent(content: AuditEventContent): Promise<void> {
  const { action, data } = content
  if (action === 'delete') {
    _auditTombstones.add(data.id)
    addAuditTombstone(data.id).catch(() => {})
    try { await deleteLocalAuditLog(data.id) } catch (e) { logger.warn('audit delete failed:', e) }
    invalidate('properties')
    invalidate('training')
    return
  }
  if (_auditTombstones.has(data.id)) return
  try {
    const existing = await getLocalAuditLog(data.id)
    if (existing && new Date(existing.created_at).getTime() > new Date(data.created_at).getTime()) return
    await saveLocalAuditLog(toLocalRow(data, existing))
    invalidate(data.domain === 'property' ? 'properties' : 'training')
  } catch (e) {
    logger.warn('Failed to route audit event:', e)
  }
}

export async function applyAuditTombstones(ids: string[]): Promise<void> {
  if (ids.length === 0) return
  for (const id of ids) {
    _auditTombstones.add(id)
    await deleteLocalAuditLog(id).catch(() => {})
  }
  await Promise.all(ids.map(id => addAuditTombstone(id).catch(() => {})))
  invalidate('properties')
  invalidate('training')
}

function inClinic(clinicId: string, row: LocalAuditLog): boolean {
  return row.clinic_id === clinicId || (row.target_clinic_ids?.includes(clinicId) ?? false)
}

function foldLiveIds(rows: LocalAuditLog[]): Set<string> {
  const correctedFaultIds = new Set<string>()
  const closedDispatchIds = new Set<string>()
  const newestPmcsBySubject = new Map<string, LocalAuditLog>()

  for (const r of rows) {
    const p = r.payload ?? {}
    if (r.event_type === 'fault.corrected' && typeof p.corrects === 'string') {
      correctedFaultIds.add(p.corrects)
    }
    if (r.event_type === 'pmcs.clear' && Array.isArray(p.faultsCorrected)) {
      for (const f of p.faultsCorrected) {
        const id = (f as { id?: unknown })?.id
        if (typeof id === 'string') correctedFaultIds.add(id)
      }
    }
    if (r.event_type === 'dispatch.closed' && typeof p.dispatches === 'string') {
      closedDispatchIds.add(p.dispatches)
    }
    if (r.event_type === 'pmcs.clear') {
      const prev = newestPmcsBySubject.get(r.subject_id)
      if (!prev || new Date(prev.occurred_at).getTime() < new Date(r.occurred_at).getTime()) {
        newestPmcsBySubject.set(r.subject_id, r)
      }
    }
  }

  const live = new Set<string>()
  for (const r of newestPmcsBySubject.values()) live.add(r.id)

  for (const r of rows) {
    const p = r.payload ?? {}
    if (r.event_type === 'item.created') live.add(r.id)
    if (r.event_type === 'fault.opened' && !correctedFaultIds.has(r.id)) live.add(r.id)
    if (r.event_type === 'dispatch.opened' && !closedDispatchIds.has(r.id)) live.add(r.id)
    if (r.event_type === 'pmcs.clear' && Array.isArray(p.faultsOpened)) {
      for (const f of p.faultsOpened) {
        const id = (f as { id?: unknown })?.id
        if (typeof id === 'string' && !correctedFaultIds.has(id)) { live.add(r.id); break }
      }
    }
  }
  return live
}

export function retainAuditRows(rows: LocalAuditLog[], windowDays = AUDIT_SNAPSHOT_WINDOW_DAYS): LocalAuditLog[] {
  const cutoff = Date.now() - windowDays * 24 * 60 * 60 * 1000
  const live = foldLiveIds(rows)
  return rows.filter(r =>
    r.domain !== 'property' || new Date(r.occurred_at).getTime() >= cutoff || live.has(r.id),
  )
}

export async function snapshotAuditEvents(
  clinicId: string,
  vaultLiveIds?: Set<string>,
  windowDays = AUDIT_SNAPSHOT_WINDOW_DAYS,
): Promise<LocalAuditLog[]> {
  const all = (await getAllLocalAuditLogs()).filter(r => !_auditTombstones.has(r.id) && inClinic(clinicId, r))
  const kept = retainAuditRows(all, windowDays)
  if (vaultLiveIds) {
    const restored = kept.filter(r => !vaultLiveIds.has(r.id)).length
    if (restored > 0) logger.info(`Audit snapshot restores ${restored} row(s) absent from the vault`)
  }
  return kept
}

export async function loadSnapshotAuditEvents(rows: LocalAuditLog[]): Promise<void> {
  let wroteProperty = false
  let wroteOther = false
  for (const r of rows) {
    if (_auditTombstones.has(r.id)) continue
    const existing = await getLocalAuditLog(r.id).catch(() => undefined)
    if (existing && new Date(existing.created_at).getTime() > new Date(r.created_at).getTime()) continue
    await saveLocalAuditLog({ ...r, ...SYNC_META })
    if (r.domain === 'property') wroteProperty = true
    else wroteOther = true
  }
  if (wroteProperty) invalidate('properties')
  if (wroteOther) invalidate('training')
}
