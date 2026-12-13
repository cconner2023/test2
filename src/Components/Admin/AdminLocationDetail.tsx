
import { useEffect, useCallback, useMemo, useState, useRef, type ReactNode } from 'react'
import { ChevronRight, ChevronLeft, Check, Archive, Building2, Pencil } from 'lucide-react'
import { OverlayHeaderMenu } from '@/Components/primitives/OverlayHeaderMenu'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { SectionCard, SectionHeader } from '@/Components/primitives/Section'
import { ListItemRow } from '@/Components/primitives/ListItemRow'
import { Z } from '@/Components/primitives/BaseOverlay'
import { TextInput, PickerInput } from '@/Components/primitives/FormInputs'
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import { useEntityForm } from '../../Hooks/useEntityForm'
import { LocationPickerInput } from './AdminPickers'
import { LocationBreadcrumb } from './LocationBreadcrumb'
import {
  listLocations,
  listClinics,
  createLocation,
  updateLocation,
  archiveLocation,
} from '../../lib/adminService'
import type { AdminLocation, AdminClinic } from '../../lib/adminService'
import { invalidate } from '../../stores/useInvalidationStore'
import { ISO_COUNTRIES, COMMAND_OPTIONS, findCountry, findSubdivisionName } from '../../lib/iso3166'

interface AdminLocationDetailProps {
  location: AdminLocation | null
  onLocationUpdated: (location: AdminLocation) => void
  onSelectClinic?: (clinic: AdminClinic) => void
  onDirtyChange?: (dirty: boolean) => void
  onHeaderActions?: (node: ReactNode | null) => void
  onCreated?: (locationId: string) => void
  onArchived?: () => void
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

export function AdminLocationDetail({
  location,
  onLocationUpdated,
  onSelectClinic,
  onDirtyChange,
  onHeaderActions,
  onCreated,
  onArchived,
}: AdminLocationDetailProps) {
  const [allLocations, setAllLocations] = useState<AdminLocation[]>([])
  const [clinicsAtLocation, setClinicsAtLocation] = useState<AdminClinic[]>([])

  const isCreateMode = location === null
  const form = useEntityForm<LocationForm>(seedForm(location))
  const { set: setField, bind: bindField, reset: resetForm, commit: commitForm } = form
  const v = form.values
  const [displayOverridden, setDisplayOverridden] = useState(false)
  const [commandIsOther, setCommandIsOther] = useState(false)

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmArchive, setConfirmArchive] = useState(false)

  const [editingExisting, setEditingExisting] = useState(false)
  const editing = isCreateMode || editingExisting

  const onLocationUpdatedRef = useRef(onLocationUpdated)
  onLocationUpdatedRef.current = onLocationUpdated

  const loadData = useCallback(async () => {
    const [locs, clinics] = await Promise.all([listLocations(), listClinics()])
    setAllLocations(locs)
    if (!isCreateMode) {
      const refreshed = locs.find(l => l.id === location?.id)
      if (refreshed) onLocationUpdatedRef.current(refreshed)
      setClinicsAtLocation(clinics.filter(c => c.location_id === location?.id))
    } else {
      setClinicsAtLocation([])
    }
  }, [isCreateMode, location?.id])

  useEffect(() => { loadData() }, [loadData])

  const openEdit = () => {
    if (!location) return
    resetForm(seedForm(location))
    setDisplayOverridden(location.display_name !== deriveDisplayName(
      location.country_code, location.subdivision, location.installation, location.sub_area,
    ))
    setCommandIsOther(isCustomCommand(location.command))
    setError(null)
    setEditingExisting(true)
  }

  const closeEdit = () => {
    setEditingExisting(false)
    setError(null)
  }

  useEffect(() => {
    if (!editing || displayOverridden) return
    setField('displayName', deriveDisplayName(v.country, v.subdivision, v.installation, v.subArea || null))
  }, [editing, displayOverridden, v.country, v.subdivision, v.installation, v.subArea, setField])

  useEffect(() => {
    onDirtyChange?.(editing && form.dirty)
  }, [editing, form.dirty, onDirtyChange])

  const handleSave = useCallback(async () => {
    if (!v.country.trim()) { setError('Country required.'); return }
    if (!v.installation.trim()) { setError('Installation required.'); return }
    if (!v.displayName.trim()) { setError('Display name required.'); return }

    const latNum = v.lat.trim() ? parseFloat(v.lat) : null
    const lonNum = v.lon.trim() ? parseFloat(v.lon) : null
    if (latNum !== null && (Number.isNaN(latNum) || latNum < -90 || latNum > 90)) {
      setError('Latitude must be between -90 and 90.'); return
    }
    if (lonNum !== null && (Number.isNaN(lonNum) || lonNum < -180 || lonNum > 180)) {
      setError('Longitude must be between -180 and 180.'); return
    }

    setSaving(true); setError(null)
    const payload = {
      country_code: v.country.trim().toUpperCase(),
      subdivision: v.subdivision || null,
      installation: v.installation.trim(),
      sub_area: v.subArea.trim() || null,
      display_name: v.displayName.trim(),
      command: v.command?.trim() || null,
      lat: latNum,
      lon: lonNum,
      parent_id: v.parentId,
    }

    if (isCreateMode) {
      const r = await createLocation(payload)
      setSaving(false)
      if (!r.success) { setError(r.error || 'Failed to create location'); return }
      commitForm()
      invalidate('locations')
      onCreated?.(r.id)
      return
    }
    const r = await updateLocation(location!.id, payload)
    setSaving(false)
    if (!r.success) { setError(r.error || 'Failed to update location'); return }
    commitForm()
    invalidate('locations')
    setEditingExisting(false)
    loadData()
  }, [v, isCreateMode, location, commitForm, onCreated, loadData])

  const handleSaveRef = useRef(handleSave)
  handleSaveRef.current = handleSave
  const openEditRef = useRef(openEdit)
  openEditRef.current = openEdit
  const closeEditRef = useRef(closeEdit)
  closeEditRef.current = closeEdit
  const requestArchiveRef = useRef<() => void>(() => {})
  const canSave = !saving && !!v.country.trim() && !!v.installation.trim() && !!v.displayName.trim()
    && (isCreateMode || form.dirty)
  useEffect(() => {
    const save = canSave && (
      <PillButton icon={Check} iconSize={18} accent="success" label="Save" onClick={() => handleSaveRef.current()} />
    )
    onHeaderActions?.(
      isCreateMode ? (save ? <HeaderPill>{save}</HeaderPill> : null)
      : editingExisting ? (
        <HeaderPill multi={!!save}>
          <PillButton icon={ChevronLeft} iconSize={18} label="Back" onClick={() => closeEditRef.current()} />
          {save}
        </HeaderPill>
      )
      : location ? (
        <HeaderPill>
          <OverlayHeaderMenu items={[
            { key: 'edit', label: 'Edit', icon: Pencil, onAction: () => openEditRef.current() },
            { key: 'archive', label: 'Archive location', icon: Archive, destructive: true, onAction: () => requestArchiveRef.current() },
          ]} />
        </HeaderPill>
      ) : null)
    return () => onHeaderActions?.(null)
  }, [isCreateMode, editingExisting, canSave, !!location, onHeaderActions]) // eslint-disable-line react-hooks/exhaustive-deps

  const requestArchive = () => {
    if (clinicsAtLocation.length === 0) { setConfirmArchive(true); return }
    const names = clinicsAtLocation.map(c => c.name)
    const remainder = names.length > 3 ? ` and ${names.length - 3} more` : ''
    setError(`Cannot archive — referenced by ${names.slice(0, 3).join(', ')}${remainder}. Reassign or archive ${names.length === 1 ? 'it' : 'them'} first.`)
  }
  requestArchiveRef.current = requestArchive

  const handleArchive = async () => {
    if (!location) return
    setSaving(true); setError(null)
    const result = await archiveLocation(location.id)
    setSaving(false)
    setConfirmArchive(false)
    if (!result.success) { setError(result.error || 'Failed to archive location'); return }
    invalidate('locations')
    onArchived?.()
  }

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
      <TextInput value={v.installation} onChange={bindField('installation')} placeholder="Installation (e.g., Fort Bragg)" />
      <TextInput value={v.subArea} onChange={bindField('subArea')} placeholder="Sub-area (optional, e.g., Tower Barracks)" />
      <TextInput
        value={v.displayName}
        onChange={(val) => { setField('displayName', val); setDisplayOverridden(true) }}
        placeholder="Display name"
        hint={displayOverridden ? 'Auto-derive disabled (manually edited).' : null}
      />
      <CommandPickerRow
        value={v.command}
        isOther={commandIsOther}
        onChange={(val, isOther) => { setField('command', val); setCommandIsOther(isOther) }}
      />
      <div className="flex items-stretch border-b border-primary/6">
        <div className="flex-1 min-w-0">
          <TextInput value={v.lat} onChange={bindField('lat')} placeholder="Latitude" type="number" />
        </div>
        <div className="flex-1 min-w-0 border-l border-primary/6">
          <TextInput value={v.lon} onChange={bindField('lon')} placeholder="Longitude" type="number" />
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
      {error && <div className="mb-3"><ErrorDisplay message={error} /></div>}

      <div>
        <SectionCard>
          {editing ? formBody : location && (
            <div className="px-3 py-3">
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
              {(location.lat != null || location.lon != null) && (
                <p className="text-[9pt] text-tertiary mt-1 font-mono">
                  {location.lat?.toFixed(4) ?? '—'}, {location.lon?.toFixed(4) ?? '—'}
                </p>
              )}
            </div>
          )}
        </SectionCard>
      </div>

      {!editing && clinicsAtLocation.length > 0 && (
        <section className="mt-4">
          <SectionHeader>Clusters here</SectionHeader>
          <SectionCard>
            {clinicsAtLocation.map(c => (
              <ListItemRow
                key={c.id}
                onClick={onSelectClinic && (() => onSelectClinic(c))}
                className="px-3 py-3 hover:bg-themeblue2/5 transition-colors"
                left={<Building2 size={16} className="text-themeblue2 shrink-0" />}
                center={<p className="text-[10pt] text-primary truncate">{c.name}</p>}
                right={onSelectClinic && <ChevronRight size={16} className="text-tertiary shrink-0" />}
              />
            ))}
          </SectionCard>
        </section>
      )}

      <ConfirmDialog
        visible={confirmArchive}
        title={`Archive ${location?.display_name ?? 'location'}?`}
        subtitle="It disappears from location pickers."
        confirmLabel="Archive"
        variant="danger"
        processing={saving}
        onConfirm={handleArchive}
        onCancel={() => setConfirmArchive(false)}
        zIndex={Z.POPOVER + 30}
      />
    </div>
  )
}


function CountryPickerRow({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  const options = useMemo(
    () => ISO_COUNTRIES.map(c => ({ value: c.code, label: `${c.name} (${c.code})`, keywords: c.code })),
    [],
  )
  return (
    <PickerInput pane searchable value={value} onChange={onChange} options={options} placeholder="Country" />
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

