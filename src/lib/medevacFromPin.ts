
import { latLngToMgrs } from './mgrsFormat'
import type { OverlayFeature } from '../Types/MapOverlayTypes'
import type { MedevacRequest } from '../Types/MedevacTypes'
import { emptyMedevacRequest } from '../Types/MedevacTypes'

export interface BuildMedevacOptions {
  overlayId: string
  base?: MedevacRequest
  mgrsPrecision?: number
}

export interface BuildMedevacResult {
  req: MedevacRequest
  mgrs?: string
  error?: string
}

export function buildMedevacFromPin(
  feature: OverlayFeature,
  opts: BuildMedevacOptions,
): BuildMedevacResult {
  const { overlayId, base = emptyMedevacRequest(), mgrsPrecision = 5 } = opts
  if (feature.type !== 'waypoint' || feature.geometry.length === 0) {
    return { req: base, error: 'Feature has no waypoint coordinate' }
  }
  const [lat, lng] = feature.geometry[0]
  const mgrs = latLngToMgrs(lat, lng, mgrsPrecision)
  if (!mgrs) {
    return { req: base, error: 'MGRS conversion failed' }
  }
  const req: MedevacRequest = {
    ...base,
    l1: mgrs,
    l1d: base.l1d || (feature.label ? feature.label : undefined),
    featureId: feature.id,
    overlayId,
  }
  return { req, mgrs }
}
