import { useEffect, useMemo, useState } from 'react'
import { fetchChildClinics, type ChildClinicRow } from '../lib/echelonService'
import { getEchelonSummaries } from '../lib/offlineDb'
import { useInvalidation } from '../stores/useInvalidationStore'
import type { EchelonReadinessSummary } from '../lib/echelonSummary'

export interface ChildClinicCard {
  clinicId: string
  clinicName: string
  medicCount: number
  summary: EchelonReadinessSummary | null
}

export function useEchelonSummaries(
  clinicId: string | null,
  isSupervisor: boolean,
): { cards: ChildClinicCard[]; loading: boolean } {
  const [children, setChildren] = useState<ChildClinicRow[]>([])
  const [summaries, setSummaries] = useState<Record<string, EchelonReadinessSummary>>({})
  const [loading, setLoading] = useState(false)
  const echelonGen = useInvalidation('echelon')

  useEffect(() => {
    if (!clinicId || !isSupervisor) {
      setChildren([])
      setSummaries({})
      return
    }
    let cancelled = false
    setLoading(true)
    ;(async () => {
      const rows = await fetchChildClinics(clinicId)
      if (cancelled) return
      setChildren(rows)
      const sums = await getEchelonSummaries(rows.map((r) => r.id))
      if (cancelled) return
      setSummaries(Object.fromEntries(sums.map((s) => [s.source_clinic_id, s])))
    })().finally(() => {
      if (!cancelled) setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [clinicId, isSupervisor, echelonGen])

  const cards = useMemo<ChildClinicCard[]>(
    () =>
      children.map((c) => ({
        clinicId: c.id,
        clinicName: c.name,
        medicCount: c.medic_count,
        summary: summaries[c.id] ?? null,
      })),
    [children, summaries],
  )

  return { cards, loading }
}
