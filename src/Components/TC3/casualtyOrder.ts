import type { TC3Card, TriageCategory } from '../../Types/TC3Types'
import type { CardTint } from '@/Components/primitives/TintedCard'
import { evacCode, triageLadderRank } from '../../Utilities/tc3Triage'

export const bandOf = (card: TC3Card): TriageCategory => card.triage

export const triageRank = (card: TC3Card): number => triageLadderRank(card)

export const BAND_META: Record<string, { code: string; label: string; tint: CardTint }> = {
  Immediate: { code: 'I', label: 'Immediate', tint: { shell: 'bg-themered/30', foot: 'text-primary', accent: 'bg-themeredred' } },
  Delayed: { code: 'D', label: 'Delayed', tint: { shell: 'bg-themeyellow/30', foot: 'text-primary', accent: 'bg-amber-500' } },
  Minor: { code: 'M', label: 'Minor', tint: { shell: 'bg-themegreen/25', foot: 'text-primary', accent: 'bg-themegreen' } },
  Expectant: { code: 'E', label: 'Expectant', tint: { shell: 'bg-themeblue3/25', foot: 'text-primary', accent: 'bg-themeblue3' } },
  '': { code: '·', label: 'Untriaged', tint: { shell: 'bg-themegray1/30', foot: 'text-primary', accent: 'bg-themegray1' } },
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
    const evac = evacCode(c.evacuation.priority)
    const triagePart = `${arrival.get(c.id) ?? '?'}${meta.code}${counts[band]}`
    return {
      id: c.id,
      label: evac ? `${triagePart} · ${evac}` : triagePart,
    }
  })
}
