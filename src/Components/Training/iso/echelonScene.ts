import { HQ_SUB_CLUSTER_ID, formatMedicName } from '../../Settings/Supervisor/supervisorHelpers'
import type { ChildClinicCard } from '../../../Hooks/useEchelonSummaries'
import type { ClinicMedic } from '../../../Types/SupervisorTestTypes'

export const PAD_W = 100
export const PAD_H = 64
export const LEVEL_GAP = 56
export const STEM_INSET = 0.14
export const STEM_SPREAD = 0.72
export const FOCUS_RECT_FRACTION = 0.4
export const FOCUS_CELLS = 2.2
export const FOCUS_SPAN_FRACTION = 0.18
export const USER_CELL = 11
export const ROOM_GAP = 2.5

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

function boxFor(area: number): SceneRect {
  const aspect = PAD_W / PAD_H
  let w = Math.sqrt(Math.max(area, USER_CELL * USER_CELL) * aspect)
  let h = w / aspect
  const k = Math.min(1, (PAD_W - 6) / w, (PAD_H - 6) / h)
  w *= k
  h *= k
  return { x: (PAD_W - w) / 2, y: (PAD_H - h) / 2, w, h }
}

function worstAspect(areas: number[], length: number): number {
  let sum = 0
  for (const a of areas) sum += a
  const thick = sum / length
  if (thick <= 0) return Infinity
  let worst = 1
  for (const a of areas) {
    const ext = a / thick
    if (ext <= 0) return Infinity
    worst = Math.max(worst, thick / ext, ext / thick)
  }
  return worst
}

function treemap(tiles: { id: string; weight: number }[], box: SceneRect): Map<string, SceneRect> {
  const out = new Map<string, SceneRect>()
  let total = 0
  for (const t of tiles) total += t.weight
  if (tiles.length === 0 || total <= 0) return out
  const scale = (box.w * box.h) / total
  const queue = [...tiles].sort((a, b) => b.weight - a.weight).map(t => ({ id: t.id, area: t.weight * scale }))
  let x = box.x
  let y = box.y
  let w = box.w
  let h = box.h
  let i = 0
  while (i < queue.length) {
    const vertical = w >= h
    const length = Math.max(vertical ? h : w, 0.001)
    const row = [queue[i]]
    i += 1
    while (i < queue.length) {
      const now = worstAspect(row.map(r => r.area), length)
      const next = worstAspect([...row.map(r => r.area), queue[i].area], length)
      if (next > now) break
      row.push(queue[i])
      i += 1
    }
    let rowArea = 0
    for (const r of row) rowArea += r.area
    const thick = Math.min(rowArea / length, vertical ? w : h)
    let along = 0
    for (const r of row) {
      const ext = (r.area / Math.max(rowArea, 1e-6)) * length
      out.set(
        r.id,
        vertical
          ? { x, y: y + along, w: thick, h: ext }
          : { x: x + along, y, w: ext, h: thick },
      )
      along += ext
    }
    if (vertical) { x += thick; w -= thick } else { y += thick; h -= thick }
    if (w <= 0.001 || h <= 0.001) break
  }
  return out
}

function inset(rect: SceneRect, by: number): SceneRect {
  const dx = Math.min(by, rect.w / 3)
  const dy = Math.min(by, rect.h / 3)
  return { x: rect.x + dx, y: rect.y + dy, w: rect.w - 2 * dx, h: rect.h - 2 * dy }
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

  const allSections: { id: string; name: string; members: ClinicMedic[] }[] = []
  const hq = medics.filter(m => !m.subClusterId || !knownIds.has(m.subClusterId))
  allSections.push({ id: HQ_SUB_CLUSTER_ID, name: 'HQ', members: hq })
  for (const sc of subClusters) {
    allSections.push({ id: sc.id, name: sc.name, members: medics.filter(m => m.subClusterId === sc.id) })
  }
  const sections = allSections.filter(sc => sc.members.length > 0)

  const levels: SceneLevel[] = [
    {
      index: SELF_LEVEL,
      id: 'self',
      name: (clinicName || 'My Cluster').toUpperCase(),
      caption: `${medics.length} PERS`,
      readOnly: false,
    },
  ]
  const groups: SceneGroup[] = []
  const buildings: SceneBuilding[] = []
  const stems: SceneStem[] = []

  const selfBox = medics.length > 0
    ? boxFor(medics.length * USER_CELL * USER_CELL)
    : { x: 3, y: 3, w: PAD_W - 6, h: PAD_H - 6 }
  const selfGroup: SceneGroup = {
    id: 'self',
    level: SELF_LEVEL,
    name: (clinicName || 'My Cluster').toUpperCase(),
    clinicId: null,
    readOnly: false,
    asOf: null,
    ...selfBox,
  }
  groups.push(selfGroup)

  const sectionRects = treemap(sections.map(sc => ({ id: sc.id, weight: sc.members.length })), selfBox)
  sections.forEach(section => {
    const tile = sectionRects.get(section.id)
    if (!tile) return
    const rect = inset(tile, ROOM_GAP / 2)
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

    const childCount = (child: ChildClinicCard) => Math.max(1, child.summary?.medic_count ?? child.medicCount ?? 0)
    let childUsers = 0
    for (const child of childClusters) childUsers += childCount(child)
    const laneBox = boxFor(childUsers * USER_CELL * USER_CELL)
    const lane = treemap(childClusters.map(c => ({ id: c.clinicId, weight: childCount(c) })), laneBox)
    childClusters.forEach(child => {
      const tile = lane.get(child.clinicId)
      if (!tile) return
      const rect = inset(tile, ROOM_GAP / 2)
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
        name: '',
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
