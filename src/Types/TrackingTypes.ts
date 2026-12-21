
import type { LinkedFeatureRef } from './MissionTypes'
import type { ImageContent, FileContent } from '../lib/signal/messageContent'

export type TrackingPosition = LinkedFeatureRef | null

export type TrackingAcuity = 1 | 2 | 3

export interface TrackingMove {
  id: string
  to: TrackingPosition
  at: number
  by?: string
  complete?: boolean
}

export interface TrackingTransit {
  to: LinkedFeatureRef
  at: number
  by: string
}

export interface TrackingComment {
  id: string
  text: string
  by: string
  at: number
  editedAt?: number
  editedBy?: string
  deleted?: boolean
  attachment?: ImageContent | FileContent
}

export interface TrackingData {
  brn: string
  brn_at: number
  checked_in_at: number
  moves: TrackingMove[]
  comments: TrackingComment[]
  transit: TrackingTransit | null
  transit_at: number
  acuity?: TrackingAcuity | null
  acuity_at?: number
}

const commentStamp = (c: TrackingComment) => c.editedAt ?? c.at

function unionBy<T extends { id: string }>(a: T[], b: T[], pick: (x: T, y: T) => T): T[] {
  const byId = new Map<string, T>()
  for (const x of a) byId.set(x.id, x)
  for (const y of b) {
    const x = byId.get(y.id)
    byId.set(y.id, x ? pick(x, y) : y)
  }
  return Array.from(byId.values())
}

export function mergeTrackingData(a: TrackingData, b: TrackingData): TrackingData {
  const brnSide = (b.brn_at ?? 0) > (a.brn_at ?? 0) ? b : a
  const transitSide = (b.transit_at ?? 0) > (a.transit_at ?? 0) ? b : a
  const acuitySide = (b.acuity_at ?? 0) > (a.acuity_at ?? 0) ? b : a
  return {
    brn: brnSide.brn,
    brn_at: brnSide.brn_at,
    checked_in_at: Math.min(a.checked_in_at, b.checked_in_at),
    moves: unionBy(a.moves ?? [], b.moves ?? [], x => x).sort((x, y) => x.at - y.at || x.id.localeCompare(y.id)),
    comments: unionBy(a.comments ?? [], b.comments ?? [], (x, y) => {
      const sx = commentStamp(x), sy = commentStamp(y)
      if (sx !== sy) return sy > sx ? y : x
      return y.deleted ? y : x
    }).sort((x, y) => x.at - y.at || x.id.localeCompare(y.id)),
    transit: transitSide.transit ?? null,
    transit_at: transitSide.transit_at ?? 0,
    acuity: acuitySide.acuity ?? null,
    acuity_at: acuitySide.acuity_at ?? 0,
  }
}

export const TRACKING_EXPIRE_MS = 30 * 24 * 60 * 60 * 1000
export const TRACKING_MAX_ENTRIES = 200

export const isTrackingExpired = (d: Pick<TrackingData, 'checked_in_at'>, now = Date.now()) =>
  now - d.checked_in_at >= TRACKING_EXPIRE_MS
