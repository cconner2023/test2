import { createLogger } from '../Utilities/Logger'
import { getErrorMessage } from '../Utilities/errorUtils'
import { decryptAuditPayload } from './cryptoService'
import {
  saveLocalAuditLog,
  getLocalAuditLog,
  getLocalAuditLogsBySubject,
  getLocalAuditLogsByDomain,
  deleteLocalAuditLog,
  type LocalAuditLog,
} from './offlineDb'
import {
  queuePendingAuditSend,
  loadPendingAuditSends,
  clearPendingAuditSend,
  patchPendingAuditSend,
  addAuditTombstone,
} from './propertyEventStore'
import { fanAuditEvent, deleteAuditVaultMessages } from './auditVault'
import { getAuditTombstones } from './auditRouting'
import { invalidate } from '../stores/useInvalidationStore'
import type { AuditDomain, AuditEvent, EmitAuditInput } from './auditTypes'
import type { AuditEventPayload } from './signal/messageContent'

const logger = createLogger('AuditService')

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function isUuid(v: string | null | undefined): v is string {
  return !!v && UUID_RE.test(v)
}

const SYNC_META = {
  _sync_status: 'synced' as const,
  _sync_retry_count: 0,
  _last_sync_error: null,
  _last_sync_error_message: null,
}

function toPayload(row: LocalAuditLog): AuditEventPayload {
  return {
    id: row.id,
    clinic_id: row.clinic_id,
    target_clinic_ids: row.target_clinic_ids,
    originId: row.originId,
    actor_id: row.actor_id,
    domain: row.domain,
    event_type: row.event_type as AuditEventPayload['event_type'],
    subject_type: row.subject_type,
    subject_id: row.subject_id,
    occurred_at: row.occurred_at,
    created_at: row.created_at,
    payload: row.payload ?? null,
  }
}

function invalidateFor(domain: AuditDomain): void {
  invalidate(domain === 'property' ? 'properties' : 'training')
}

async function fanOrQueue(
  action: 'c' | 'u' | 'd',
  row: LocalAuditLog,
  userId: string,
  targets: string[],
): Promise<string | undefined> {
  const payload: AuditEventPayload = { ...toPayload(row), target_clinic_ids: targets }
  const r = await fanAuditEvent(userId, action, payload)
  if (r && r.outcome.failed.length === 0) return r.originId
  await queuePendingAuditSend({
    key: `audit:${row.id}`,
    action,
    payload: { ...payload, originId: r?.originId ?? payload.originId },
    authoringClinicId: row.clinic_id,
    ...(r && r.outcome.failed.length > 0 ? { remainingTargets: r.outcome.failed } : {}),
  })
  return r?.originId
}

export async function emitAudit(
  input: EmitAuditInput,
  userId: string,
): Promise<LocalAuditLog | null> {
  try {
    const id = crypto.randomUUID()
    const nowIso = new Date().toISOString()
    const targets = input.targetClinicIds?.length
      ? Array.from(new Set([input.clinicId, ...input.targetClinicIds]))
      : [input.clinicId]

    const row: LocalAuditLog = {
      id,
      clinic_id: input.clinicId,
      target_clinic_ids: targets,
      originId: id,
      actor_id: input.actorId,
      domain: input.domain,
      event_type: input.eventType,
      subject_type: input.subjectType,
      subject_id: input.subjectId,
      occurred_at: input.occurredAt ?? nowIso,
      created_at: nowIso,
      payload: input.payload ?? null,
      ...SYNC_META,
    }

    await saveLocalAuditLog(row)
    invalidateFor(input.domain)
    await fanOrQueue('c', row, userId, targets)
    return row
  } catch (err) {
    logger.error('emitAudit failed:', getErrorMessage(err, String(err)))
    return null
  }
}

export async function drainAuditSends(userId: string): Promise<number> {
  let sent = 0
  try {
    for (const item of await loadPendingAuditSends()) {
      try {
        const remaining = item.remainingTargets?.length ? item.remainingTargets : undefined
        const targets = remaining ?? item.payload.target_clinic_ids
          ?? (item.authoringClinicId ? [item.authoringClinicId] : [])
        if (targets.length === 0) { await clearPendingAuditSend(item.key, item.queuedAt); continue }
        const payload = { ...item.payload, target_clinic_ids: item.payload.target_clinic_ids ?? targets }
        const r = await fanAuditEvent(userId, item.action, payload, targets)
        if (!r || r.outcome.landed.length === 0) continue
        sent++
        if (r.outcome.failed.length === 0) await clearPendingAuditSend(item.key, item.queuedAt)
        else await patchPendingAuditSend(item, {
          remainingTargets: r.outcome.failed,
          payload: { ...payload, originId: r.originId },
        })
      } catch (e) {
        logger.warn('audit drain item failed:', e instanceof Error ? e.message : e)
      }
    }
  } catch (err) {
    logger.error('drainAuditSends failed:', getErrorMessage(err, String(err)))
  }
  return sent
}

export async function hasPendingAuditSends(): Promise<boolean> {
  return (await loadPendingAuditSends().catch(() => [])).length > 0
}

export async function updateAuditEvent(
  eventId: string,
  newPayload: Record<string, unknown>,
  userId: string,
): Promise<LocalAuditLog | null> {
  try {
    const existing = await getLocalAuditLog(eventId)
    if (!existing) {
      logger.warn(`updateAuditEvent: event ${eventId} not found locally`)
      return null
    }
    const row: LocalAuditLog = {
      ...existing,
      payload: newPayload,
      payload_enc: null,
      payload_plain: null,
      originId: crypto.randomUUID(),
      created_at: new Date().toISOString(),
      ...SYNC_META,
    }
    await saveLocalAuditLog(row)
    invalidateFor(row.domain)
    const targets = row.target_clinic_ids?.length ? row.target_clinic_ids : [row.clinic_id]
    if (existing.originId) await deleteAuditVaultMessages([existing.originId], row.clinic_id)
    await fanOrQueue('u', row, userId, targets)
    return row
  } catch (err) {
    logger.error('updateAuditEvent failed:', getErrorMessage(err, String(err)))
    return null
  }
}

async function tombstoneAndFanDelete(row: LocalAuditLog, userId: string): Promise<void> {
  getAuditTombstones().add(row.id)
  await addAuditTombstone(row.id).catch(() => {})
  await deleteLocalAuditLog(row.id)
  const targets = row.target_clinic_ids?.length ? row.target_clinic_ids : [row.clinic_id]
  if (row.originId) await deleteAuditVaultMessages([row.originId], row.clinic_id)
  await fanOrQueue('d', { ...row, originId: crypto.randomUUID(), payload: null }, userId, targets)
}

export async function deleteAuditEvent(eventId: string, userId: string): Promise<boolean> {
  try {
    const row = await getLocalAuditLog(eventId)
    if (!row) {
      getAuditTombstones().add(eventId)
      await addAuditTombstone(eventId).catch(() => {})
      return true
    }
    await tombstoneAndFanDelete(row, userId)
    invalidateFor(row.domain)
    return true
  } catch (err) {
    logger.error('deleteAuditEvent failed:', getErrorMessage(err, String(err)))
    return false
  }
}

export async function deleteAuditEventsBySubject(
  subjectId: string,
  userId: string,
  opts: { clinicId?: string } = {},
): Promise<number> {
  try {
    if (!isUuid(subjectId)) return 0
    if (!isUuid(opts.clinicId)) {
      logger.warn(`deleteAuditEventsBySubject: refused an unscoped delete for ${subjectId}`)
      return 0
    }
    const rows = (await getLocalAuditLogsBySubject(subjectId))
      .filter((r) => matchesClinic(r, opts.clinicId))
    for (const row of rows) await tombstoneAndFanDelete(row, userId)
    if (rows.length > 0) invalidateFor(rows[0].domain)
    return rows.length
  } catch (err) {
    logger.error('deleteAuditEventsBySubject failed:', getErrorMessage(err, String(err)))
    return 0
  }
}

export async function deleteTransferAuditForCustody(
  itemId: string,
  recordedAt: string,
  userId: string,
): Promise<number> {
  try {
    if (!isUuid(itemId)) return 0
    const rows = (await getLocalAuditLogsBySubject(itemId))
      .filter(r => r.event_type === 'item.transferred' && r.occurred_at === recordedAt)
    for (const row of rows) await tombstoneAndFanDelete(row, userId)
    if (rows.length > 0) invalidateFor(rows[0].domain)
    return rows.length
  } catch (err) {
    logger.error('deleteTransferAuditForCustody failed:', getErrorMessage(err, String(err)))
    return 0
  }
}

export async function toAuditEvent(row: LocalAuditLog): Promise<AuditEvent> {
  const payload = row.payload
    ?? row.payload_plain
    ?? (row.payload_enc
      ? await decryptAuditPayload<Record<string, unknown>>(row.clinic_id, row.payload_enc)
      : null)
  return {
    id: row.id,
    clinicId: row.clinic_id,
    actorId: row.actor_id,
    domain: row.domain,
    eventType: row.event_type as AuditEvent['eventType'],
    subjectType: row.subject_type,
    subjectId: row.subject_id,
    occurredAt: row.occurred_at,
    createdAt: row.created_at,
    payload,
  }
}

function matchesClinic(row: LocalAuditLog, clinicId?: string): boolean {
  if (!isUuid(clinicId)) return true
  return row.clinic_id === clinicId || !!row.target_clinic_ids?.includes(clinicId)
}

export async function getAuditBySubjectLocal(
  subjectId: string,
  clinicId?: string,
): Promise<AuditEvent[]> {
  if (!isUuid(subjectId)) return []
  const rows = await getLocalAuditLogsBySubject(subjectId)
  return Promise.all(rows.filter((r) => matchesClinic(r, clinicId)).map(toAuditEvent))
}

export async function getAuditByClinicDomainLocal(
  clinicId: string,
  domain: AuditDomain,
): Promise<AuditEvent[]> {
  if (!isUuid(clinicId)) return []
  const rows = await getLocalAuditLogsByDomain(domain)
  return Promise.all(rows.filter((r) => matchesClinic(r, clinicId)).map(toAuditEvent))
}

export async function loadAuditByClinicDomain(
  clinicId: string,
  domain: AuditDomain,
): Promise<AuditEvent[]> {
  return getAuditByClinicDomainLocal(clinicId, domain).catch(() => [] as AuditEvent[])
}

export async function loadAuditBySubject(
  subjectId: string,
  clinicId?: string,
): Promise<AuditEvent[]> {
  return getAuditBySubjectLocal(subjectId, clinicId).catch(() => [] as AuditEvent[])
}
