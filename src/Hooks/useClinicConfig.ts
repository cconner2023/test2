
import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { useInvalidation } from '../stores/useInvalidationStore'
import { useAuth } from './useAuth'
import type { CategoryColorMap } from '../Types/CalendarTypes'

export interface ClinicConfig {
  name: string | null
  categoryColors: CategoryColorMap
}

const EMPTY: ClinicConfig = {
  name: null,
  categoryColors: {},
}

const CLINIC_CONFIG_COLUMNS =
  'name, calendar_category_colors'

const snapshots = new Map<string, ClinicConfig>()
const inflight = new Map<string, Promise<ClinicConfig>>()

function fetchClinicConfig(clinicId: string, key: string): Promise<ClinicConfig> {
  const existing = inflight.get(key)
  if (existing) return existing

  const p = Promise.resolve(
    supabase
      .from('clinics')
      .select(CLINIC_CONFIG_COLUMNS)
      .eq('id', clinicId)
      .single()
  )
    .then(({ data, error }) => {
      inflight.delete(key)
      if (error || !data) {
        return EMPTY
      }
      const cfg: ClinicConfig = {
        name: (data.name as string) ?? null,
        categoryColors: (data.calendar_category_colors as CategoryColorMap) ?? {},
      }
      snapshots.set(key, cfg)
      const prefix = `${clinicId}::`
      for (const k of snapshots.keys()) {
        if (k !== key && k.startsWith(prefix)) snapshots.delete(k)
      }
      return cfg
    })
    .catch(() => {
      inflight.delete(key)
      return EMPTY
    })

  inflight.set(key, p)
  return p
}

export function useClinicConfig(targetClinicId?: string | null): ClinicConfig {
  const { clinicId: assignedClinicId } = useAuth()
  const clinicId = targetClinicId ?? assignedClinicId
  const clinicsGen = useInvalidation('clinics')
  const key = clinicId ? `${clinicId}::${clinicsGen}` : ''

  const [cfg, setCfg] = useState<ClinicConfig>(() => (key && snapshots.get(key)) || EMPTY)

  useEffect(() => {
    if (!clinicId) {
      setCfg(EMPTY)
      return
    }
    const cached = snapshots.get(key)
    if (cached) {
      setCfg(cached)
      return
    }
    let cancelled = false
    fetchClinicConfig(clinicId, key).then((next) => {
      if (!cancelled) setCfg(next)
    })
    return () => {
      cancelled = true
    }
  }, [clinicId, key])

  return cfg
}
