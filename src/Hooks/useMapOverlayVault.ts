
import { useCallback } from 'react'
import { useAuth } from './useAuth'
import { supabase } from '../lib/supabase'
import { useMessagingStore } from '../stores/useMessagingStore'
import { useAuthStore } from '../stores/useAuthStore'
import { createLogger } from '../Utilities/Logger'
import { serializeContent } from '../lib/signal/messageContent'
import type { MapOverlayContent, MapOverlayPayload, MapFeatureContent, MapFeaturePayload } from '../lib/signal/messageContent'
import {
  loadPendingOverlaySends,
  clearPendingOverlaySend,
  patchPendingOverlaySend,
  queuePendingOverlaySend,
} from '../lib/mapOverlayEventStore'
import { getOverlayTombstones } from '../lib/mapOverlayRouting'
import { getLocalMapOverlay, saveLocalMapOverlay } from '../lib/offlineDb'
import { invalidate } from '../stores/useInvalidationStore'
import { fanOutToClinics, type FanOutOutcome } from '../lib/clinicFanOut'

const logger = createLogger('MapOverlayVault')

async function fanOutDetailed(userId: string | null, targets: string[], serialized: string, what: string, originId?: string): Promise<{ originId: string; outcome: FanOutOutcome } | null> {
  if (targets.length === 0 || !userId) return null
  const localDeviceId = useMessagingStore.getState().localDeviceId
  const clinicDeviceId = useMessagingStore.getState().clinicDeviceId
  if (!localDeviceId || !clinicDeviceId) return null
  const sharedOriginId = originId ?? crypto.randomUUID()
  const outcome = await fanOutToClinics(userId, clinicDeviceId, targets, serialized, sharedOriginId, what)
  return { originId: sharedOriginId, outcome }
}

async function fanOut(userId: string | null, targets: string[], serialized: string, what: string, originId?: string): Promise<string | null> {
  const r = await fanOutDetailed(userId, targets, serialized, what, originId)
  return r && r.outcome.landed.length > 0 ? r.originId : null
}

function resolveTargets(activeClinicId: string | null, fanTo: string[] | undefined, stamped: string[] | undefined, owner: string | undefined): string[] {
  if (fanTo && fanTo.length > 0) return Array.from(new Set(fanTo))
  if (stamped && stamped.length > 0) return Array.from(new Set(stamped))
  const one = owner ?? activeClinicId
  return one ? [one] : []
}

const actionMap = { c: 'create', u: 'update', d: 'delete' } as const

export async function sendOverlayVault(
  userId: string | null,
  activeClinicId: string | null,
  action: 'c' | 'u' | 'd',
  data: MapOverlayPayload,
  fanTo?: string[],
): Promise<string | null> {
  const content: MapOverlayContent = {
    type: 'map_overlay',
    action: actionMap[action],
    data,
  }
  const targets = resolveTargets(activeClinicId, fanTo, data.target_clinic_ids, data.clinic_id)
  const r = await fanOutDetailed(userId, targets, serializeContent(content), 'map overlay')
  if (!r || r.outcome.landed.length === 0) return null
  if (action === 'c') {
    if (r.outcome.failed.length > 0) {
      await queuePendingOverlaySend(data, { originId: r.originId, fanTargets: targets, remainingTargets: r.outcome.failed })
    } else {
      await clearPendingOverlaySend(data.id)
    }
  }
  return r.originId
}

export function sendFeatureVault(
  userId: string | null,
  activeClinicId: string | null,
  action: 'c' | 'u' | 'd',
  data: MapFeaturePayload,
  fanTo?: string[],
): Promise<string | null> {
  const content: MapFeatureContent = {
    type: 'map_feature',
    action: actionMap[action],
    data,
  }
  return fanOut(userId, resolveTargets(activeClinicId, fanTo, undefined, data.clinic_id), serializeContent(content), 'map feature')
}

let overlayDrainInflight: Promise<void> | null = null
let overlayDrainAgain = false

async function runOverlayDrain(): Promise<void> {
  const { user, clinicId, supervisingClinicId } = useAuthStore.getState()
  const activeClinicId = supervisingClinicId ?? clinicId
  const userId = user?.id ?? null
  if (!activeClinicId || !userId) return
  const pendingSends = await loadPendingOverlaySends()
  for (const item of pendingSends) {
    if (useAuthStore.getState().user?.id !== userId) return
    const stableOriginId = item.originId ?? crypto.randomUUID()
    if (!item.originId) await patchPendingOverlaySend(item, { originId: stableOriginId })
    const targets = item.fanTargets?.length
      ? item.fanTargets
      : resolveTargets(activeClinicId, undefined, item.overlay.target_clinic_ids, item.overlay.clinic_id)
    const fanNow = item.remainingTargets?.length ? item.remainingTargets : targets
    const content: MapOverlayContent = { type: 'map_overlay', action: 'create', data: item.overlay }
    const result = await fanOutDetailed(userId, fanNow, serializeContent(content), 'map overlay', stableOriginId)
    if (!result || result.outcome.landed.length === 0) continue
    const { originId, outcome } = result
    if (getOverlayTombstones().has(item.id)) {
      sendOverlayVault(userId, activeClinicId, 'd', {
        id: item.id,
        ...(item.overlay.clinic_id && { clinic_id: item.overlay.clinic_id }),
        ...(item.overlay.target_clinic_ids && { target_clinic_ids: item.overlay.target_clinic_ids }),
      }, targets).catch(() => {})
      await clearPendingOverlaySend(item.id, item.queuedAt)
      continue
    }
    const allLanded = outcome.failed.length === 0
    const local = await getLocalMapOverlay(item.id)
    if (local) {
      await saveLocalMapOverlay({ ...local, originId, _sync_status: allLanded ? 'synced' : 'pending' })
      invalidate('mapOverlays')
    }
    if (allLanded) {
      await clearPendingOverlaySend(item.id, item.queuedAt)
    } else {
      await patchPendingOverlaySend(item, { originId, fanTargets: targets, remainingTargets: outcome.failed })
    }
  }
}

export function drainPendingOverlaySends(): Promise<void> {
  if (overlayDrainInflight) {
    overlayDrainAgain = true
    return overlayDrainInflight
  }
  overlayDrainInflight = (async () => {
    try {
      do {
        overlayDrainAgain = false
        await runOverlayDrain()
      } while (overlayDrainAgain)
    } catch (e) {
      logger.warn('Overlay vault drain failed:', e instanceof Error ? e.message : e)
    } finally {
      overlayDrainInflight = null
    }
  })()
  return overlayDrainInflight
}


interface UseMapOverlayVaultResult {
  ready: boolean
  sendOverlay: (action: 'c' | 'u' | 'd', data: MapOverlayPayload, fanTo?: string[]) => Promise<string | null>
  sendFeature: (action: 'c' | 'u' | 'd', data: MapFeaturePayload, fanTo?: string[]) => Promise<string | null>
  deleteOverlayMessages: (originIds: string[], clinicId: string) => Promise<void>
}

export function useMapOverlayVault(): UseMapOverlayVaultResult {
  const { clinicId, supervisingClinicId, user } = useAuth()
  const activeClinicId = supervisingClinicId ?? clinicId
  const userId = user?.id ?? null

  const sendOverlay = useCallback((
    action: 'c' | 'u' | 'd',
    data: MapOverlayPayload,
    fanTo?: string[],
  ): Promise<string | null> => sendOverlayVault(userId, activeClinicId, action, data, fanTo), [userId, activeClinicId])

  const sendFeature = useCallback((
    action: 'c' | 'u' | 'd',
    data: MapFeaturePayload,
    fanTo?: string[],
  ): Promise<string | null> => sendFeatureVault(userId, activeClinicId, action, data, fanTo), [userId, activeClinicId])

  const deleteOverlayMessages = useCallback(async (originIds: string[], clinicId: string): Promise<void> => {
    if (originIds.length === 0 || !clinicId) return
    try {
      await supabase.rpc('hard_delete_clinic_vault_messages', {
        p_clinic_id: clinicId,
        p_origin_ids: originIds,
      })
    } catch (e) {
      logger.warn('Failed to delete vault overlay messages:', e instanceof Error ? e.message : e)
    }
  }, [])

  return {
    ready: !!activeClinicId && !!userId,
    sendOverlay,
    sendFeature,
    deleteOverlayMessages,
  }
}
