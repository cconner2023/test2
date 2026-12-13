import type { OverlayFeature } from '../Types/MapOverlayTypes'

export function cloneFeatureForOverlay(
  feature: OverlayFeature,
  targetOverlayId: string,
  opts?: { id?: string; now?: string },
): OverlayFeature {
  const id = opts?.id ?? crypto.randomUUID()
  const now = opts?.now ?? new Date().toISOString()
  return {
    ...feature,
    id,
    overlay_id: targetOverlayId,
    geometry: feature.geometry.map(([lat, lng]) => [lat, lng] as [number, number]),
    style: { ...feature.style },
    created_at: now,
    updated_at: now,
  }
}
