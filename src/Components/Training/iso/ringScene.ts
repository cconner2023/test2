import { HQ_SUB_CLUSTER_ID, formatMedicName } from '../../Settings/Supervisor/supervisorHelpers'
import type { ChildClinicCard } from '../../../Hooks/useEchelonSummaries'
import type { ClinicMedic } from '../../../Types/SupervisorTestTypes'
import {
  DIAL_START,
  PAD_H,
  PAD_W,
  SELF_LEVEL,
  SUBORDINATE_LEVEL,
  type ChildRosterRow,
  type EchelonScene,
  type SceneGroup,
  type SceneLevel,
  type SceneRect,
} from './echelonScene'
import type { IsoDial, IsoDialSeg, IsoDialTick, IsoTone } from './TrainingIsoCanvas'

const TAU = Math.PI * 2

const DIAL_RADIUS = 0.33
const LEVEL_BAND = PAD_H
const DIAL_BOX = 1.32
const SEG_GAP = 0.05
const MIN_SEG = 0.1

export interface RingValue {
  v: number
  label: string
  tone: IsoTone
  open?: boolean
  dash?: boolean
  rated: boolean
  n?: number
}

export interface RingSceneInput {
  clinicName: string
  medics: ClinicMedic[]
  subClusters: { id: string; name: string }[]
  childClusters: ChildClinicCard[]
  childRosters: Record<string, ChildRosterRow[]>
  centerCaption: string
  soldierValue: (refId: string, clinicId: string | null) => RingValue
  rollup: (values: RingValue[]) => RingValue
  childValue: (child: ChildClinicCard) => RingValue
}

export interface RingScene {
  scene: EchelonScene
  dials: IsoDial[]
  fitKey: string
}

interface DialPart {
  key: string
  name: string
  ticks: { key: string; label: string; value: RingValue }[]
  value?: RingValue
  inert?: boolean
}

function cellOf(index: number, count: number, dy: number): SceneRect {
  const cols = Math.max(1, Math.ceil(Math.sqrt(count)))
  const rows = Math.max(1, Math.ceil(count / cols))
  const w = PAD_W / cols
  const h = PAD_H / rows
  return { x: (index % cols) * w, y: dy + Math.floor(index / cols) * h, w, h }
}

function tickOf(input: { key: string; label: string; value: RingValue; at: number }): IsoDialTick {
  const { key, label, value, at } = input
  return {
    key,
    label,
    value: value.label,
    at,
    v: Math.max(0, Math.min(1, value.v)),
    tone: value.tone,
    open: value.open,
    dash: value.dash,
  }
}

function segsOf(parts: DialPart[], rollup: (values: RingValue[]) => RingValue): IsoDialSeg[] {
  const weights = parts.map(p => Math.max(1, p.ticks.length))
  let total = 0
  for (const w of weights) total += w
  const solo = parts.length === 1
  let cursor = DIAL_START
  return parts.map((part, i) => {
    const span = TAU * (weights[i] / total)
    const gap = solo ? 0 : Math.min(SEG_GAP, span * 0.35)
    const a0 = cursor + gap / 2
    const a1 = a0 + Math.max(span - gap, Math.min(span, MIN_SEG))
    cursor += span
    const value = part.value ?? rollup(part.ticks.map(t => t.value))
    const ticks = part.ticks.map((t, k) =>
      tickOf({ key: t.key, label: t.label, value: t.value, at: a0 + ((k + 0.5) / part.ticks.length) * (a1 - a0) }),
    )
    return {
      key: part.key,
      name: part.name,
      a0,
      a1,
      v: Math.max(0, Math.min(1, value.v)),
      label: value.label,
      tone: value.tone,
      count: part.ticks.length,
      inert: part.inert,
      ticks,
    }
  })
}

function dialOf(input: {
  key: string
  level: number
  cell: SceneRect
  name: string
  centerCaption: string
  hub: RingValue
  parts: DialPart[]
  rollup: (values: RingValue[]) => RingValue
  readOnly: boolean
  asOf: string | null
  clinicId: string | null
}): { dial: IsoDial; group: SceneGroup } {
  const { key, level, cell, name, centerCaption, hub, parts, rollup, readOnly, asOf, clinicId } = input
  const r = Math.min(cell.w, cell.h) * DIAL_RADIUS
  const cx = cell.x + cell.w / 2
  const cy = cell.y + cell.h / 2
  const side = r * 2 * DIAL_BOX
  return {
    dial: {
      key,
      level,
      cx,
      cy,
      r,
      v: Math.max(0, Math.min(1, hub.v)),
      label: hub.label,
      tone: hub.tone,
      center: { value: hub.label, caption: centerCaption },
      segs: segsOf(parts, rollup),
    },
    group: {
      id: key,
      level,
      name,
      clinicId,
      readOnly,
      asOf,
      x: cx - side / 2,
      y: cy - side / 2,
      w: side,
      h: side,
    },
  }
}

function publishedAt(iso: string | undefined): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const sameDay = d.toDateString() === new Date().toDateString()
  return sameDay
    ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString([], { month: 'short', day: 'numeric' })
}

export function buildRingScene(input: RingSceneInput): RingScene {
  const {
    clinicName,
    medics,
    subClusters,
    childClusters,
    childRosters,
    centerCaption,
    soldierValue,
    rollup,
    childValue,
  } = input
  const knownIds = new Set(subClusters.map(s => s.id))
  const selfName = (clinicName || 'My Cluster').toUpperCase()

  const sections: { id: string; name: string; members: ClinicMedic[] }[] = []
  const hq = medics.filter(m => !m.subClusterId || !knownIds.has(m.subClusterId))
  if (hq.length > 0) sections.push({ id: HQ_SUB_CLUSTER_ID, name: 'HQ', members: hq })
  for (const sc of subClusters) {
    const members = medics.filter(m => m.subClusterId === sc.id)
    if (members.length > 0) sections.push({ id: sc.id, name: sc.name, members })
  }

  const selfParts: DialPart[] = sections.map(section => ({
    key: `sec:${section.id}`,
    name: section.name.toUpperCase(),
    ticks: section.members.map(medic => ({
      key: `sol:${medic.id}`,
      label: formatMedicName(medic),
      value: soldierValue(medic.id, null),
    })),
  }))
  if (selfParts.length === 0) {
    selfParts.push({
      key: 'sec:empty',
      name: 'NO MEMBERS',
      ticks: [],
      value: { v: 0, label: '—', tone: 'dim', rated: false },
      inert: true,
    })
  }

  const levels: SceneLevel[] = [{
    index: SELF_LEVEL,
    id: 'self',
    name: selfName,
    caption: `${medics.length} PERS`,
    readOnly: false,
  }]
  const groups: SceneGroup[] = []
  const dials: IsoDial[] = []

  const self = dialOf({
    key: 'self',
    level: SELF_LEVEL,
    cell: { x: 0, y: 0, w: PAD_W, h: PAD_H },
    name: selfName,
    centerCaption,
    hub: rollup(medics.map(m => soldierValue(m.id, null))),
    parts: selfParts,
    rollup,
    readOnly: false,
    asOf: null,
    clinicId: null,
  })
  groups.push(self.group)
  dials.push(self.dial)

  if (childClusters.length > 0) {
    levels.push({
      index: SUBORDINATE_LEVEL,
      id: 'subordinate',
      name: 'SUBORDINATE',
      caption: `${childClusters.length} ${childClusters.length === 1 ? 'UNIT' : 'UNITS'} · READ-ONLY`,
      readOnly: true,
    })
    childClusters.forEach((child, i) => {
      const roster = childRosters[child.clinicId] ?? []
      const nameById = new Map(roster.map(r => [r.id, r.name]))
      const published = child.summary?.soldiers ?? []
      const parts: DialPart[] = [{
        key: `child:${child.clinicId}`,
        name: 'PUBLISHED',
        ticks: published.map(row => ({
          key: `child:${child.clinicId}:${row.user_id}`,
          label: nameById.get(row.user_id) ?? 'Published soldier',
          value: soldierValue(row.user_id, child.clinicId),
        })),
      }]
      const built = dialOf({
        key: `child:${child.clinicId}`,
        level: SUBORDINATE_LEVEL,
        cell: cellOf(i, childClusters.length, LEVEL_BAND),
        name: child.clinicName.toUpperCase(),
        centerCaption,
        hub: childValue(child),
        parts,
        rollup,
        readOnly: true,
        asOf: publishedAt(child.summary?.computed_at),
        clinicId: child.clinicId,
      })
      groups.push(built.group)
      dials.push(built.dial)
    })
  }

  const scene: EchelonScene = { levels, groups, buildings: [], stems: [] }
  const fitKey = `rings:${levels.length}:${dials.map(d => `${d.key}@${d.segs.length}`).join('|')}`
  return { scene, dials, fitKey }
}
