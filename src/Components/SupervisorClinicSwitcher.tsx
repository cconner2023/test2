
import { useShallow } from 'zustand/react/shallow'
import { clusterLabel, useClusterDirectoryVersion } from '../Utilities/clusterLabel'
import { Check } from 'lucide-react'
import { useAuth } from '../Hooks/useAuth'
import { useCalendarStore } from '../stores/useCalendarStore'

export interface ClinicOption {
  id: string
  name: string
}

function useSupervisorContextOptions(): ClinicOption[] | null {
  const { profile, clinicId, surrogateClinicIds } = useAuth()
  useClusterDirectoryVersion()
  if (!clinicId || surrogateClinicIds.length === 0) return null
  const loans = profile.surrogateClinics ?? []
  return [
    { id: clinicId, name: clusterLabel(clinicId, profile.clinicName) || 'Assigned' },
    ...surrogateClinicIds.map((id) => ({
      id,
      name: clusterLabel(id, loans.find((c) => c.id === id)?.name) || 'Surrogate',
    })),
  ]
}

export function SupervisorClinicFilterPanel({ divider = true }: { divider?: boolean } = {}) {
  const options = useSupervisorContextOptions()
  const { supervisingClinicId, setSupervisingClinic } = useAuth()
  if (!options) return null

  return (
    <div className="flex flex-col min-h-0">
      <div className={`shrink-0 px-4 py-3 ${divider ? 'border-t border-primary/10' : ''}`}>
        <p className="text-[9pt] font-semibold text-secondary uppercase tracking-wider">Operating As</p>
      </div>
      {options.map(c => {
        const active = supervisingClinicId === c.id
        return (
          <button
            key={c.id}
            onClick={() => setSupervisingClinic(c.id)}
            className={`w-full flex items-center gap-3 py-2.5 px-4 text-left transition-colors active:scale-95 ${
              active
                ? 'bg-themeblue3/8 border-l-2 border-l-themeblue3'
                : 'hover:bg-secondary/5'
            }`}
          >
            <span className="text-[10pt] text-secondary truncate flex-1">{c.name}</span>
            {active && <Check size={14} className="text-themeblue2 shrink-0" />}
          </button>
        )
      })}
    </div>
  )
}

export function ClusterFilterPanel({ value, onChange, options: given }: {
  value?: string[] | null
  onChange?: (ids: string[] | null) => void
  options?: ClinicOption[]
} = {}) {
  const derived = useSupervisorContextOptions()
  const options = given ?? derived
  const calendar = useCalendarStore(useShallow(s => ({
    clusterFilter: s.clusterFilter,
    setClusterFilter: s.setClusterFilter,
  })))
  const clusterFilter = onChange ? value ?? null : calendar.clusterFilter
  const setClusterFilter = onChange ?? calendar.setClusterFilter
  if (!options || options.length < 2) return null

  const activeSet = clusterFilter === null ? new Set(options.map(c => c.id)) : new Set(clusterFilter)
  const toggle = (id: string) => {
    const next = new Set(activeSet)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    const arr = options.map(c => c.id).filter(c => next.has(c))
    setClusterFilter(arr.length === 0 || arr.length === options.length ? null : arr)
  }

  return (
    <div className="flex flex-col min-h-0">
      <div className="shrink-0 px-4 py-3 border-t border-primary/10">
        <p className="text-[9pt] font-semibold text-secondary uppercase tracking-wider">Filter Cluster</p>
      </div>

      <button
        onClick={() => setClusterFilter(null)}
        className={`w-full flex items-center gap-3 py-2.5 px-4 text-left transition-colors active:scale-95 ${
          clusterFilter === null
            ? 'bg-themeblue3/8 border-l-2 border-l-themeblue3'
            : 'hover:bg-secondary/5'
        }`}
      >
        <span className="text-[10pt] text-secondary truncate flex-1">All Clusters</span>
      </button>

      {options.map(c => {
        const active = activeSet.has(c.id)
        return (
          <button
            key={c.id}
            onClick={() => toggle(c.id)}
            className={`w-full flex items-center gap-3 py-2.5 px-4 text-left transition-colors active:scale-95 ${
              active
                ? 'bg-themeblue3/8 border-l-2 border-l-themeblue3'
                : 'hover:bg-secondary/5'
            }`}
          >
            <span className="text-[10pt] text-secondary truncate flex-1">{c.name}</span>
            {active && <Check size={14} className="text-themeblue2 shrink-0" />}
          </button>
        )
      })}
    </div>
  )
}


