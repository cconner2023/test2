import { HQ_SUB_CLUSTER_ID, formatMedicName } from '../../Settings/Supervisor/supervisorHelpers'
import type { ChildClinicCard } from '../../../Hooks/useEchelonSummaries'
import type { ClinicMedic } from '../../../Types/SupervisorTestTypes'
import {
  DIAL_R,
  DIAL_START,
  KID_R,
  PLATE,
  SELF_LEVEL,
  SUBORDINATE_LEVEL,
  type ChildRosterRow,
  type SceneLevel,
} from './echelonScene'
import type { IsoDial, IsoDialSeg, IsoDialTick, IsoTone } from './ringTypes'

const TAU = Math.PI * 2

const KID_STEP = 110
const KID_ROW = 1.2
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
  levels: SceneLevel[]
  dials: IsoDial[]
}

interface Spot {
  x: number
  y: number
  r: number
}

interface DialPart {
  key: string
  name: string
  ticks: { key: string; label: string; value: RingValue }[]
  value?: RingValue
  inert?: boolean
}

function kidSpots(n: number): Spot[] {
  const cols = n <= 3 ? Math.max(1, n) : Math.ceil(Math.sqrt(n))
  const rows = Math.max(1, Math.ceil(n / cols))
  const step = Math.min(KID_STEP, 330 / cols)
  const rowStep = step * KID_ROW
  const r0 = Math.min(KID_R, step * 0.26)
  const reachU = ((Math.min(n, cols) - 1) / 2) * step
  const reachW = ((rows - 1) / 2) * rowStep
  const room = PLATE * 2 - r0 * Math.SQRT2 - 8
  const k = Math.min(1, room / Math.max(reachU + reachW, 1))
  return Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / cols)
    const inRow = row === rows - 1 ? n - row * cols : cols
    const u = ((i % cols) - (inRow - 1) / 2) * step * k
    const w = (row - (rows - 1) / 2) * rowStep * k
    return { x: (u + w) / 2, y: (w - u) / 2, r: r0 * Math.max(k, 0.6) }
  })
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
  spot: Spot
  name: string
  centerCaption: string
  hub: RingValue
  parts: DialPart[]
  rollup: (values: RingValue[]) => RingValue
  asOf: string | null
}): IsoDial {
  const { key, level, spot, name, centerCaption, hub, parts, rollup, asOf } = input
  return {
    key,
    level,
    name,
    asOf,
    cx: spot.x,
    cy: spot.y,
    r: spot.r,
    v: Math.max(0, Math.min(1, hub.v)),
    label: hub.label,
    tone: hub.tone,
    center: { value: hub.label, caption: centerCaption },
    segs: segsOf(parts, rollup),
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
  const dials: IsoDial[] = [dialOf({
    key: 'self',
    level: SELF_LEVEL,
    spot: { x: 0, y: 0, r: DIAL_R },
    name: selfName,
    centerCaption,
    hub: rollup(medics.map(m => soldierValue(m.id, null))),
    parts: selfParts,
    rollup,
    asOf: null,
  })]

  if (childClusters.length > 0) {
    levels.push({
      index: SUBORDINATE_LEVEL,
      id: 'subordinate',
      name: 'SUBORDINATE',
      caption: `${childClusters.length} ${childClusters.length === 1 ? 'UNIT' : 'UNITS'} · READ-ONLY`,
      readOnly: true,
    })
    const spots = kidSpots(childClusters.length)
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
      dials.push(dialOf({
        key: `child:${child.clinicId}`,
        level: SUBORDINATE_LEVEL,
        spot: spots[i],
        name: child.clinicName.toUpperCase(),
        centerCaption,
        hub: childValue(child),
        parts,
        rollup,
        asOf: publishedAt(child.summary?.computed_at),
      }))
    })
  }

  return { levels, dials }
}
