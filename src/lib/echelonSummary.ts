
export interface EchelonCategoryRow {
  area: string
  tasks: number
  passed: number
}

export interface EchelonActivityWeek {
  start: number
  evaluated: number
  ran: number
}

export interface EchelonSoldierReadiness {
  user_id: string
  readiness_pct: number
  overdue_count: number
  areas?: { area: string; passed: number }[]
  exempt?: boolean
}

export interface EchelonReadinessSummary {
  source_clinic_id: string
  parent_clinic_id: string
  readiness_pct: number
  coverage_gap_count: number
  medic_count: number
  encounters_today?: number
  soldiers?: EchelonSoldierReadiness[]
  categories?: EchelonCategoryRow[]
  activity?: EchelonActivityWeek[]
  computed_at: string
  received_at?: string
}

export function summaryValueKey(s: EchelonReadinessSummary): string {
  const soldiers = (s.soldiers ?? [])
    .map((r) => {
      const areas = (r.areas ?? []).map((a) => `${a.area}=${a.passed}`).sort().join('+')
      return `${r.user_id}:${r.readiness_pct}:${r.overdue_count}:${r.exempt ? 'x' : ''}:${areas}`
    })
    .sort()
    .join(',')
  const categories = (s.categories ?? [])
    .map((c) => `${c.area}=${c.passed}/${c.tasks}`)
    .sort()
    .join(',')
  const activity = (s.activity ?? [])
    .map((w) => `${w.start}=${w.evaluated}/${w.ran}`)
    .join(',')
  return [
    s.source_clinic_id,
    s.readiness_pct,
    s.coverage_gap_count,
    s.medic_count,
    s.encounters_today ?? 0,
    soldiers,
    categories,
    activity,
  ].join('|')
}
