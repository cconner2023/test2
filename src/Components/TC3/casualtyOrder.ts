import type { TC3Card } from '../../Types/TC3Types'
import type { CardTint } from '@/Components/primitives/TintedCard'

export const bandOf = (card: TC3Card): string =>
  card.expectant ? 'E' : card.evacuation.priority

const BAND_RANK: Record<string, number> = { Urgent: 0, Priority: 1, Routine: 2, '': 3, E: 4 }

export const triageRank = (card: TC3Card): number => BAND_RANK[bandOf(card)] ?? 3

export const BAND_META: Record<string, { code: string; color: string; label: string; tint: CardTint }> = {
  Urgent: { code: 'U', color: 'bg-themeredred', label: 'Urgent', tint: { shell: 'bg-themered/30', foot: 'text-primary', accent: 'bg-themeredred' } },
  Priority: { code: 'P', color: 'bg-amber-500', label: 'Priority', tint: { shell: 'bg-themeyellow/30', foot: 'text-primary', accent: 'bg-amber-500' } },
  Routine: { code: 'R', color: 'bg-themegreen', label: 'Routine', tint: { shell: 'bg-themegreen/25', foot: 'text-primary', accent: 'bg-themegreen' } },
  E: { code: 'E', color: 'bg-neutral-800', label: 'Expectant', tint: { shell: 'bg-neutral-800/25', foot: 'text-primary', accent: 'bg-neutral-800' } },
  '': { code: '·', color: 'bg-tertiary/40', label: 'Untriaged', tint: { shell: 'bg-themegray1/30', foot: 'text-primary', accent: 'bg-themegray1' } },
}

export function orderByPriority<T extends { card: TC3Card }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const r = triageRank(a.card) - triageRank(b.card)
    return r !== 0 ? r : a.card.createdAt.localeCompare(b.card.createdAt)
  })
}

export interface CasualtyStop {
  id: string
  label: string
  colorClass: string
}

export function arrivalNumbers(cards: TC3Card[]): Map<string, number> {
  const byArrival = [...cards].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  return new Map(byArrival.map((c, i) => [c.id, i + 1]))
}

export function buildCasualtyStops(ordered: TC3Card[]): CasualtyStop[] {
  const arrival = arrivalNumbers(ordered)
  const counts: Record<string, number> = {}
  return ordered.map((c) => {
    const band = bandOf(c)
    const meta = BAND_META[band] ?? BAND_META['']
    counts[band] = (counts[band] ?? 0) + 1
    return {
      id: c.id,
      label: `${arrival.get(c.id) ?? '?'}${meta.code}${counts[band]}`,
      colorClass: meta.color,
    }
  })
}
