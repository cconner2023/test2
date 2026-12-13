import { ROOT_LOCATION_NAME } from '../../Types/PropertyTypes'
import type { LocalPropertyLocation } from '../../Types/PropertyTypes'

export function getLevels(
  locations: LocalPropertyLocation[],
  containerId: string,
): LocalPropertyLocation[] {
  return locations
    .filter((l) => l.parent_id === containerId && l.kind === 'level')
    .sort((a, b) => (a.ordinal ?? 0) - (b.ordinal ?? 0))
}

function descendantIds(parentId: string, locations: LocalPropertyLocation[]): string[] {
  const out: string[] = []
  const children = locations.filter((l) => l.parent_id === parentId)
  for (const c of children) {
    out.push(c.id, ...descendantIds(c.id, locations))
  }
  return out
}

export function collectSuppressedIds(
  locations: LocalPropertyLocation[],
  rootLocationId: string | null,
  explodeContainerId: string | null,
  selectedZoneId: string | null,
  surfacedLevelId: string | null,
): Set<string> {
  const suppressed = new Set<string>()
  if (!rootLocationId) return suppressed

  const pathLevels = new Set<string>()
  let cur: string | null = selectedZoneId
  let guard = 0
  while (cur && guard++ < 64) {
    const loc = locations.find((l) => l.id === cur)
    if (!loc) break
    if (loc.kind === 'level') pathLevels.add(loc.id)
    cur = loc.parent_id ?? null
  }

  const byContainer = new Map<string, LocalPropertyLocation[]>()
  for (const l of locations) {
    if (l.kind !== 'level' || !l.parent_id) continue
    const arr = byContainer.get(l.parent_id) ?? []
    arr.push(l)
    byContainer.set(l.parent_id, arr)
  }

  for (const [containerId, levels] of byContainer) {
    if (containerId === explodeContainerId) {
      for (const lvl of levels) {
        if (lvl.id === surfacedLevelId) continue
        for (const d of descendantIds(lvl.id, locations)) suppressed.add(d)
      }
      continue
    }
    const active = levels.find((l) => pathLevels.has(l.id))?.id ?? null
    for (const lvl of levels) {
      if (lvl.id === active) continue
      suppressed.add(lvl.id)
      for (const d of descendantIds(lvl.id, locations)) suppressed.add(d)
    }
  }
  return suppressed
}

export interface ExplodeRect {
  x: number
  y: number
  width: number
  height: number
  z: number
}

const EXPLODE_STEP_X = 0.24
const EXPLODE_STEP_Y = 0.24

export function computeExplodeOffsets(
  levels: LocalPropertyLocation[],
  surfacedId?: string | null,
): Map<string, ExplodeRect> {
  const map = new Map<string, ExplodeRect>()
  const sorted = [...levels].sort((a, b) => (a.ordinal ?? 0) - (b.ordinal ?? 0))

  sorted.forEach((lvl, j) => {
    const step = j + 1
    map.set(lvl.id, {
      x: step * EXPLODE_STEP_X,
      y: -step * EXPLODE_STEP_Y,
      width: 1,
      height: 1,
      z: lvl.id === surfacedId ? sorted.length : j,
    })
  })
  return map
}

export function nextFloorOrdinal(levels: LocalPropertyLocation[]): number {
  if (levels.length === 0) return 2
  const max = Math.max(...levels.map((l) => l.ordinal ?? 0))
  return max + 1
}

export function isStructuralZone(loc: LocalPropertyLocation | undefined): loc is LocalPropertyLocation {
  return !!loc && loc.name !== ROOT_LOCATION_NAME && !loc.holder_user_id && loc.kind !== 'level'
}
