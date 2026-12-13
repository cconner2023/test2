import type { OverlayFeature } from '../Types/MapOverlayTypes'
import { DEFAULT_FEATURE_STYLE } from '../Types/MapOverlayTypes'
import type { WriteOverlayParams } from '../Hooks/useMapOverlayWrite'
import { latLngToMgrs } from './mgrsFormat'


const OVERLAY_PREFIX = 'presence-'
const FEATURE_PREFIX = 'presence:'

export const PRESENCE_OVERLAY_NAME = 'Personnel'

export function presenceOverlayId(clinicId: string): string {
  return `${OVERLAY_PREFIX}${clinicId}`
}

export function isPresenceOverlayId(overlayId: string): boolean {
  return overlayId.startsWith(OVERLAY_PREFIX)
}

export function presenceFeatureId(userId: string): string {
  return `${FEATURE_PREFIX}${userId}`
}

export function parsePresenceUserId(featureId: string): string | null {
  return featureId.startsWith(FEATURE_PREFIX) ? featureId.slice(FEATURE_PREFIX.length) : null
}

export function buildPresenceOverlayParams(
  clinicId: string,
  center: [number, number],
  zoom: number,
): WriteOverlayParams {
  return {
    overlayId: presenceOverlayId(clinicId),
    clinicId,
    name: PRESENCE_OVERLAY_NAME,
    center,
    zoom,
    features: [],
  }
}

export function buildPresenceFeature(params: {
  clinicId: string
  userId: string
  label: string
  lat: number
  lng: number
  now: string
}): OverlayFeature {
  const { clinicId, userId, label, lat, lng, now } = params
  return {
    id: presenceFeatureId(userId),
    overlay_id: presenceOverlayId(clinicId),
    type: 'waypoint',
    geometry: [[lat, lng]],
    label,
    style: { ...DEFAULT_FEATURE_STYLE },
    waypoint_type: 'friendly',
    mgrs: latLngToMgrs(lat, lng, 5),
    created_at: now,
    updated_at: now,
  }
}
