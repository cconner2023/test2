import { HQ_SUB_CLUSTER_ID, formatMedicName } from '../../Settings/Supervisor/supervisorHelpers'
import type { ChildClinicCard } from '../../../Hooks/useEchelonSummaries'
import type { ClinicMedic } from '../../../Types/SupervisorTestTypes'

export const PAD_W = 100
export const PAD_H = 64
export const LEVEL_GAP = 56
export const BUILDING_TOP = 12
export const STEM_INSET = 0.14
export const STEM_SPREAD = 0.72
export const FOCUS_RECT_FRACTION = 0.4
export const FOCUS_CELLS = 2.2
export const FOCUS_SPAN_FRACTION = 0.18

export const SELF_LEVEL = 0
export const SUBORDINATE_LEVEL = -1

export interface SceneRect {
  x: number
  y: number
  w: number
  h: number
}

export interface SceneLevel {
  index: number
  id: string
  name: string
  caption: string
  readOnly: boolean
}

export interface SceneGroup extends SceneRect {
  id: string
  level: number
  name: string
  clinicId: string | null
  readOnly: boolean
  asOf: string | null
}

export interface SceneBuilding extends SceneRect {
  id: string
  level: number
  groupId: string
  name: string
  subClusterId: string | null
  clinicId: string | null
  memberCount: number
}

export interface SceneStem {
  id: string
  x: number
  y: number
  level: number
  buildingId: string
  refId: string
  clinicId: string | null
  label: string
  child: boolean
}

export interface EchelonScene {
  levels: SceneLevel[]
  groups: SceneGroup[]
  buildings: SceneBuilding[]
  stems: SceneStem[]
}

export interface ChildRosterRow {
  id: string
  name: string
}

export function packGrid(count: number, rect: SceneRect): { cols: number; rows: number } {
  const cols = Math.max(1, Math.round(Math.sqrt((count * rect.w) / Math.max(rect.h, 1))))
  return { cols, rows: Math.ceil(count / cols) }
}

export function stemCell(count: number, rect: SceneRect): { w: number; h: number } {
  if (count <= 0) return { w: rect.w * STEM_SPREAD, h: rect.h * STEM_SPREAD }
  const { cols, rows } = packGrid(count, rect)
  return { w: (rect.w * STEM_SPREAD) / cols, h: (rect.h * STEM_SPREAD) / rows }
}

export function stemWindow(count: number, rect: SceneRect): { w: number; h: number } {
  const cell = stemCell(count, rect)
  return {
    w: Math.min(rect.w * FOCUS_RECT_FRACTION, cell.w * FOCUS_CELLS, PAD_W * FOCUS_SPAN_FRACTION),
    h: Math.min(rect.h * FOCUS_RECT_FRACTION, cell.h * FOCUS_CELLS, PAD_H * FOCUS_SPAN_FRACTION),
  }
}

function gridRects(count: number, box: SceneRect, gap: number): SceneRect[] {
  if (count <= 0) return []
  const { cols, rows } = packGrid(count, box)
  const cellW = (box.w - gap * (cols + 1)) / cols
  const cellH = (box.h - gap * (rows + 1)) / rows
  const out: SceneRect[] = []
  for (let i = 0; i < count; i++) {
    const c = i % cols
    const r = Math.floor(i / cols)
    out.push({
      x: box.x + gap + c * (cellW + gap),
      y: box.y + gap + r * (cellH + gap),
      w: Math.max(cellW, 4),
      h: Math.max(cellH, 4),
    })
  }
  return out
}

function stemSpots(count: number, rect: SceneRect): [number, number][] {
  if (count <= 0) return []
  const { cols, rows } = packGrid(count, rect)
  const out: [number, number][] = []
  for (let i = 0; i < count; i++) {
    const c = i % cols
    const r = Math.floor(i / cols)
    out.push([
      rect.x + rect.w * (STEM_INSET + STEM_SPREAD * ((c + 0.5) / cols)),
      rect.y + rect.h * (STEM_INSET + STEM_SPREAD * ((r + 0.5) / rows)),
    ])
  }
  return out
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

export function buildEchelonScene(input: {
  clinicName: string
  medics: ClinicMedic[]
  subClusters: { id: string; name: string }[]
  childClusters: ChildClinicCard[]
  childRosters: Record<string, ChildRosterRow[]>
}): EchelonScene {
  const { clinicName, medics, subClusters, childClusters, childRosters } = input
  const knownIds = new Set(subClusters.map(s => s.id))

  const sections: { id: string; name: string; members: ClinicMedic[] }[] = []
  const hq = medics.filter(m => !m.subClusterId || !knownIds.has(m.subClusterId))
  sections.push({ id: HQ_SUB_CLUSTER_ID, name: 'HQ', members: hq })
  for (const sc of subClusters) {
    sections.push({ id: sc.id, name: sc.name, members: medics.filter(m => m.subClusterId === sc.id) })
  }

  const levels: SceneLevel[] = [
    {
      index: SELF_LEVEL,
      id: 'self',
      name: (clinicName || 'My Cluster').toUpperCase(),
      caption: `${medics.length} PERS · LIVE`,
      readOnly: false,
    },
  ]
  const groups: SceneGroup[] = []
  const buildings: SceneBuilding[] = []
  const stems: SceneStem[] = []

  const selfGroup: SceneGroup = {
    id: 'self',
    level: SELF_LEVEL,
    name: (clinicName || 'My Cluster').toUpperCase(),
    clinicId: null,
    readOnly: false,
    asOf: null,
    x: 3,
    y: 3,
    w: PAD_W - 6,
    h: PAD_H - 6,
  }
  groups.push(selfGroup)

  const sectionRects = gridRects(sections.length, selfGroup, 5)
  sections.forEach((section, i) => {
    const rect = sectionRects[i]
    const id = `sec:${section.id}`
    buildings.push({
      id,
      level: SELF_LEVEL,
      groupId: selfGroup.id,
      name: section.name.toUpperCase(),
      subClusterId: section.id,
      clinicId: null,
      memberCount: section.members.length,
      ...rect,
    })
    const spots = stemSpots(section.members.length, rect)
    section.members.forEach((medic, k) => {
      const [x, y] = spots[k]
      stems.push({
        id: `sol:${medic.id}`,
        x,
        y,
        level: SELF_LEVEL,
        buildingId: id,
        refId: medic.id,
        clinicId: null,
        label: formatMedicName(medic),
        child: false,
      })
    })
  })

  if (childClusters.length > 0) {
    levels.push({
      index: SUBORDINATE_LEVEL,
      id: 'subordinate',
      name: 'SUBORDINATE',
      caption: `${childClusters.length} ${childClusters.length === 1 ? 'UNIT' : 'UNITS'} · READ-ONLY`,
      readOnly: true,
    })

    const lane = gridRects(childClusters.length, { x: 2, y: 4, w: PAD_W - 4, h: PAD_H - 8 }, 4)
    childClusters.forEach((child, i) => {
      const rect = lane[i]
      const groupId = `child:${child.clinicId}`
      groups.push({
        id: groupId,
        level: SUBORDINATE_LEVEL,
        name: child.clinicName.toUpperCase(),
        clinicId: child.clinicId,
        readOnly: true,
        asOf: publishedAt(child.summary?.computed_at),
        ...rect,
      })
      const inner: SceneRect = {
        x: rect.x + rect.w * 0.16,
        y: rect.y + rect.h * 0.18,
        w: rect.w * 0.68,
        h: rect.h * 0.64,
      }
      const buildingId = `pub:${child.clinicId}`
      const published = child.summary?.soldiers ?? []
      buildings.push({
        id: buildingId,
        level: SUBORDINATE_LEVEL,
        groupId,
        name: 'PUBLISHED',
        subClusterId: null,
        clinicId: child.clinicId,
        memberCount: child.summary?.medic_count ?? child.medicCount,
        ...inner,
      })
      const roster = childRosters[child.clinicId] ?? []
      const nameById = new Map(roster.map(r => [r.id, r.name]))
      const spots = stemSpots(published.length, inner)
      published.forEach((row, k) => {
        const [x, y] = spots[k]
        stems.push({
          id: `child:${child.clinicId}:${row.user_id}`,
          x,
          y,
          level: SUBORDINATE_LEVEL,
          buildingId,
          refId: row.user_id,
          clinicId: child.clinicId,
          label: nameById.get(row.user_id) ?? 'Published soldier',
          child: true,
        })
      })
    })
  }

  return { levels, groups, buildings, stems }
}

export function levelZ(level: number, explode: number): number {
  return level * LEVEL_GAP * explode
}
