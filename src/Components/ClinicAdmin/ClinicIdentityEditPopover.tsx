import { useEffect, useMemo, useRef } from 'react'
import { Check } from 'lucide-react'
import { PaneSurface } from '@/Components/primitives/PaneCard'
import { TextInput, PickerInput } from '@/Components/primitives/FormInputs'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import { INSET } from '@/Components/primitives/rowDensity'
import { UicListInput } from '../Admin/UicListInput'
import { updateSupervisorClinic, updateSupervisorClinicLocationId } from '../../lib/supervisorService'
import type { AdminLocation } from '../../lib/adminService'
import { setClusterNickname } from '../../lib/clusterDirectoryService'
import { fail, succeed, type ServiceResult } from '../../lib/result'
import { runSaveSteps, type SaveStep } from '../../lib/saveSteps'
import { invalidate } from '../../stores/useInvalidationStore'
import { useClusterDirectoryStore } from '../../stores/useClusterDirectoryStore'
import { useEntityForm } from '../../Hooks/useEntityForm'
import { useRunAction } from '../../Hooks/useRunAction'

const NICKNAME_MAX = 40

export interface ClinicIdentitySaved {
  name: string
  location: string | null
  location_id: string | null
  uics: string[]
}

interface IdentityForm extends Record<string, unknown> {
  nickname: string
  locationId: string | null
  uics: string[]
  uicDraft: string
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
  const seed: IdentityForm = { nickname: savedNickname, locationId: initialLocationId, uics: initialUics, uicDraft: '' }
  const { values, set, bind, reset, dirty, isDirty } = useEntityForm<IdentityForm>(seed)
  const { busy, error, setError, run } = useRunAction()

  const seedRef = useRef(seed)
  seedRef.current = seed
  useEffect(() => {
    if (!isOpen) return
    reset(seedRef.current)
    setError(null)
  }, [isOpen, reset, setError])

  const options = useMemo(
    () => [
      { value: '', label: 'No location' },
      ...locations.map((l) => ({ value: l.id, label: l.display_name, hint: l.country_code })),
    ],
    [locations],
  )

  const save = async (): Promise<ServiceResult> => {
    if (!clinicId) return fail('No cluster is selected.')
    const steps: SaveStep[] = []
    if (isDirty('nickname')) {
      steps.push({
        label: 'nickname',
        run: async () => {
          const result = await setClusterNickname(clinicId, values.nickname.trim())
          if (result.success) useClusterDirectoryStore.getState().patchNickname(clinicId, result.nickname)
          return result
        },
      })
    }
    if (isDirty('locationId')) {
      steps.push({ label: 'location', run: () => updateSupervisorClinicLocationId(clinicId, values.locationId) })
    }
    if (isDirty('uics')) {
      steps.push({ label: 'UICs', run: () => updateSupervisorClinic(clinicId, { uics: values.uics }) })
    }
    const failure = await runSaveSteps(steps)
    invalidate('clinics')
    if (failure) return fail(failure)
    onSaved({ name: initialName, location: initialLocation, location_id: values.locationId, uics: values.uics })
    onClose()
    return succeed()
  }

  return (
    <PaneSurface
      isOpen={isOpen}
      onClose={onClose}
      loading={busy}
      title={`Edit ${initialName || 'cluster'}`}
      width={360}
      maxHeight={60}
      actions={dirty && !values.uicDraft && !busy
        ? <PillButton icon={Check} iconSize={18} label="Save" accent="success" onClick={() => void run(save)} />
        : undefined}
    >
      {error && <div className={`${INSET} py-2`}><ErrorDisplay message={error} /></div>}
      <TextInput
        value={values.nickname}
        maxLength={NICKNAME_MAX}
        onChange={bind('nickname')}
        placeholder="Nickname (linked clusters see it)"
      />
      <PickerInput
        searchable
        value={values.locationId ?? ''}
        onChange={(val) => set('locationId', val || null)}
        options={options}
        placeholder="Location"
      />
      {!values.locationId && initialLocation && (
        <p className={`${INSET} py-2 text-[9pt] text-tertiary border-b border-primary/6`}>
          Legacy location: <span className="text-primary">{initialLocation}</span>
        </p>
      )}
      <UicListInput uics={values.uics} draft={values.uicDraft} onChange={bind('uics')} onDraftChange={bind('uicDraft')} />
    </PaneSurface>
  )
}
