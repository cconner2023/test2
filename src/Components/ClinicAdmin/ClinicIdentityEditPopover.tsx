import { useEffect, useState, useCallback, useMemo } from 'react'
import { Check } from 'lucide-react'
import { PaneSurface } from '@/Components/primitives/PaneCard'
import { TextInput, PickerInput } from '@/Components/primitives/FormInputs'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { ErrorPill } from '@/Components/primitives/ErrorPill'
import { useRowDensity } from '@/Components/primitives/rowDensity'
import { FieldLabel } from '@/Components/primitives/FieldCell'
import {
  getClinicEncryptionKey,
  updateSupervisorClinic,
  updateSupervisorClinicLocationId,
} from '../../lib/supervisorService'
import type { AdminLocation } from '../../lib/adminService'
import { invalidate } from '../../stores/useInvalidationStore'
import { useClusterDirectoryStore } from '../../stores/useClusterDirectoryStore'
import { setClusterNickname } from '../../lib/clusterDirectoryService'

const NICKNAME_MAX = 40

export interface ClinicIdentitySaved {
  name: string
  location: string | null
  location_id: string | null
  uics: string[]
}

interface ClinicIdentityEditPopoverProps {
  isOpen: boolean
  clinicId: string | null
  initialName: string
  initialLocation: string | null
  initialLocationId: string | null
  initialUics: string[]
  locations: AdminLocation[]
  onClose: () => void
  onSaved: (next: ClinicIdentitySaved) => void
}

export function ClinicIdentityEditPopover({
  isOpen,
  clinicId,
  initialName,
  initialLocation,
  initialLocationId,
  initialUics,
  locations,
  onClose,
  onSaved,
}: ClinicIdentityEditPopoverProps) {
  const savedNickname = useClusterDirectoryStore((s) => (clinicId ? s.entries[clinicId]?.nickname ?? '' : ''))
  const { isMobile } = useRowDensity()
  const [nickname, setNickname] = useState(savedNickname)
  const [locationId, setLocationId] = useState<string | null>(initialLocationId)
  const [uics, setUics] = useState(initialUics.join(', '))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const row = `flex items-center gap-3 border-b border-primary/6 ${isMobile ? 'px-4 py-3' : 'px-3 py-2.5'}`

  useEffect(() => {
    if (isOpen) {
      setNickname(savedNickname)
      setLocationId(initialLocationId)
      setUics(initialUics.join(', '))
      setError(null)
    }
  }, [isOpen, savedNickname, initialLocationId, initialUics])

  const options = useMemo(
    () => [
      { value: '', label: 'No location' },
      ...locations.map((l) => ({
        value: l.id,
        label: l.display_name,
        hint: l.country_code,
      })),
    ],
    [locations],
  )

  const handleSave = useCallback(async () => {
    if (!clinicId) return
    setSaving(true)
    setError(null)

    const encKey = await getClinicEncryptionKey(clinicId)
    const uicsArray = uics
      .split(',')
      .map((u) => u.trim().toUpperCase())
      .filter(Boolean)

    const detailResult = await updateSupervisorClinic(
      clinicId,
      {
        location: initialLocation ?? null,
        uics: uicsArray.length > 0 ? uicsArray : undefined,
      },
      encKey,
    )
    if (!detailResult.success) {
      setSaving(false)
      setError(detailResult.error)
      return
    }

    const nextNickname = nickname.trim()
    if (nextNickname !== savedNickname) {
      const nickResult = await setClusterNickname(clinicId, nextNickname)
      if (!nickResult.success) {
        setSaving(false)
        setError(nickResult.error)
        return
      }
      useClusterDirectoryStore.getState().patchNickname(clinicId, nickResult.nickname)
    }

    if (locationId !== initialLocationId) {
      const locResult = await updateSupervisorClinicLocationId(clinicId, locationId)
      if (!locResult.success) {
        setSaving(false)
        setError(locResult.error)
        return
      }
    }

    setSaving(false)
    invalidate('clinics')
    onSaved({
      name: initialName,
      location: initialLocation ?? null,
      location_id: locationId,
      uics: uicsArray,
    })
    onClose()
  }, [clinicId, nickname, savedNickname, initialName, locationId, uics, initialLocation, initialLocationId, onSaved, onClose])

  return (
    <PaneSurface
      isOpen={isOpen}
      onClose={onClose}
      loading={saving}
      title="Edit cluster"
      width={360}
      maxHeight={60}
      actions={<PillButton icon={Check} label="Save" accent="success" onClick={handleSave} />}
    >
      <div>
        <div className={row}>
          <FieldLabel className="w-24">Unit</FieldLabel>
          <span className="flex-1 text-sm text-tertiary truncate min-w-0">{initialName}</span>
        </div>
        <div className={row}>
          <FieldLabel className="w-24">Nickname</FieldLabel>
          <TextInput
            bare
            value={nickname}
            maxLength={NICKNAME_MAX}
            onChange={setNickname}
            placeholder="Optional — shown to your and linked clusters"
            inputClassName="flex-1 bg-transparent text-primary placeholder:text-tertiary focus:outline-none text-sm min-w-0"
          />
        </div>
        <PickerInput
          searchable
          value={locationId ?? ''}
          onChange={(val) => setLocationId(val || null)}
          options={options}
          placeholder="Select location"
          label="Location"
        />
        {!locationId && initialLocation && (
          <p className={`${isMobile ? 'px-4' : 'px-3'} py-2 text-[9pt] text-tertiary border-b border-primary/6`}>
            Legacy location: {initialLocation}. Pick a canonical post above.
          </p>
        )}
        <div className={`flex items-center gap-3 ${isMobile ? 'px-4 py-3' : 'px-3 py-2.5'}`}>
          <FieldLabel className="w-24">UICs</FieldLabel>
          <TextInput
            bare
            value={uics}
            onChange={(val) => setUics(val.toUpperCase())}
            placeholder="W0ABCD, W0EFGH"
            inputClassName="flex-1 bg-transparent font-mono tracking-wider text-primary placeholder:font-sans placeholder:tracking-normal placeholder:text-tertiary focus:outline-none text-sm min-w-0"
          />
        </div>
        {error && (
          <div className={`${isMobile ? 'px-4' : 'px-3'} py-2`}>
            <ErrorPill>{error}</ErrorPill>
          </div>
        )}
      </div>
    </PaneSurface>
  )
}
