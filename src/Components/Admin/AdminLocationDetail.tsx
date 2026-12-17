
import { useEffect, useMemo, useState, useRef, type ReactNode } from 'react'
import { ChevronRight, Archive, Pencil } from 'lucide-react'
import { SectionHeader } from '@/Components/primitives/Section'
import { ListItemRow } from '@/Components/primitives/ListItemRow'
import { INSET } from '@/Components/primitives/rowDensity'
import { TextInput, PickerInput } from '@/Components/primitives/FormInputs'
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import { useAdminLists } from '../../Hooks/useAdminLists'
import { useConfirmAction } from '../../Hooks/useConfirmAction'
import { useEntityForm } from '../../Hooks/useEntityForm'
import { useRunAction } from '../../Hooks/useRunAction'
import { LocationPickerInput } from './AdminPickers'
import { CLUSTER_ROW, ClusterLines } from './ClusterPickList'
import { DetailHeaderActions } from './DetailHeaderActions'
import { LocationBreadcrumb } from './LocationBreadcrumb'
import { createLocation, updateLocation, archiveLocation } from '../../lib/adminService'
import type { AdminLocation, AdminClinic } from '../../lib/adminService'
import { fail, succeed, type ServiceResult } from '../../lib/result'
import { invalidate } from '../../stores/useInvalidationStore'
import { ISO_COUNTRIES, COMMAND_OPTIONS, findCountry, findSubdivisionName } from '../../lib/iso3166'

interface AdminLocationDetailProps {
  location: AdminLocation | null
  onSelectClinic: (clinic: AdminClinic) => void
  onDirtyChange: (dirty: boolean) => void
  onHeaderActions: (node: ReactNode | null) => void
  onCreated: (locationId: string) => void
  onArchived: (locationId: string) => void
}

interface LocationForm extends Record<string, unknown> {
  country: string
  subdivision: string | null
  installation: string
  subArea: string
  displayName: string
  command: string | null
  lat: string
  lon: string
  parentId: string | null
}

const seedForm = (l: AdminLocation | null): LocationForm => ({
  country: l?.country_code ?? '',
  subdivision: l?.subdivision ?? null,
  installation: l?.installation ?? '',
  subArea: l?.sub_area ?? '',
  displayName: l?.display_name ?? '',
  command: l?.command ?? null,
  lat: l?.lat != null ? String(l.lat) : '',
  lon: l?.lon != null ? String(l.lon) : '',
  parentId: l?.parent_id ?? null,
})

function deriveDisplayName(
  country: string,
  subdivision: string | null,
  installation: string,
  sub_area: string | null,
): string {
  const base = sub_area ? `${installation} — ${sub_area}` : installation
  const geo = subdivision ? `${country}-${subdivision}` : country
  if (!installation) return ''
  return `${base} (${geo})`
}

const isCustomCommand = (cmd: string | null) =>
  !!cmd && !COMMAND_OPTIONS.includes(cmd as typeof COMMAND_OPTIONS[number])

function parseCoordinate(text: string, limit: number): number | null | undefined {
  if (!text.trim()) return null
  const n = Number(text)
  return Number.isFinite(n) && Math.abs(n) <= limit ? n : undefined
}

export function AdminLocationDetail({
  location,
  onSelectClinic,
  onDirtyChange,
  onHeaderActions,
  onCreated,
  onArchived,
}: AdminLocationDetailProps) {
  const { locations: allLocations, clinics } = useAdminLists()
  const clinicsHere = clinics.filter(c => location !== null && c.location_id === location.id)

  const isCreateMode = location === null
  const form = useEntityForm<LocationForm>(seedForm(location))
  const { set: setField, bind: bindField, reset: resetForm, commit: commitForm } = form
  const v = form.values
  const [displayOverridden, setDisplayOverridden] = useState(false)
  const [commandIsOther, setCommandIsOther] = useState(false)
  const [editing, setEditing] = useState(isCreateMode)
  const { busy: saving, error, setError, run } = useRunAction()

  const archive = useConfirmAction<AdminLocation>({
    title: l => `Archive ${l.display_name}?`,
    subtitle: 'It disappears from location pickers.',
    confirmLabel: 'Archive',
    run: l => archiveLocation(l.id),
    onDone: l => {
      invalidate('locations')
      onArchived(l.id)
    },
  })

  const startEdit = () => {
    if (!location) return
    resetForm(seedForm(location))
    setDisplayOverridden(location.display_name !== deriveDisplayName(
      location.country_code, location.subdivision, location.installation, location.sub_area,
    ))
    setCommandIsOther(isCustomCommand(location.command))
    setError(null)
    setEditing(true)
  }

  const cancelEdit = () => {
    resetForm(seedForm(location))
    setError(null)
    setEditing(false)
  }

  useEffect(() => {
    if (!editing || displayOverridden) return
    setField('displayName', deriveDisplayName(v.country, v.subdivision, v.installation, v.subArea || null))
  }, [editing, displayOverridden, v.country, v.subdivision, v.installation, v.subArea, setField])

  useEffect(() => { onDirtyChange(editing && form.dirty) }, [editing, form.dirty, onDirtyChange])

  const lat = parseCoordinate(v.lat, 90)
  const lon = parseCoordinate(v.lon, 180)
  const latHint = lat === undefined ? 'Enter -90 to 90.' : lat === null && lon !== null ? 'Enter the latitude.' : null
  const lonHint = lon === undefined ? 'Enter -180 to 180.' : lon === null && lat !== null ? 'Enter the longitude.' : null

  const save = async (): Promise<ServiceResult> => {
    if (lat === undefined || lon === undefined) return fail('Correct the latitude and the longitude.')
    const payload = {
      country_code: v.country.trim().toUpperCase(),
      subdivision: v.subdivision || null,
      installation: v.installation.trim(),
      sub_area: v.subArea.trim() || null,
      display_name: v.displayName.trim(),
      command: v.command?.trim() || null,
      lat,
      lon,
      parent_id: v.parentId,
    }
    if (!location) {
      const created = await createLocation(payload)
      if (!created.success) return created
      commitForm()
      invalidate('locations')
      onCreated(created.id)
      return succeed()
    }
    const updated = await updateLocation(location.id, payload)
    if (!updated.success) return updated
    commitForm()
    setEditing(false)
    invalidate('locations')
    return updated
  }

  const requestArchive = () => {
    if (!location) return
    if (clinicsHere.length === 0) { archive.request(location); return }
    const names = clinicsHere.slice(0, 3).map(c => c.name).join(', ')
    const remainder = clinicsHere.length > 3 ? ` and ${clinicsHere.length - 3} more` : ''
    setError(`You cannot archive this location. These clusters use it: ${names}${remainder}. Reassign them first.`)
  }

  const actionsRef = useRef({ save: () => {}, startEdit, cancelEdit, requestArchive })
  actionsRef.current = { save: () => void run(save), startEdit, cancelEdit, requestArchive }

  const canSave = !saving && form.dirty && !!v.country.trim() && !!v.installation.trim() && !!v.displayName.trim() && !latHint && !lonHint
  useEffect(() => {
    onHeaderActions(saving ? null : (
      <DetailHeaderActions
        mode={isCreateMode ? 'create' : editing ? 'edit' : 'view'}
        canSave={canSave}
        onSave={() => actionsRef.current.save()}
        onBack={() => actionsRef.current.cancelEdit()}
        items={[
          { key: 'edit', label: 'Edit', icon: Pencil, onAction: () => actionsRef.current.startEdit() },
          { key: 'archive', label: 'Archive location', icon: Archive, destructive: true, onAction: () => actionsRef.current.requestArchive() },
        ]}
      />
    ))
    return () => onHeaderActions(null)
  }, [isCreateMode, editing, saving, canSave, onHeaderActions])

  const currentCountry = useMemo(
    () => findCountry(editing ? v.country : location?.country_code),
    [editing, v.country, location],
  )
  const availableSubdivisions = currentCountry?.subdivisions ?? []

  const formBody = (
    <div className={saving ? 'opacity-50 pointer-events-none' : undefined}>
      <CountryPickerRow value={v.country} onChange={(c) => { setField('country', c); setField('subdivision', null) }} />
      {availableSubdivisions.length > 0 && (
        <SubdivisionPickerRow value={v.subdivision} onChange={bindField('subdivision')} subdivisions={availableSubdivisions} />
      )}
      <TextInput value={v.installation} onChange={bindField('installation')} placeholder="Installation * (e.g., Fort Bragg)" required />
      <TextInput value={v.subArea} onChange={bindField('subArea')} placeholder="Sub-area (optional, e.g., Tower Barracks)" />
      <TextInput
        value={v.displayName}
        onChange={(val) => { setField('displayName', val); setDisplayOverridden(true) }}
        placeholder="Display name *"
        required
      />
      <CommandPickerRow
        value={v.command}
        isOther={commandIsOther}
        onChange={(val, isOther) => { setField('command', val); setCommandIsOther(isOther) }}
      />
      <div className="flex items-stretch border-b border-primary/6">
        <div className="flex-1 min-w-0">
          <TextInput value={v.lat} onChange={bindField('lat')} placeholder="Latitude" type="number" hint={latHint} />
        </div>
        <div className="flex-1 min-w-0 border-l border-primary/6">
          <TextInput value={v.lon} onChange={bindField('lon')} placeholder="Longitude" type="number" hint={lonHint} />
        </div>
      </div>
      <LocationPickerInput
        value={v.parentId}
        onChange={bindField('parentId')}
        allLocations={allLocations}
        placeholder="Parent location (optional)"
        excludeDescendantsOf={location?.id ?? null}
      />
    </div>
  )

  return (
    <div>
      {error && <div className={`${INSET} mb-3`}><ErrorDisplay message={error} /></div>}

      {editing ? formBody : location && (
        <div className={`${INSET} py-3`}>
          <LocationBreadcrumb
            locationId={location.id}
            allLocations={allLocations}
            excludeLeaf
            className="block text-[9pt] text-tertiary mb-1"
          />
          <p className="text-[10pt] font-semibold text-primary">{location.display_name}</p>
          <p className="text-[9pt] text-tertiary mt-0.5">
            {[
              location.installation,
              location.sub_area,
              [location.country_code, location.subdivision].filter(Boolean).join('-'),
              findSubdivisionName(location.country_code, location.subdivision),
              location.command,
            ].filter(Boolean).join(' · ')}
          </p>
          {location.lat != null && location.lon != null && (
            <p className="text-[9pt] text-tertiary mt-1 font-mono">{location.lat.toFixed(4)}, {location.lon.toFixed(4)}</p>
          )}
        </div>
      )}

      {!editing && clinicsHere.length > 0 && (
        <section className="mt-4">
          <div className={INSET}><SectionHeader>Clusters here</SectionHeader></div>
          {clinicsHere.map(c => (
            <ListItemRow
              key={c.id}
              onClick={() => onSelectClinic(c)}
              className={CLUSTER_ROW}
              center={<ClusterLines title={c.name} sub={c.uics.join(' · ')} />}
              right={<ChevronRight size={16} className="text-tertiary shrink-0" />}
            />
          ))}
        </section>
      )}

      {archive.dialog}
    </div>
  )
}

function CountryPickerRow({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  const options = useMemo(
    () => ISO_COUNTRIES.map(c => ({ value: c.code, label: `${c.name} (${c.code})`, keywords: c.code })),
    [],
  )
  return (
    <PickerInput pane searchable value={value} onChange={onChange} options={options} placeholder="Country *" required />
  )
}

function SubdivisionPickerRow({
  value, onChange, subdivisions,
}: {
  value: string | null
  onChange: (code: string | null) => void
  subdivisions: Array<{ code: string; name: string }>
}) {
  const options = useMemo(
    () => subdivisions.map(s => ({ value: s.code, label: `${s.name} (${s.code})`, keywords: s.code })),
    [subdivisions],
  )
  return (
    <PickerInput
      pane
      searchable
      clearable
      value={value ?? ''}
      onChange={code => onChange(code || null)}
      options={options}
      placeholder="Subdivision (optional)"
    />
  )
}

const COMMAND_OTHER = '__other'

function CommandPickerRow({
  value, isOther, onChange,
}: {
  value: string | null
  isOther: boolean
  onChange: (val: string | null, isOther: boolean) => void
}) {
  const options = useMemo(
    () => [
      ...COMMAND_OPTIONS.map(cmd => ({ value: cmd, label: cmd })),
      { value: COMMAND_OTHER, label: 'Other (type below)' },
    ],
    [],
  )
  return (
    <>
      <PickerInput
        pane
        clearable
        value={isOther ? COMMAND_OTHER : value ?? ''}
        onChange={val => (val === COMMAND_OTHER ? onChange('', true) : onChange(val || null, false))}
        options={options}
        placeholder="Command (optional)"
      />
      {isOther && (
        <TextInput
          value={value ?? ''}
          onChange={(v) => onChange(v, true)}
          placeholder="Custom command"
        />
      )}
    </>
  )
}

