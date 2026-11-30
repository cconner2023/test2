
import { useState, useCallback } from 'react'
import { useAuth } from './useAuth'
import { useMapOverlayVault } from './useMapOverlayVault'
import {
  getAllLocalMapOverlays,
  getLocalMapOverlay,
  saveLocalMapOverlay,
  deleteLocalMapOverlay,
} from '../lib/offlineDb'
import {
  addOverlayTombstone,
  queuePendingOverlaySend,
  clearPendingOverlaySend,
} from '../lib/mapOverlayEventStore'
import { getOverlayTombstones } from '../lib/mapOverlayRouting'
import { invalidate } from '../stores/useInvalidationStore'
import { supabase } from '../lib/supabase'
import type { LocalMapOverlay, MapOverlay, OverlayFeature } from '../Types/MapOverlayTypes'
import type { MapOverlayPayload, MapFeaturePayload } from '../lib/signal/messageContent'
import { createLogger } from '../Utilities/Logger'

const logger = createLogger('MapOverlayWrite')

async function queueOverlayResync(overlayId: string): Promise<void> {
  const o = await getLocalMapOverlay(overlayId)
  if (!o) return
  await queuePendingOverlaySend({
    id: o.id,
    clinic_id: o.clinic_id,
    target_clinic_ids: o.target_clinic_ids,
    name: o.name,
    description: o.description,
    center: o.center,
    zoom: o.zoom,
    features: o.features,
    created_by: o.created_by,
    created_at: o.created_at,
    updated_at: o.updated_at,
  })
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every(x => b.includes(x))
const union = (a: string[], b: string[]) => Array.from(new Set([...a, ...b]))
const storedTargets = (o: { clinic_id: string; target_clinic_ids?: string[] } | undefined, fallback: string) =>
  o?.target_clinic_ids?.length ? o.target_clinic_ids : [o?.clinic_id ?? fallback]

async function fetchRelatedClinicIds(clinicId: string): Promise<string[] | null> {
  try {
    const { data, error } = await supabase.rpc('tracking_related_clinic_ids', { p_clinic_id: clinicId })
    if (error || !Array.isArray(data)) {
      if (error) logger.warn('tracking_related_clinic_ids failed:', error.message)
      return null
    }
    return (data as unknown[])
      .map(r => (typeof r === 'string' ? r : (r as Record<string, unknown>)?.tracking_related_clinic_ids))
      .filter((x): x is string => typeof x === 'string')
  } catch (e) {
    logger.warn('tracking_related_clinic_ids threw:', e instanceof Error ? e.message : e)
    return null
  }
}

const hasTrackingPin = (features: OverlayFeature[] | undefined) => features?.some(f => f.tracking) ?? false

async function computeOverlayTargets(
  ownerClinicId: string,
  callerClinicId: string | null,
  features: OverlayFeature[],
  prevFeatures: OverlayFeature[] | undefined,
  current: string[],
): Promise<string[]> {
  if (callerClinicId !== ownerClinicId) return current
  if (!hasTrackingPin(features)) return [ownerClinicId]
  if (hasTrackingPin(prevFeatures)) return current
  const related = await fetchRelatedClinicIds(ownerClinicId)
  return related ? union([ownerClinicId], related) : current
}

export interface WriteOverlayParams {
  overlayId: string
  clinicId: string
  name: string
  description?: string
  center: [number, number]
  zoom: number
  features: OverlayFeature[]
}

export interface UpsertFeatureParams {
  overlayId: string
  clinicId: string
  feature: OverlayFeature
}

export interface RemoveFeatureParams {
  overlayId: string
  clinicId: string
  featureId: string
}

export interface WriteOverlayMetadataParams {
  overlayId: string
  clinicId: string
  name?: string
  description?: string
  center?: [number, number]
  zoom?: number
}

export interface UseMapOverlayWriteResult {
  writeOverlay: (params: WriteOverlayParams) => Promise<LocalMapOverlay | null>

  upsertFeature: (params: UpsertFeatureParams) => Promise<void>

  removeFeature: (params: RemoveFeatureParams) => Promise<void>

  writeOverlayMetadata: (params: WriteOverlayMetadataParams) => Promise<void>

  deleteOverlay: (id: string) => Promise<void>

  reconcileTargets: (ownerClinicId: string, related: string[]) => Promise<void>

  isWriting: boolean

  isDeleting: boolean
}

export function useMapOverlayWrite(): UseMapOverlayWriteResult {
  const [isWriting, setIsWriting] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const { sendOverlay, sendFeature, deleteOverlayMessages } = useMapOverlayVault()
  const { user, clinicId: homeClinicId, supervisingClinicId } = useAuth()
  const userId = user?.id ?? null
  const callerClinicId = supervisingClinicId ?? homeClinicId ?? null

  const sendTargetDelta = useCallback(async (o: LocalMapOverlay, oldTargets: string[], newTargets: string[]): Promise<boolean> => {
    const base: MapOverlayPayload = {
      id: o.id,
      clinic_id: o.clinic_id,
      target_clinic_ids: newTargets,
      created_by: o.created_by,
      created_at: o.created_at,
      updated_at: o.updated_at,
    }
    const added = newTargets.filter(id => !oldTargets.includes(id))
    if (added.length > 0) {
      const sent = await sendOverlay('u', {
        ...base,
        name: o.name,
        center: o.center,
        zoom: o.zoom,
        features: o.features.filter(f => f.tracking),
      }, added)
      if (!sent) return false
    }
    const rest = union(oldTargets, newTargets).filter(id => !added.includes(id))
    return (await sendOverlay('u', base, rest)) !== null
  }, [sendOverlay])

  const writeOverlay = useCallback(async (params: WriteOverlayParams): Promise<LocalMapOverlay | null> => {
    if (!userId) return null
    if (getOverlayTombstones().has(params.overlayId)) {
      logger.warn(`Refusing to write tombstoned overlay ${params.overlayId}`)
      return null
    }

    const existing = await getLocalMapOverlay(params.overlayId)
    const now = new Date().toISOString()
    const oldOriginId = existing?.originId ?? null
    const oldTargets = storedTargets(existing, params.clinicId)
    const newTargets = await computeOverlayTargets(params.clinicId, callerClinicId, params.features, existing?.features, oldTargets)

    const overlay: LocalMapOverlay = {
      id: params.overlayId,
      clinic_id: params.clinicId,
      target_clinic_ids: newTargets,
      name: params.name,
      description: params.description,
      center: params.center,
      zoom: params.zoom,
      features: params.features,
      created_by: existing?.created_by ?? userId,
      created_at: existing?.created_at ?? now,
      updated_at: now,
      _sync_status: 'pending',
      _sync_retry_count: 0,
      _last_sync_error: null,
      _last_sync_error_message: null,
    }

    await saveLocalMapOverlay(overlay)
    invalidate('mapOverlays')

    setIsWriting(true)
    try {
      if (oldOriginId) deleteOverlayMessages([oldOriginId], overlay.clinic_id)

      const payload: MapOverlayPayload = {
        id: overlay.id,
        clinic_id: overlay.clinic_id,
        target_clinic_ids: newTargets,
        name: overlay.name,
        description: overlay.description,
        center: overlay.center,
        zoom: overlay.zoom,
        features: overlay.features,
        created_by: overlay.created_by,
        created_at: overlay.created_at,
        updated_at: overlay.updated_at,
      }

      const originId = await sendOverlay('c', payload, union(oldTargets, newTargets))
      const committed: LocalMapOverlay = {
        ...overlay,
        ...(originId && { originId }),
        _sync_status: originId ? 'synced' : 'pending',
      }
      await saveLocalMapOverlay(committed)

      if (!originId) {
        await queuePendingOverlaySend(payload)
      }

      invalidate('mapOverlays')
      return committed
    } catch (e) {
      logger.warn('writeOverlay failed; overlay persisted locally without originId:', e)
      return overlay
    } finally {
      setIsWriting(false)
    }
  }, [sendOverlay, deleteOverlayMessages, userId, callerClinicId])

  const upsertFeature = useCallback(async (params: UpsertFeatureParams): Promise<void> => {
    const { overlayId, clinicId, feature } = params
    if (!userId) return
    if (getOverlayTombstones().has(overlayId)) return

    const existing = await getLocalMapOverlay(overlayId)
    if (!existing) {
      logger.warn(`upsertFeature: unknown overlay ${overlayId}`)
      return
    }

    const now = new Date().toISOString()
    const idx = existing.features.findIndex(f => f.id === feature.id)
    const isNew = idx === -1
    const prevOriginId = existing._feature_origin_ids?.[feature.id]

    const nextFeatures = isNew
      ? [...existing.features, feature]
      : existing.features.map((f, i) => i === idx ? feature : f)
    const oldTargets = storedTargets(existing, clinicId)
    const newTargets = await computeOverlayTargets(existing.clinic_id, callerClinicId, nextFeatures, existing.features, oldTargets)
    const next: LocalMapOverlay = {
      ...existing,
      features: nextFeatures,
      target_clinic_ids: newTargets,
      updated_at: now,
    }
    await saveLocalMapOverlay(next)
    invalidate('mapOverlays')

    if (!sameSet(oldTargets, newTargets) && !(await sendTargetDelta(next, oldTargets, newTargets))) {
      await queueOverlayResync(overlayId)
      return
    }

    if (prevOriginId) deleteOverlayMessages([prevOriginId], clinicId).catch(() => {})

    const originId = await sendFeature(isNew ? 'c' : 'u', {
      overlay_id: overlayId,
      clinic_id: clinicId,
      feature,
    }, newTargets)

    if (originId) {
      const refreshed = await getLocalMapOverlay(overlayId)
      if (refreshed) {
        const nextOriginIds = { ...(refreshed._feature_origin_ids ?? {}), [feature.id]: originId }
        await saveLocalMapOverlay({ ...refreshed, _feature_origin_ids: nextOriginIds })
      }
    } else {
      await queueOverlayResync(overlayId)
    }
  }, [userId, sendFeature, deleteOverlayMessages, callerClinicId, sendTargetDelta])

  const removeFeature = useCallback(async (params: RemoveFeatureParams): Promise<void> => {
    const { overlayId, clinicId, featureId } = params
    if (!userId) return

    const existing = await getLocalMapOverlay(overlayId)
    if (!existing) return

    const now = new Date().toISOString()
    const nextOriginIds = existing._feature_origin_ids
      ? Object.fromEntries(Object.entries(existing._feature_origin_ids).filter(([k]) => k !== featureId))
      : undefined

    const nextFeatures = existing.features.filter(f => f.id !== featureId)
    const oldTargets = storedTargets(existing, clinicId)
    const newTargets = await computeOverlayTargets(existing.clinic_id, callerClinicId, nextFeatures, existing.features, oldTargets)
    const next: LocalMapOverlay = {
      ...existing,
      features: nextFeatures,
      target_clinic_ids: newTargets,
      updated_at: now,
      _feature_origin_ids: nextOriginIds,
    }
    await saveLocalMapOverlay(next)
    invalidate('mapOverlays')

    if (!sameSet(oldTargets, newTargets) && !(await sendTargetDelta(next, oldTargets, newTargets))) {
      await queueOverlayResync(overlayId)
      return
    }

    const originId = await sendFeature('d', {
      overlay_id: overlayId,
      clinic_id: clinicId,
      feature: { id: featureId },
    }, newTargets)
    if (!originId) {
      await queueOverlayResync(overlayId)
    }
  }, [userId, sendFeature, callerClinicId, sendTargetDelta])

  const reconcileTargets = useCallback(async (ownerClinicId: string, related: string[]): Promise<void> => {
    if (callerClinicId !== ownerClinicId) return
    const next = union([ownerClinicId], related)
    const tombstones = getOverlayTombstones()
    const own = (await getAllLocalMapOverlays())
      .filter(o => o.clinic_id === ownerClinicId && hasTrackingPin(o.features) && !tombstones.has(o.id))
    let changed = false
    for (const o of own) {
      const old = storedTargets(o, ownerClinicId)
      if (sameSet(old, next)) continue
      if (!(await sendTargetDelta(o, old, next))) continue
      const refreshed = await getLocalMapOverlay(o.id)
      if (refreshed) await saveLocalMapOverlay({ ...refreshed, target_clinic_ids: next })
      changed = true
    }
    if (changed) invalidate('mapOverlays')
  }, [callerClinicId, sendTargetDelta])

  const writeOverlayMetadata = useCallback(async (params: WriteOverlayMetadataParams): Promise<void> => {
    const { overlayId, clinicId } = params
    if (!userId) return
    if (getOverlayTombstones().has(overlayId)) return

    const existing = await getLocalMapOverlay(overlayId)
    if (!existing) return

    const now = new Date().toISOString()
    await saveLocalMapOverlay({
      ...existing,
      ...(params.name !== undefined && { name: params.name }),
      ...(params.description !== undefined && { description: params.description }),
      ...(params.center !== undefined && { center: params.center }),
      ...(params.zoom !== undefined && { zoom: params.zoom }),
      updated_at: now,
    })
    invalidate('mapOverlays')

    const prevOriginId = existing.originId ?? null
    if (prevOriginId) deleteOverlayMessages([prevOriginId], clinicId).catch(() => {})

    const payload: MapOverlayPayload = {
      id: overlayId,
      clinic_id: clinicId,
      target_clinic_ids: storedTargets(existing, clinicId),
      ...(params.name !== undefined && { name: params.name }),
      ...(params.description !== undefined && { description: params.description }),
      ...(params.center !== undefined && { center: params.center }),
      ...(params.zoom !== undefined && { zoom: params.zoom }),
      created_by: existing.created_by,
      created_at: existing.created_at,
      updated_at: now,
    }
    const originId = await sendOverlay('u', payload)
    if (originId) {
      const refreshed = await getLocalMapOverlay(overlayId)
      if (refreshed) await saveLocalMapOverlay({ ...refreshed, originId })
    } else {
      await queueOverlayResync(overlayId)
    }
  }, [userId, sendOverlay, deleteOverlayMessages])

  const deleteOverlay = useCallback(async (id: string): Promise<void> => {
    if (getOverlayTombstones().has(id)) {
      await deleteLocalMapOverlay(id)
      invalidate('mapOverlays')
      return
    }

    const existing = await getLocalMapOverlay(id)
    const originId = existing?.originId ?? null
    const overlayClinicId = existing?.clinic_id
    const targets = existing ? storedTargets(existing, existing.clinic_id) : undefined

    getOverlayTombstones().add(id)
    addOverlayTombstone(id).catch(() => {})

    clearPendingOverlaySend(id).catch(() => {})

    setIsDeleting(true)
    try {
      await sendOverlay('d', {
        id,
        ...(overlayClinicId && { clinic_id: overlayClinicId }),
        ...(targets && { target_clinic_ids: targets }),
      })

      if (originId && overlayClinicId) {
        deleteOverlayMessages([originId], overlayClinicId).catch(() => {})
      }
    } finally {
      setIsDeleting(false)
      await deleteLocalMapOverlay(id)
      invalidate('mapOverlays')
    }
  }, [sendOverlay, deleteOverlayMessages])

  return { writeOverlay, upsertFeature, removeFeature, writeOverlayMetadata, deleteOverlay, reconcileTargets, isWriting, isDeleting }
}

export function toWriteParams(o: MapOverlay): WriteOverlayParams {
  return {
    overlayId: o.id,
    clinicId: o.clinic_id,
    name: o.name,
    description: o.description,
    center: o.center,
    zoom: o.zoom,
    features: o.features,
  }
}
