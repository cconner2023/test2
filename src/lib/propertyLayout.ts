import type { LocationTag, PropertyLocation, PropertyItem, ZoneRect } from '../Types/PropertyTypes'
import { ROOT_LOCATION_NAME } from '../Types/PropertyTypes'
import { RESERVED_BAND_Y_START } from './propertyGeometry'

export const ROOT_W_CM = 2000
export const ROOT_D_CM = 920

export const ITEM_SLOT_COLS = 4
export const ITEM_SLOT_ROW_PITCH = 0.2

type Loc = Pick<PropertyLocation, 'id' | 'name' | 'parent_id' | 'clinic_id' | 'created_at'> & Partial<PropertyLocation>
type Item = Pick<PropertyItem, 'id' | 'name' | 'location_id'> & Partial<PropertyItem>

export interface CmRect { px_cm: number; py_cm: number; w_cm: number; d_cm: number }

export const LOCATION_LAYOUT_FIELDS = [
  'px_cm', 'py_cm', 'w_cm', 'd_cm', 'h_cm', 'elev_cm', 'yaw_deg', 'shape', 'placed', 'layout_at',
] as const

export const ITEM_LAYOUT_FIELDS = ['pin_x_cm', 'pin_y_cm', 'slot_index', 'placed', 'layout_at'] as const

export function isRootLocation(loc: Pick<PropertyLocation, 'name' | 'parent_id'>): boolean {
  return loc.name === ROOT_LOCATION_NAME && (loc.parent_id ?? null) === null
}

export function findRoot<T extends Loc>(locs: T[], clinicId?: string): T | undefined {
  return locs.find((l) => isRootLocation(l) && (!clinicId || l.clinic_id === clinicId))
}

export function canvasIdOf(loc: Loc, rootId: string | null): string | null {
  if (isRootLocation(loc)) return null
  return loc.parent_id ?? rootId
}

export function isPlaced(loc: Partial<PropertyLocation>): boolean {
  return loc.px_cm != null && loc.py_cm != null && (loc.w_cm ?? 0) > 0 && (loc.d_cm ?? 0) > 0
}

export function isReservedZone(loc: Partial<PropertyLocation>): boolean {
  return loc.holder_user_id != null || !!loc.is_turn_in_zone
}

export function canvasSize(canvas: Partial<PropertyLocation> | undefined): { w: number; d: number } {
  if (canvas && (canvas.w_cm ?? 0) > 0 && (canvas.d_cm ?? 0) > 0) return { w: canvas.w_cm!, d: canvas.d_cm! }
  return { w: ROOT_W_CM, d: ROOT_D_CM }
}

function layoutTime(v: string | null | undefined): number {
  if (!v) return -Infinity
  const t = Date.parse(v)
  return Number.isNaN(t) ? -Infinity : t
}

function keepNewerLayout<T extends Record<string, unknown>>(existing: T | undefined, incoming: T, fields: readonly string[]): T {
  if (!existing) return incoming
  const ex = layoutTime(existing.layout_at as string | null | undefined)
  if (ex === -Infinity) return incoming
  const inc = layoutTime(incoming.layout_at as string | null | undefined)
  if (inc >= ex) return incoming
  const out: Record<string, unknown> = { ...incoming }
  for (const f of fields) out[f] = existing[f]
  return out as T
}

export function mergeLocationLayout<T extends Partial<PropertyLocation>>(existing: T | undefined, incoming: T): T {
  return keepNewerLayout(existing as Record<string, unknown> | undefined, incoming as Record<string, unknown>, LOCATION_LAYOUT_FIELDS) as T
}

export function mergeItemLayout<T extends Partial<PropertyItem>>(existing: T | undefined, incoming: T): T {
  return keepNewerLayout(existing as Record<string, unknown> | undefined, incoming as Record<string, unknown>, ITEM_LAYOUT_FIELDS) as T
}

export function geometryTagId(targetId: string): string {
  return `geo-${targetId}`
}

export function tagFromLocation(loc: Loc, canvasId: string, canvas: Partial<PropertyLocation> | undefined): LocationTag | null {
  if (!isPlaced(loc)) return null
  const { w, d } = canvasSize(canvas)
  const width = loc.w_cm! / w
  const height = loc.d_cm! / d
  return {
    id: geometryTagId(loc.id),
    location_id: canvasId,
    target_type: 'location',
    target_id: loc.id,
    x: loc.px_cm! / w - width / 2,
    y: loc.py_cm! / d - height / 2,
    width,
    height,
    label: loc.name,
    rects: loc.shape ?? null,
  }
}

export function tagFromItem(item: Item, canvas: Partial<PropertyLocation> | undefined): LocationTag | null {
  if (item.pin_x_cm == null || item.pin_y_cm == null || !item.location_id) return null
  const { w, d } = canvasSize(canvas)
  return {
    id: geometryTagId(item.id),
    location_id: item.location_id,
    target_type: 'item',
    target_id: item.id,
    x: item.pin_x_cm / w,
    y: item.pin_y_cm / d,
    width: null,
    height: null,
    label: item.name,
  }
}

export function buildCanvasTags(locs: Loc[], items: Item[], rootId: string | null): Map<string, LocationTag[]> {
  const computed = placeUnplacedLocations(locs, rootId)
  const byId = new Map(locs.map((l) => {
    const g = computed.get(l.id)
    return [l.id, g ? { ...l, ...g } : l] as [string, Loc]
  }))
  const out = new Map<string, LocationTag[]>()
  const push = (canvasId: string, tag: LocationTag) => {
    const list = out.get(canvasId)
    if (list) list.push(tag)
    else out.set(canvasId, [tag])
  }
  for (const loc of locs) {
    if (loc.deleted_at) continue
    const canvasId = canvasIdOf(loc, rootId)
    if (!canvasId) continue
    const g = computed.get(loc.id)
    const tag = tagFromLocation(g ? { ...loc, ...g } : loc, canvasId, byId.get(canvasId))
    if (tag) push(canvasId, g ? { ...tag, id: calcTagId(loc.id) } : tag)
  }
  for (const item of items) {
    if (item.deleted_at || !item.location_id) continue
    const tag = tagFromItem(item, byId.get(item.location_id))
    if (tag) push(item.location_id, tag)
  }
  return out
}

export function cmFromTag(tag: Pick<LocationTag, 'x' | 'y' | 'width' | 'height'>, canvas: Partial<PropertyLocation> | undefined): CmRect {
  const { w, d } = canvasSize(canvas)
  const tw = tag.width ?? 0
  const th = tag.height ?? 0
  return {
    px_cm: Math.round((tag.x + tw / 2) * w),
    py_cm: Math.round((tag.y + th / 2) * d),
    w_cm: Math.max(1, Math.round(tw * w)),
    d_cm: Math.max(1, Math.round(th * d)),
  }
}

export function pinFromTag(tag: Pick<LocationTag, 'x' | 'y'>, canvas: Partial<PropertyLocation> | undefined): { pin_x_cm: number; pin_y_cm: number } {
  const { w, d } = canvasSize(canvas)
  return { pin_x_cm: Math.round(tag.x * w), pin_y_cm: Math.round(tag.y * d) }
}

export function sameShape(a: ZoneRect[] | null | undefined, b: ZoneRect[] | null | undefined): boolean {
  if (!a?.length && !b?.length) return true
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
}

function stableOrder<T extends { id: string; created_at?: string | null }>(a: T, b: T): number {
  const ta = a.created_at ?? ''
  const tb = b.created_at ?? ''
  if (ta !== tb) return ta < tb ? -1 : 1
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

export interface FracRect { x: number; y: number; width: number; height: number }

function overlaps(a: FracRect, b: FracRect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

function gridCells(n: number, yMax: number): FracRect[] {
  const PAD = 0.06
  const GAP = 0.12
  const cellW = (1 - PAD * 2) / n
  const cellH = (yMax - PAD * 2) / n
  const cells: FracRect[] = []
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      cells.push({
        x: PAD + c * cellW + (cellW * GAP) / 2,
        y: PAD + r * cellH + (cellH * GAP) / 2,
        width: cellW * (1 - GAP),
        height: cellH * (1 - GAP),
      })
    }
  }
  return cells
}

export function nextFreeCell(occupied: FracRect[], avoidReservedBand: boolean): FracRect {
  const yMax = avoidReservedBand ? RESERVED_BAND_Y_START : 1
  let last: FracRect | null = null
  for (let n = 3; n <= 10; n++) {
    for (const cell of gridCells(n, yMax)) {
      last = cell
      if (!occupied.some((o) => overlaps(cell, o))) return cell
    }
  }
  return last!
}

export function rehomeGeometry<T extends Loc>(locId: string, locs: T[], rootId: string | null): CmRect | null {
  const byId = new Map(locs.map((l) => [l.id, l]))
  const loc = byId.get(locId)
  if (!loc) return null
  const canvasId = canvasIdOf(loc, rootId)
  if (!canvasId) return null
  const canvas = byId.get(canvasId)
  const { w, d } = canvasSize(canvas)
  if (loc.kind === 'level') {
    return { px_cm: Math.round(w / 2), py_cm: Math.round(d / 2), w_cm: w, d_cm: d }
  }
  const occupied: FracRect[] = []
  for (const sib of locs) {
    if (sib.id === locId || sib.deleted_at || sib.kind === 'level') continue
    if (canvasIdOf(sib, rootId) !== canvasId) continue
    if (!isPlaced(sib)) continue
    const t = tagFromLocation(sib, canvasId, canvas)
    if (t) occupied.push({ x: t.x, y: t.y, width: t.width ?? 0, height: t.height ?? 0 })
  }
  const cellCm = cmFromTag(nextFreeCell(occupied, canvasId === rootId), canvas)
  if (!isPlaced(loc)) return cellCm
  const scale = Math.min(1, w / loc.w_cm!, d / loc.d_cm!)
  const w_cm = Math.max(1, Math.round(loc.w_cm! * scale))
  const d_cm = Math.max(1, Math.round(loc.d_cm! * scale))
  return {
    px_cm: Math.round(Math.min(Math.max(cellCm.px_cm, w_cm / 2), Math.max(w_cm / 2, w - w_cm / 2))),
    py_cm: Math.round(Math.min(Math.max(cellCm.py_cm, d_cm / 2), Math.max(d_cm / 2, d - d_cm / 2))),
    w_cm,
    d_cm,
  }
}

export function nextLevelOrdinal<T extends Loc>(locs: T[], containerId: string, excludeId?: string): number {
  let max = 0
  let found = false
  for (const l of locs) {
    if (l.id === excludeId || l.deleted_at) continue
    if (l.kind !== 'level' || l.parent_id !== containerId) continue
    found = true
    max = Math.max(max, l.ordinal ?? 0)
  }
  return found ? max + 1 : 1
}

export function placeUnplacedLocations<T extends Loc>(locs: T[], rootId: string | null): Map<string, CmRect> {
  const placed = new Map<string, CmRect>()
  if (!rootId) return placed
  const byId = new Map(locs.map((l) => [l.id, l]))
  const sizeOf = (id: string): Partial<PropertyLocation> | undefined => {
    const p = placed.get(id)
    const l = byId.get(id)
    return p ? { ...l, ...p } : l
  }
  const ready = (id: string) => id === rootId || isPlaced(byId.get(id) ?? {}) || placed.has(id)
  const pending = locs
    .filter((l) => !l.deleted_at && !isRootLocation(l) && !isReservedZone(l) && !isPlaced(l))
    .sort(stableOrder)
  let progress = true
  while (pending.length > 0 && progress) {
    progress = false
    for (let i = 0; i < pending.length; i++) {
      const loc = pending[i]
      const canvasId = canvasIdOf(loc, rootId)
      if (!canvasId || !byId.has(canvasId) || !ready(canvasId)) continue
      const canvas = sizeOf(canvasId)
      const { w, d } = canvasSize(canvas)
      if (loc.kind === 'level') {
        placed.set(loc.id, { px_cm: Math.round(w / 2), py_cm: Math.round(d / 2), w_cm: w, d_cm: d })
      } else {
        const occupied: FracRect[] = []
        for (const sib of locs) {
          if (sib.id === loc.id || sib.deleted_at || sib.kind === 'level') continue
          if (canvasIdOf(sib, rootId) !== canvasId) continue
          const g = placed.get(sib.id) ?? (isPlaced(sib) ? sib as unknown as CmRect : null)
          if (!g) continue
          const t = tagFromLocation({ ...sib, ...g }, canvasId, canvas)
          if (t) occupied.push({ x: t.x, y: t.y, width: t.width ?? 0, height: t.height ?? 0 })
        }
        const cell = nextFreeCell(occupied, canvasId === rootId)
        placed.set(loc.id, cmFromTag(cell, canvas))
      }
      pending.splice(i, 1)
      i--
      progress = true
    }
  }
  return placed
}

export const ITEM_SLOT_ROWS = Math.round(1 / ITEM_SLOT_ROW_PITCH)

export function slotPinFraction(slot: number): { x: number; y: number } {
  return {
    x: ((slot % ITEM_SLOT_COLS) + 0.5) / ITEM_SLOT_COLS,
    y: (Math.floor(slot / ITEM_SLOT_COLS) + 0.5) / ITEM_SLOT_ROWS,
  }
}

export function effectiveSlots<T extends Item & { created_at?: string | null }>(items: T[]): Map<string, number> {
  const out = new Map<string, number>()
  const byLoc = new Map<string, T[]>()
  for (const it of items) {
    if (it.deleted_at || !it.location_id) continue
    const list = byLoc.get(it.location_id)
    if (list) list.push(it)
    else byLoc.set(it.location_id, [it])
  }
  for (const list of byLoc.values()) {
    const used = new Set<number>()
    const pending: T[] = []
    for (const it of [...list].sort(stableOrder)) {
      if (it.slot_index != null && !used.has(it.slot_index)) {
        used.add(it.slot_index)
        out.set(it.id, it.slot_index)
      } else {
        pending.push(it)
      }
    }
    let next = 0
    for (const it of pending) {
      while (used.has(next)) next++
      used.add(next)
      out.set(it.id, next)
    }
  }
  return out
}

export function lowestFreeSlot(items: Array<Item & { created_at?: string | null }>, locationId: string, excludeId?: string): number {
  const inLoc = items.filter((i) => i.location_id === locationId && i.id !== excludeId && !i.deleted_at)
  const used = new Set(effectiveSlots(inLoc).values())
  let n = 0
  while (used.has(n)) n++
  return n
}

export function nextLayoutAt(existing?: string | null): string {
  const now = Date.now()
  const prev = layoutTime(existing)
  return new Date(prev === -Infinity ? now : Math.max(now, prev + 1)).toISOString()
}

export const CALC_TAG_PREFIX = 'calc-'

export function calcTagId(targetId: string): string {
  return `${CALC_TAG_PREFIX}${targetId}`
}

export function isCalcTag(tag: Pick<LocationTag, 'id'>): boolean {
  return tag.id.startsWith(CALC_TAG_PREFIX)
}

export function sameCm(a: CmRect, b: CmRect): boolean {
  return a.px_cm === b.px_cm && a.py_cm === b.py_cm && a.w_cm === b.w_cm && a.d_cm === b.d_cm
}
