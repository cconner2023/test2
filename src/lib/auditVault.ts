import { supabase } from './supabase'
import { useMessagingStore } from '../stores/useMessagingStore'
import { createLogger } from '../Utilities/Logger'
import { serializeContent } from './signal/messageContent'
import type { AuditEventContent, AuditEventPayload } from './signal/messageContent'
import { fanOutToClinics, type FanOutOutcome } from './clinicFanOut'

const logger = createLogger('AuditVault')

export async function fanAuditEvent(
  userId: string | null,
  action: 'c' | 'u' | 'd',
  data: AuditEventPayload,
  fanToClinics?: string[],
): Promise<{ originId: string; outcome: FanOutOutcome } | null> {
  const targetClinics = (fanToClinics && fanToClinics.length > 0)
    ? Array.from(new Set(fanToClinics))
    : (data.target_clinic_ids && data.target_clinic_ids.length > 0)
      ? Array.from(new Set(data.target_clinic_ids))
      : (data.clinic_id ? [data.clinic_id] : [])
  if (targetClinics.length === 0 || !userId) return null

  const clinicDeviceId = useMessagingStore.getState().clinicDeviceId
  if (!clinicDeviceId) return null

  const actionMap = { c: 'create', u: 'update', d: 'delete' } as const
  const content: AuditEventContent = { type: 'audit_event', action: actionMap[action], data }
  const serialized = serializeContent(content)
  const originId = data.originId ?? crypto.randomUUID()

  const outcome = await fanOutToClinics(userId, clinicDeviceId, targetClinics, serialized, originId, 'audit event')
  return { originId, outcome }
}

export async function sendAuditEvent(
  userId: string | null,
  action: 'c' | 'u' | 'd',
  data: AuditEventPayload,
  fanToClinics?: string[],
): Promise<string | null> {
  const r = await fanAuditEvent(userId, action, data, fanToClinics)
  return r && r.outcome.landed.length > 0 ? r.originId : null
}

export async function deleteAuditVaultMessages(originIds: string[], clinicId: string): Promise<void> {
  if (originIds.length === 0 || !clinicId) return
  try {
    await supabase.rpc('hard_delete_clinic_vault_messages', { p_clinic_id: clinicId, p_origin_ids: originIds })
  } catch (e) {
    logger.warn('Failed to delete audit vault messages:', e instanceof Error ? e.message : e)
  }
}
