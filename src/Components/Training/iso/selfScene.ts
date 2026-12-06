import { PAD_H, PAD_W, SELF_LEVEL, type EchelonScene, type SceneGroup } from './echelonScene'
import type { IsoRing, IsoRingPlan, IsoTone } from './TrainingIsoCanvas'

export type SelfLaneKey = 'trn' | 'alg' | 'crt'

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
  scene: EchelonScene
  ringPlan: IsoRingPlan
  fitKey: string
}

function laneTone(lane: SelfLaneInput): IsoTone {
  if (lane.hot) return 'hot'
  return lane.items.length === 0 ? 'dim' : 'ink'
}

export function buildSelfScene(input: { label: string; caption: string; lanes: SelfLaneInput[] }): SelfScene {
  const { label, caption, lanes } = input
  const name = (label || 'My Readiness').toUpperCase()

  const group: SceneGroup = {
    id: 'self',
    level: SELF_LEVEL,
    name,
    clinicId: null,
    readOnly: false,
    asOf: null,
    x: 3,
    y: 3,
    w: PAD_W - 6,
    h: PAD_H - 6,
  }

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

  const scene: EchelonScene = {
    levels: [{
      index: SELF_LEVEL,
      id: 'self',
      name,
      caption: caption.toUpperCase(),
      readOnly: false,
    }],
    groups: [group],
    buildings: [],
    stems: [],
  }

  return {
    scene,
    ringPlan: { rings, center: { value: `${overall}%`, caption: 'COMPLETE' } },
    fitKey: `self:${lanes.map(l => l.key).join('-')}`,
  }
}
