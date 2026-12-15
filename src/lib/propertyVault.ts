
import { supabase } from './supabase'
import { useMessagingStore } from '../stores/useMessagingStore'
import { createLogger } from '../Utilities/Logger'
import {
  fetchPeerDevices,
  sendMessageFanOut,
} from './signal/signalService'
import { pruneClinicSessions } from './signal/clinicSession'
import { serializeContent } from './signal/messageContent'
import type { PropertyEventContent, PropertyEventPayload, PropertyEntity } from './signal/messageContent'
import { encryptForAllClinicDevices, fanOutToClinics, withClinicSendLock, VAULT_DEVICE_ID, type FanOutOutcome } from './clinicFanOut'

const logger = createLogger('PropertyVault')

export async function resolvePropertyTargetClinics(
  authoringClinicId: string | null | undefined,
  holderIds: string[],
): Promise<string[]> {
  const set = new Set<string>()
  if (authoringClinicId) set.add(authoringClinicId)
  const ids = holderIds.filter(Boolean)
  if (ids.length > 0) {
    try {
      const { data, error } = await supabase.rpc('get_user_clinic_sets', { p_user_ids: ids })
      if (error) {
        logger.warn('get_user_clinic_sets failed, falling back to authoring clinic only:', error.message)
      } else if (Array.isArray(data)) {
        for (const row of data as Array<{ clinic_id: string | null }>) {
          if (row.clinic_id) set.add(row.clinic_id)
        }
      }
    } catch (e) {
      logger.warn('resolvePropertyTargetClinics threw, falling back to authoring clinic only:', e instanceof Error ? e.message : e)
    }
  }
  return Array.from(set)
}

export async function fanPropertyEvent(
  userId: string | null,
  action: 'c' | 'u' | 'd',
  entity: PropertyEntity,
  data: PropertyEventPayload,
  fanToClinics?: string[],
): Promise<{ originId: string; outcome: FanOutOutcome } | null> {
  const targetClinics = (fanToClinics && fanToClinics.length > 0)
    ? Array.from(new Set(fanToClinics))
    : (data.target_clinic_ids && data.target_clinic_ids.length > 0)
      ? Array.from(new Set(data.target_clinic_ids))
      : (data.clinic_id ? [data.clinic_id] : [])
  if (targetClinics.length === 0 || !userId) return null

  const localDeviceId = useMessagingStore.getState().localDeviceId
  const clinicDeviceId = useMessagingStore.getState().clinicDeviceId
  if (!localDeviceId || !clinicDeviceId) return null

  const actionMap = { c: 'create', u: 'update', d: 'delete' } as const
  const content: PropertyEventContent = { type: 'property_event', action: actionMap[action], entity, data }
  const serialized = serializeContent(content)
  const originId = data.originId ?? crypto.randomUUID()

  const outcome = await fanOutToClinics(userId, clinicDeviceId, targetClinics, serialized, originId, 'property event')
  return { originId, outcome }
}

export async function sendPropertyEvent(
  userId: string | null,
  action: 'c' | 'u' | 'd',
  entity: PropertyEntity,
  data: PropertyEventPayload,
  fanToClinics?: string[],
): Promise<string | null> {
  const r = await fanPropertyEvent(userId, action, entity, data, fanToClinics)
  return r && r.outcome.landed.length > 0 ? r.originId : null
}

export interface PropertyBatchEvent {
  action: 'c' | 'u' | 'd'
  entity: PropertyEntity
  payload: PropertyEventPayload
}

export async function sendPropertyEventsBatch(
  userId: string | null,
  events: PropertyBatchEvent[],
  failedByOrigin?: Map<string, string[]>,
): Promise<Set<string>> {
  const sentOriginIds = new Set<string>()
  if (!userId || events.length === 0) return sentOriginIds

  const localDeviceId = useMessagingStore.getState().localDeviceId
  const clinicDeviceId = useMessagingStore.getState().clinicDeviceId
  if (!localDeviceId || !clinicDeviceId) return sentOriginIds

  const actionMap = { c: 'create', u: 'update', d: 'delete' } as const

  interface Prepared { originId: string; serialized: string; clinics: string[] }
  const prepared: Prepared[] = events.map(ev => {
    const content: PropertyEventContent = {
      type: 'property_event', action: actionMap[ev.action], entity: ev.entity, data: ev.payload,
    }
    const clinics = (ev.payload.target_clinic_ids && ev.payload.target_clinic_ids.length > 0)
      ? Array.from(new Set(ev.payload.target_clinic_ids))
      : (ev.payload.clinic_id ? [ev.payload.clinic_id] : [])
    return { originId: ev.payload.originId ?? crypto.randomUUID(), serialized: serializeContent(content), clinics }
  })

  const byClinic = new Map<string, Prepared[]>()
  for (const p of prepared) {
    for (const c of p.clinics) {
      const arr = byClinic.get(c)
      if (arr) arr.push(p)
      else byClinic.set(c, [p])
    }
  }

  const markFailed = (originId: string, clinicId: string) => {
    if (!failedByOrigin) return
    const arr = failedByOrigin.get(originId)
    if (arr) { if (!arr.includes(clinicId)) arr.push(clinicId) }
    else failedByOrigin.set(originId, [clinicId])
  }

  for (const [targetClinicId, clinicEvents] of byClinic) {
    const landedHere = new Set<string>()
    await withClinicSendLock(targetClinicId, async () => {
      try {
        const devicesResult = await fetchPeerDevices(targetClinicId)
        if (!devicesResult.ok || devicesResult.data.length === 0) {
          logger.warn(`No clinic devices for property batch fan-out to ${targetClinicId}`)
          for (const p of clinicEvents) markFailed(p.originId, targetClinicId)
          return
        }
        await pruneClinicSessions(targetClinicId, new Set(devicesResult.data.map(d => d.deviceId)))
        const targetDevices = devicesResult.data.filter(d => d.deviceId !== clinicDeviceId)
        if (targetDevices.length === 0) {
          logger.warn(`No peer devices for property batch fan-out to ${targetClinicId}`)
          for (const p of clinicEvents) markFailed(p.originId, targetClinicId)
          return
        }
        const vaultTargeted = targetDevices.some(d => d.deviceId === VAULT_DEVICE_ID)

        const sends: Promise<{ originId: string; ok: boolean }>[] = []
        for (const p of clinicEvents) {
          const { inputs, missingDeviceIds } = await encryptForAllClinicDevices(targetClinicId, targetDevices, p.serialized, userId)
          if (inputs.length === 0) {
            markFailed(p.originId, targetClinicId)
            continue
          }
          if (vaultTargeted && missingDeviceIds.includes(VAULT_DEVICE_ID)) {
            logger.warn(`Property batch fan-out to ${targetClinicId} could not reach the clinic vault`)
            markFailed(p.originId, targetClinicId)
            continue
          }
          const send = sendMessageFanOut(userId, clinicDeviceId, targetClinicId, inputs, targetClinicId, p.originId, true)
            .then(res => ({ originId: p.originId, ok: res.ok }))
            .catch(() => ({ originId: p.originId, ok: false }))
          sends.push(send)
          const opensMemberSession = inputs.some(i => i.messageType === 'initial' && i.recipientDeviceId !== VAULT_DEVICE_ID)
          if (opensMemberSession) await send
        }
        for (const r of await Promise.all(sends)) {
          if (r.ok) {
            sentOriginIds.add(r.originId)
            landedHere.add(r.originId)
          } else {
            markFailed(r.originId, targetClinicId)
          }
        }
      } catch (e) {
        logger.warn(`Failed property batch fan-out to ${targetClinicId}:`, e instanceof Error ? e.message : e)
        for (const p of clinicEvents) if (!landedHere.has(p.originId)) markFailed(p.originId, targetClinicId)
      }
    })
  }
  return sentOriginIds
}

export async function deletePropertyVaultMessages(originIds: string[], clinicId: string): Promise<void> {
  if (originIds.length === 0 || !clinicId) return
  try {
    await supabase.rpc('hard_delete_clinic_vault_messages', { p_clinic_id: clinicId, p_origin_ids: originIds })
  } catch (e) {
    logger.warn('Failed to delete property vault messages:', e instanceof Error ? e.message : e)
  }
}
