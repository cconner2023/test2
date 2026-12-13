import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useInvalidation } from '../stores/useInvalidationStore'
import { createLogger } from '../Utilities/Logger'
import type { ClinicMedic } from '../Types/SupervisorTestTypes'

const logger = createLogger('ClinicLoans')

const LOANS_SELECT = `
        user_id,
        profile:profiles!profile_clinic_loans_user_id_fkey (
          id, first_name, last_name, middle_initial, rank, credential, roles, avatar_id, avatar_blob, avatar_ref, clinic_id,
          home_clinic:clinics!profiles_clinic_id_fkey ( name )
        )
      `

const snapshots = new Map<string, ClinicMedic[]>()
const inflight = new Map<string, Promise<ClinicMedic[]>>()

function fetchLoans(clinicId: string, key: string): Promise<ClinicMedic[]> {
  const existing = inflight.get(key)
  if (existing) return existing

  const p = Promise.resolve(
    supabase
      .from('profile_clinic_loans')
      .select(LOANS_SELECT)
      .eq('clinic_id', clinicId)
  )
    .then(({ data, error }) => {
      inflight.delete(key)
      if (error) {
        logger.warn('useClinicLoans fetch failed:', error.message)
        return [] as ClinicMedic[]
      }
      const rows = (data ?? []) as Array<{ profile: Record<string, unknown> | null }>
      const mapped: ClinicMedic[] = rows
        .map((r) => r.profile)
        .filter((pr): pr is Record<string, unknown> => !!pr)
        .map((pr) => ({
          id: pr.id as string,
          firstName: (pr.first_name as string) ?? '',
          lastName: (pr.last_name as string) ?? '',
          middleInitial: (pr.middle_initial as string) ?? '',
          rank: (pr.rank as string) ?? '',
          credential: (pr.credential as string) ?? '',
          avatarId: (pr.avatar_id as string) ?? null,
          avatarBlob: ((pr.avatar_ref ?? pr.avatar_blob) as ClinicMedic['avatarBlob']) ?? null,
          roles: (pr.roles as string[]) ?? [],
          clinicId: (pr.clinic_id as string) ?? undefined,
          clinicName: (pr.home_clinic as { name?: string } | null)?.name ?? undefined,
          isLoanedIn: true,
        }))
      snapshots.set(key, mapped)
      const prefix = `${clinicId}::`
      for (const k of snapshots.keys()) {
        if (k !== key && k.startsWith(prefix)) snapshots.delete(k)
      }
      return mapped
    })
    .catch(() => {
      inflight.delete(key)
      return [] as ClinicMedic[]
    })

  inflight.set(key, p)
  return p
}

export function useClinicLoans(clinicId: string | null) {
  const usersGen = useInvalidation('users')
  const key = clinicId ? `${clinicId}::${usersGen}` : ''
  const [medics, setMedics] = useState<ClinicMedic[]>(() => (key && snapshots.get(key)) || [])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!clinicId) {
      setMedics([])
      setLoading(false)
      return
    }
    const cached = snapshots.get(key)
    if (cached) {
      setMedics(cached)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    fetchLoans(clinicId, key).then((rows) => {
      if (cancelled) return
      setMedics(rows)
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [clinicId, key])

  return { medics, loading }
}
