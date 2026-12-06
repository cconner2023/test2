import { supabase } from './supabase'
import { createLogger } from '../Utilities/Logger'
import { getErrorMessage } from '../Utilities/errorUtils'
import { decryptAuditPayload } from './cryptoService'
import { saveLocalAuditLog, getLocalAuditLog, type LocalAuditLog } from './offlineDb'
import { AUDIT_SNAPSHOT_WINDOW_DAYS, getAuditTombstones } from './auditRouting'
import { fanAuditEvent } from './auditVault'
import { invalidate } from '../stores/useInvalidationStore'
import type { AuditDomain, AuditSubjectType } from './auditTypes'
import type { AuditEventPayload } from './signal/messageContent'

const logger = createLogger('AuditVaultMigration')

interface ServerAuditRow {
  seq: number | null
  id: string
  clinic_id: string
  actor_id: string | null
  domain: AuditDomain
  event_type: string
  subject_type: AuditSubjectType
  subject_id: string
  occurred_at: string
  payload_enc: string | null
  created_at?: string
}

export interface AuditMigrationReport {
  clinicId: string
  serverRows: number
  retained: number
  imported: number
  fanned: number
  skippedAlreadyLocal: number
  failed: number
}

const DOMAINS: AuditDomain[] = ['property', 'training', 'cert']

async function pullAll(clinicId: string): Promise<ServerAuditRow[]> {
  const out = new Map<string, ServerAuditRow>()
  for (const domain of DOMAINS) {
    let since = 0
    for (;;) {
      const args = {
        p_subject_id: null,
        p_domain: domain,
        p_clinic_id: clinicId,
        p_since: since,
        p_limit: 1000,
      }
      const { data, error } = await supabase.rpc('read_audit', args as never)
      if (error) {
        logger.warn(`read_audit(${domain}) failed:`, error.message)
        break
      }
      const rows = (data ?? []) as ServerAuditRow[]
      if (rows.length === 0) break
      let maxSeq = since
      for (const r of rows) {
        out.set(r.id, r)
        if (r.seq != null && r.seq > maxSeq) maxSeq = r.seq
      }
      if (rows.length < 1000 || maxSeq <= since) break
      since = maxSeq
    }
  }
  return Array.from(out.values())
}

function retainForWindow(rows: LocalAuditLog[], windowDays: number): LocalAuditLog[] {
  const cutoff = Date.now() - windowDays * 24 * 60 * 60 * 1000
  const correctedFaultIds = new Set<string>()
  const closedDispatchIds = new Set<string>()
  const newestPmcsBySubject = new Map<string, LocalAuditLog>()

  for (const r of rows) {
    const p = r.payload ?? {}
    if (r.event_type === 'fault.corrected' && typeof p.corrects === 'string') correctedFaultIds.add(p.corrects)
    if (r.event_type === 'pmcs.clear' && Array.isArray(p.faultsCorrected)) {
      for (const f of p.faultsCorrected) {
        const id = (f as { id?: unknown })?.id
        if (typeof id === 'string') correctedFaultIds.add(id)
      }
    }
    if (r.event_type === 'dispatch.closed' && typeof p.dispatches === 'string') closedDispatchIds.add(p.dispatches)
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
    if (r.event_type === 'fault.opened' && !correctedFaultIds.has(r.id)) live.add(r.id)
    if (r.event_type === 'dispatch.opened' && !closedDispatchIds.has(r.id)) live.add(r.id)
    if (r.event_type === 'pmcs.clear' && Array.isArray(p.faultsOpened)) {
      for (const f of p.faultsOpened) {
        const id = (f as { id?: unknown })?.id
        if (typeof id === 'string' && !correctedFaultIds.has(id)) { live.add(r.id); break }
      }
    }
  }

  return rows.filter(r => {
    if (new Date(r.occurred_at).getTime() >= cutoff) return true
    if (r.domain !== 'property') return true
    return live.has(r.id)
  })
}

export async function migrateClinicAuditToVault(
  clinicId: string,
  userId: string,
  opts: { windowDays?: number; dryRun?: boolean } = {},
): Promise<AuditMigrationReport> {
  const windowDays = opts.windowDays ?? AUDIT_SNAPSHOT_WINDOW_DAYS
  const report: AuditMigrationReport = {
    clinicId, serverRows: 0, retained: 0, imported: 0, fanned: 0, skippedAlreadyLocal: 0, failed: 0,
  }

  const serverRows = await pullAll(clinicId)
  report.serverRows = serverRows.length
  const tombstones = getAuditTombstones()

  const decoded: LocalAuditLog[] = []
  for (const r of serverRows) {
    if (tombstones.has(r.id)) continue
    let payload: Record<string, unknown> | null = null
    if (r.payload_enc) {
      payload = await decryptAuditPayload<Record<string, unknown>>(clinicId, r.payload_enc).catch(() => null)
      if (payload == null) { report.failed++; continue }
    }
    decoded.push({
      id: r.id,
      clinic_id: r.clinic_id,
      target_clinic_ids: [r.clinic_id],
      originId: r.id,
      actor_id: r.actor_id,
      domain: r.domain,
      event_type: r.event_type,
      subject_type: r.subject_type,
      subject_id: r.subject_id,
      occurred_at: r.occurred_at,
      created_at: r.created_at ?? r.occurred_at,
      payload,
      _sync_status: 'synced',
      _sync_retry_count: 0,
      _last_sync_error: null,
      _last_sync_error_message: null,
    })
  }

  const retained = retainForWindow(decoded, windowDays)
  report.retained = retained.length
  if (opts.dryRun) return report

  for (const row of retained) {
    try {
      const existing = await getLocalAuditLog(row.id).catch(() => undefined)
      if (!existing || existing.payload_enc != null || existing.payload == null) {
        await saveLocalAuditLog(row)
        report.imported++
      } else {
        report.skippedAlreadyLocal++
      }
      const payload: AuditEventPayload = {
        id: row.id,
        clinic_id: row.clinic_id,
        target_clinic_ids: [row.clinic_id],
        originId: row.id,
        actor_id: row.actor_id,
        domain: row.domain,
        event_type: row.event_type as AuditEventPayload['event_type'],
        subject_type: row.subject_type,
        subject_id: row.subject_id,
        occurred_at: row.occurred_at,
        created_at: row.created_at,
        payload: row.payload ?? null,
      }
      const r = await fanAuditEvent(userId, 'c', payload, [row.clinic_id])
      if (r && r.outcome.landed.length > 0) report.fanned++
      else report.failed++
    } catch (err) {
      report.failed++
      logger.warn(`migrate ${row.id} failed:`, getErrorMessage(err, String(err)))
    }
  }

  invalidate('properties')
  invalidate('training')
  logger.info('audit → vault migration', report)
  return report
}
