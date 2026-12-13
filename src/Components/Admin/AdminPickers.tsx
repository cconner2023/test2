import { useMemo } from 'react'
import { PickerInput } from '@/Components/primitives/FormInputs'
import type { AdminClinic, AdminLocation } from '../../lib/adminService'
import { LocationBreadcrumb } from './LocationBreadcrumb'


function UicChip({ uic }: { uic: string }) {
  return (
    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9pt] font-medium border bg-themeyellow/10 text-themeyellow border-themeyellow/30">
      {uic}
    </span>
  )
}


export const ClinicPickerInput = ({
  value,
  onChange,
  allClinics,
  placeholder = 'Select clinic...',
  label,
  excludeId,
}: {
  value: string
  onChange: (id: string) => void
  allClinics: AdminClinic[]
  placeholder?: string
  label?: string
  excludeId?: string
}) => {
  const options = useMemo(() => allClinics
    .filter(c => c.id !== excludeId)
    .map(c => ({
      value: c.id,
      label: c.name,
      hint: c.uics.length > 0 ? c.uics.join(' · ') : undefined,
      keywords: c.uics.join(' '),
      sublabel: c.uics.length > 0
        ? <span className="flex flex-wrap gap-1">{c.uics.map(uic => <UicChip key={uic} uic={uic} />)}</span>
        : undefined,
    })), [allClinics, excludeId])

  return (
    <PickerInput
      pane
      searchable
      value={value}
      onChange={onChange}
      options={options}
      placeholder={placeholder}
      label={label}
    />
  )
}


export const LocationPickerInput = ({
  value,
  onChange,
  allLocations,
  placeholder = 'Select location...',
  label,
  excludeId,
  excludeDescendantsOf,
}: {
  value: string | null
  onChange: (id: string | null) => void
  allLocations: AdminLocation[]
  placeholder?: string
  label?: string
  excludeId?: string | null
  excludeDescendantsOf?: string | null
}) => {
  const blockedIds = useMemo(() => {
    const blocked = new Set<string>()
    if (excludeId) blocked.add(excludeId)
    if (!excludeDescendantsOf) return blocked
    blocked.add(excludeDescendantsOf)
    let added = true
    while (added) {
      added = false
      for (const l of allLocations) {
        if (l.parent_id && blocked.has(l.parent_id) && !blocked.has(l.id)) {
          blocked.add(l.id)
          added = true
        }
      }
    }
    return blocked
  }, [allLocations, excludeId, excludeDescendantsOf])

  const options = useMemo(() => allLocations
    .filter(l => !blockedIds.has(l.id))
    .map(l => ({
      value: l.id,
      label: l.display_name,
      hint: l.command ?? undefined,
      group: l.country_code,
      keywords: [l.installation, l.sub_area, l.subdivision, l.command, l.country_code]
        .filter(Boolean).join(' '),
      eyebrow: l.parent_id
        ? <LocationBreadcrumb locationId={l.id} allLocations={allLocations} excludeLeaf className="text-[8pt] text-tertiary/70" />
        : undefined,
      sublabel: [l.subdivision, l.command].filter(Boolean).join(' · ') || undefined,
    })), [allLocations, blockedIds])

  return (
    <PickerInput
      pane
      searchable
      clearable
      value={value ?? ''}
      onChange={id => onChange(id || null)}
      options={options}
      placeholder={placeholder}
      label={label}
    />
  )
}
