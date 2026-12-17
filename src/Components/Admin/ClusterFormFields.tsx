import { TextInput } from '@/Components/primitives/FormInputs'
import { INSET } from '@/Components/primitives/rowDensity'
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import { LocationPickerInput } from './AdminPickers'
import { UicListInput } from './UicListInput'
import type { AdminClinic, AdminLocation } from '../../lib/adminService'

export interface ClusterForm extends Record<string, unknown> {
  name: string
  locationId: string | null
  uics: string[]
  uicDraft: string
}

export function findUicConflict(uics: string[], clinics: AdminClinic[], clinicId: string | null): { uic: string; owner: AdminClinic } | null {
  for (const uic of uics) {
    const owner = clinics.find(c => c.id !== clinicId && c.uics.includes(uic))
    if (owner) return { uic, owner }
  }
  return null
}

export function ClusterFormFields({ form, set, clinic, clinics, locations, onSelectClinic }: {
  form: ClusterForm
  set: <K extends keyof ClusterForm>(key: K, value: ClusterForm[K]) => void
  clinic: AdminClinic | null
  clinics: AdminClinic[]
  locations: AdminLocation[]
  onSelectClinic: (clinic: AdminClinic) => void
}) {
  const conflict = findUicConflict(form.uics, clinics, clinic?.id ?? null)

  return (
    <>
      <TextInput value={form.name} onChange={v => set('name', v)} placeholder="Cluster name *" required />
      <LocationPickerInput value={form.locationId} onChange={v => set('locationId', v)} allLocations={locations} placeholder="Location" />
      {clinic?.location && form.locationId === null && (
        <p className={`${INSET} py-2 text-[9pt] text-tertiary border-b border-primary/6`}>
          Legacy location: <span className="text-primary">{clinic.location}</span>
        </p>
      )}
      <UicListInput uics={form.uics} draft={form.uicDraft} onChange={v => set('uics', v)} onDraftChange={v => set('uicDraft', v)} />
      {conflict && (
        <ErrorDisplay
          strip
          message={
            <>
              {conflict.uic} belongs to{' '}
              <button type="button" onClick={() => onSelectClinic(conflict.owner)} className="font-semibold underline">{conflict.owner.name}</button>.
              {' '}Remove it to save.
            </>
          }
        />
      )}
    </>
  )
}
