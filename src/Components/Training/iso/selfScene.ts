import { SELF_LEVEL, type SceneLevel } from './echelonScene'
import type { IsoRing, IsoRingPlan, IsoTone } from './ringTypes'

export type SelfLaneKey = 'trn' | 'alg'

export interface SelfLaneItem {
  refId: string
  label: string
  meta: string
  hot: boolean
}

export interface SelfLaneInput {
  key: SelfLaneKey
  name: string
  pct: number
  caption: string
  hot: boolean
  items: SelfLaneItem[]
}

export interface SelfScene {
  levels: SceneLevel[]
  ringPlan: IsoRingPlan
}

function laneTone(lane: SelfLaneInput): IsoTone {
  if (lane.hot) return 'hot'
  return lane.items.length === 0 ? 'dim' : 'ink'
}

export function buildSelfScene(input: { label: string; caption: string; lanes: SelfLaneInput[] }): SelfScene {
  const { label, caption, lanes } = input
  const name = (label || 'My Readiness').toUpperCase()

  const rings: IsoRing[] = lanes.map(lane => ({
    key: lane.key,
    name: lane.name.toUpperCase(),
    v: Math.max(0, Math.min(1, lane.pct / 100)),
    label: `${Math.round(lane.pct)}%`,
    caption: lane.caption.toUpperCase(),
    tone: laneTone(lane),
  }))

  const overall = lanes.length > 0
    ? Math.round(lanes.reduce((sum, l) => sum + Math.min(100, Math.max(0, l.pct)), 0) / lanes.length)
    : 0

  return {
    levels: [{
      index: SELF_LEVEL,
      id: 'self',
      name,
      caption: caption.toUpperCase(),
      readOnly: false,
    }],
    ringPlan: { rings, center: { value: `${overall}%`, caption: 'COMPLETE' } },
  }
}
