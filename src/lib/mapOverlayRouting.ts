
import type { MessageContent, MapOverlayContent, MapOverlayPayload, MapFeatureContent } from './signal/messageContent'
import type { LocalMapOverlay, OverlayFeature } from '../Types/MapOverlayTypes'
import {
  getLocalMapOverlay,
  getAllLocalMapOverlays,
  saveLocalMapOverlay,
  deleteLocalMapOverlay,
} from './offlineDb'
import { addOverlayTombstone, loadOverlayTombstones } from './mapOverlayEventStore'
import { invalidate } from '../stores/useInvalidationStore'
import { createLogger } from '../Utilities/Logger'

const logger = createLogger('MapOverlayRouting')

export function isMapOverlay(content: MessageContent | undefined | null): content is MapOverlayContent {
  return content?.type === 'map_overlay'
}

export function isMapFeature(content: MessageContent | undefined | null): content is MapFeatureContent {
  return content?.type === 'map_feature'
}

let _tombstones: Set<string> = new Set()

export function getOverlayTombstones(): Set<string> {
  return _tombstones
}

const _routeQueue: Map<string, Promise<void>> = new Map()

function enqueueRoute(overlayId: string, task: () => Promise<void>): Promise<void> {
  const prior = _routeQueue.get(overlayId) ?? Promise.resolve()
  const next = prior.then(task, task).catch(() => {})
  _routeQueue.set(overlayId, next)
  next.then(() => {
    if (_routeQueue.get(overlayId) === next) _routeQueue.delete(overlayId)
  })
  return next
}

export async function initOverlayTombstones(): Promise<void> {
  _tombstones = await loadOverlayTombstones()
}

export function routeMapOverlay(content: MapOverlayContent): Promise<void> {
  const { data } = content
  if (!data.id) return Promise.resolve()
  return enqueueRoute(data.id, () => applyOverlay(content))
}

export async function applyOverlayTombstones(ids: string[]): Promise<void> {
  if (ids.length === 0) return
  for (const id of ids) {
    _tombstones.add(id)
    await deleteLocalMapOverlay(id).catch(() => {})
  }
  await Promise.all(ids.map(id => addOverlayTombstone(id).catch(() => {})))
  invalidate('mapOverlays')
}

async function applyOverlay(content: MapOverlayContent): Promise<void> {
  const { action, data } = content

  if (action === 'delete') {
    _tombstones.add(data.id)
    addOverlayTombstone(data.id).catch(() => {})
    try {
      await deleteLocalMapOverlay(data.id)
    } catch (e) {
      logger.warn('Failed to delete overlay from IDB:', e)
    }
    invalidate('mapOverlays')
    return
  }

  if (_tombstones.has(data.id)) return

  try {
    const existing = await getLocalMapOverlay(data.id)
    const merged = mergeOverlay(existing, data)
    if (!merged) return
    await saveLocalMapOverlay(merged)
    invalidate('mapOverlays')
  } catch (e) {
    logger.warn('Failed to route overlay:', e)
  }
}

function mergeOverlay(
  existing: LocalMapOverlay | undefined,
  data: MapOverlayPayload,
): LocalMapOverlay | null {
  if (existing) {
    return {
      ...existing,
      ...(data.clinic_id !== undefined && { clinic_id: data.clinic_id }),
      ...(data.name !== undefined && { name: data.name }),
      ...(data.description !== undefined && { description: data.description }),
      ...(data.center !== undefined && { center: data.center }),
      ...(data.zoom !== undefined && { zoom: data.zoom }),
      ...(data.features !== undefined && { features: data.features }),
      ...(data.target_clinic_ids !== undefined && { target_clinic_ids: data.target_clinic_ids }),
      ...(data.created_by !== undefined && { created_by: data.created_by }),
      ...(data.created_at !== undefined && { created_at: data.created_at }),
      ...(data.updated_at !== undefined && { updated_at: data.updated_at }),
      ...(data.originId !== undefined && { originId: data.originId }),
      _sync_status: 'synced',
      _sync_retry_count: 0,
      _last_sync_error: null,
      _last_sync_error_message: null,
    }
  }

  if (!data.clinic_id || !data.created_by) return null
  return {
    id: data.id,
    clinic_id: data.clinic_id,
    name: data.name ?? '',
    description: data.description,
    center: data.center ?? [0, 0],
    zoom: data.zoom ?? 12,
    features: data.features ?? [],
    target_clinic_ids: data.target_clinic_ids,
    created_by: data.created_by,
    created_at: data.created_at ?? new Date().toISOString(),
    updated_at: data.updated_at ?? new Date().toISOString(),
    originId: data.originId,
    _sync_status: 'synced',
    _sync_retry_count: 0,
    _last_sync_error: null,
    _last_sync_error_message: null,
  }
}

export function routeMapFeature(content: MapFeatureContent): Promise<void> {
  const { data } = content
  if (!data.overlay_id || !data.feature?.id) return Promise.resolve()
  return enqueueRoute(data.overlay_id, () => applyFeature(content))
}

async function applyFeature(content: MapFeatureContent): Promise<void> {
  const { action, data } = content
  if (_tombstones.has(data.overlay_id)) return

  try {
    const existing = await getLocalMapOverlay(data.overlay_id)
    if (!existing) {
      return
    }

    const featureId = data.feature.id
    const now = new Date().toISOString()
    let nextFeatures: OverlayFeature[]

    if (action === 'delete') {
      nextFeatures = existing.features.filter(f => f.id !== featureId)
    } else {
      const full = data.feature as OverlayFeature
      const idx = existing.features.findIndex(f => f.id === featureId)
      if (idx === -1) {
        nextFeatures = [...existing.features, full]
      } else {
        nextFeatures = existing.features.slice()
        nextFeatures[idx] = full
      }
    }

    await saveLocalMapOverlay({
      ...existing,
      features: nextFeatures,
      updated_at: now,
      _sync_status: 'synced',
      _sync_retry_count: 0,
      _last_sync_error: null,
      _last_sync_error_message: null,
    })
    invalidate('mapOverlays')
  } catch (e) {
    logger.warn('Failed to route map feature:', e)
  }
}

export async function loadSnapshotOverlays(overlays: LocalMapOverlay[]): Promise<void> {
  let wrote = false
  for (const ov of overlays) {
    if (_tombstones.has(ov.id)) continue
    await saveLocalMapOverlay(ov)
    wrote = true
  }
  if (wrote) invalidate('mapOverlays')
}

export async function snapshotOverlays(clinicId: string, vaultLiveIds?: Set<string>): Promise<LocalMapOverlay[]> {
  const overlays = (await getAllLocalMapOverlays())
    .filter(o => o.clinic_id === clinicId || (o.target_clinic_ids?.includes(clinicId) ?? false))
  return overlays.filter(o => {
    if (_tombstones.has(o.id)) return false
    if (vaultLiveIds && o.originId && !vaultLiveIds.has(o.id)) return false
    return true
  })
}
