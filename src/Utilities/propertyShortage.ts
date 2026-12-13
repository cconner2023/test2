import type { LocalPropertyItem } from '../Types/PropertyTypes'
import { authorizedBaseUnits, lineKeyOf } from './propertyAuthorized'

export interface ShortageLine {
  itemId: string
  authorized: number
  short: number
}

export interface ShortageReport {
  lines: ShortageLine[]
  trackedCount: number
}


function authBase(it: { quantity_authorized: number | null; pack_size: number | null }): number {
  return authorizedBaseUnits(it.quantity_authorized, it.pack_size)
}

export function computeShortages(
  items: LocalPropertyItem[],
  stagedTurnInIds: Set<string> = new Set(),
): ShortageReport {
  const live = items.filter((it) => !it.deleted_at && !it.turned_in_at)
  const tracked = live.filter((it) => it.quantity_authorized != null)
  const onHandOf = (it: LocalPropertyItem) => (stagedTurnInIds.has(it.id) ? 0 : it.quantity)

  type LineAgg = { rep: LocalPropertyItem; authorized: number; onHand: number }
  const lineAgg = new Map<string, LineAgg>()
  const ensureLine = (it: LocalPropertyItem): LineAgg => {
    const k = lineKeyOf(it)
    let a = lineAgg.get(k)
    if (!a) {
      a = { rep: it, authorized: 0, onHand: 0 }
      lineAgg.set(k, a)
    }
    return a
  }
  for (const it of live) ensureLine(it).onHand += onHandOf(it)
  for (const it of tracked) {
    const a = ensureLine(it)
    a.authorized += authBase(it)
    a.rep = it
  }

  const lines: ShortageLine[] = []
  for (const a of lineAgg.values()) {
    if (a.authorized <= 0) continue
    const short = Math.max(0, a.authorized - a.onHand)
    if (short <= 0) continue
    lines.push({ itemId: a.rep.id, authorized: a.authorized, short })
  }
  lines.sort((a, b) => b.short - a.short)

  return { lines, trackedCount: tracked.length }
}
