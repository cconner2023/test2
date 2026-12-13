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

export const DIAL_START = -Math.PI / 2
export const DIAL_INNER = 0.7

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

export function levelZ(level: number, explode: number): number {
  return level * LEVEL_GAP * explode
}
