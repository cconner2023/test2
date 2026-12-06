import type { TC3Card, TriageCategory, EvacPriority } from '../Types/TC3Types'

export type TriageCode = 'I' | 'D' | 'M' | 'E'
export type EvacCode = 'U' | 'P' | 'R' | 'C'

export interface TriageOption {
  value: Exclude<TriageCategory, ''>
  code: TriageCode
  label: string
  evac: Exclude<EvacPriority, ''>
  description: string
}

export const TRIAGE_CATEGORIES: TriageOption[] = [
  { value: 'Immediate', code: 'I', label: 'Immediate', evac: 'Urgent', description: 'Life-threatening but survivable with immediate intervention' },
  { value: 'Delayed', code: 'D', label: 'Delayed', evac: 'Priority', description: 'Treatment can wait without risk to life, limb, or eyesight' },
  { value: 'Minor', code: 'M', label: 'Minor', evac: 'Convenience', description: 'Ambulatory, minimal care, often returned to duty' },
  { value: 'Expectant', code: 'E', label: 'Expectant', evac: 'Convenience', description: 'Survival unlikely against the resources on hand' },
]

export interface EvacOption {
  value: Exclude<EvacPriority, ''>
  code: EvacCode
  label: string
  description: string
}

export const EVAC_PRECEDENCES: EvacOption[] = [
  { value: 'Urgent', code: 'U', label: 'Urgent', description: 'Within 2 hours to save life, limb, or eyesight' },
  { value: 'Priority', code: 'P', label: 'Priority', description: 'Within 4 hours to prevent deterioration' },
  { value: 'Routine', code: 'R', label: 'Routine', description: 'Within 24 hours, no expected deterioration' },
  { value: 'Convenience', code: 'C', label: 'Convenience', description: 'Moved by medical vehicle as a matter of convenience' },
]

const TRIAGE_BY_VALUE = new Map(TRIAGE_CATEGORIES.map((t) => [t.value as TriageCategory, t]))
const TRIAGE_BY_CODE = new Map(TRIAGE_CATEGORIES.map((t) => [t.code as string, t]))
const EVAC_BY_VALUE = new Map(EVAC_PRECEDENCES.map((e) => [e.value as EvacPriority, e]))

export const triageDefaultEvac = (triage: TriageCategory): EvacPriority =>
  TRIAGE_BY_VALUE.get(triage)?.evac ?? ''

export const triageCode = (triage: TriageCategory): TriageCode | '' =>
  TRIAGE_BY_VALUE.get(triage)?.code ?? ''

export const triageFromCode = (code: string): TriageCategory =>
  TRIAGE_BY_CODE.get(code)?.value ?? ''

export const evacCode = (priority: EvacPriority): EvacCode | '' =>
  EVAC_BY_VALUE.get(priority)?.code ?? ''

export const TRIAGE_RANK: Record<string, number> = {
  Immediate: 0,
  Delayed: 10,
  Minor: 20,
  '': 30,
  Expectant: 40,
}

const EVAC_FALLBACK_RANK: Record<string, number> = {
  Urgent: 0,
  Priority: 10,
  Routine: 20,
  Convenience: 20,
  '': 30,
}

export const triageLadderRank = (card: TC3Card): number =>
  card.triage
    ? TRIAGE_RANK[card.triage] ?? 30
    : EVAC_FALLBACK_RANK[card.evacuation.priority] ?? 30

export function migrateCardTriage<T extends TC3Card>(card: T): T {
  if (typeof (card as { triage?: unknown }).triage === 'string') return card
  const legacy = card as T & { expectant?: boolean }
  const prio = card.evacuation?.priority
  const triage: TriageCategory = legacy.expectant
    ? 'Expectant'
    : prio === 'Urgent'
      ? 'Immediate'
      : prio === 'Priority'
        ? 'Delayed'
        : ''
  const next = { ...card, triage }
  delete (next as { expectant?: boolean }).expectant
  return next
}
