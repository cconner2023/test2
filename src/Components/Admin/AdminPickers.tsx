import { useMemo } from 'react'
import { PickerInput } from '@/Components/primitives/FormInputs'
import type { AdminClinic, AdminLocation } from '../../lib/adminService'
import { descendantIds } from '../../lib/adminModel'
import { LocationBreadcrumb } from './LocationBreadcrumb'


export const ClinicPickerInput = ({
  value,
  onChange,
  allClinics,
  placeholder = 'Select cluster',
  excludeIds,
}: {
  value: string
  onChange: (id: string) => void
  allClinics: AdminClinic[]
  placeholder?: string
  excludeIds?: readonly string[]
}) => {
  const options = useMemo(() => allClinics
    .filter(c => !excludeIds?.includes(c.id))
    .map(c => ({
      value: c.id,
      label: c.name,
      sublabel: c.uics.join(' · ') || undefined,
      keywords: c.uics.join(' '),
    })), [allClinics, excludeIds])

  return <PickerInput searchable value={value} onChange={onChange} options={options} placeholder={placeholder} />
}

export const LocationPickerInput = ({
  value,
  onChange,
  allLocations,
  placeholder = 'Select location...',
  label,
  excludeDescendantsOf,
}: {
  value: string | null
  onChange: (id: string | null) => void
  allLocations: AdminLocation[]
  placeholder?: string
  label?: string
  excludeDescendantsOf?: string | null
}) => {
  const blockedIds = useMemo(() => excludeDescendantsOf
    ? descendantIds(allLocations, excludeDescendantsOf, l => l.parent_id)
    : new Set<string>(), [allLocations, excludeDescendantsOf])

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
