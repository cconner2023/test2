import type { AdminClinic } from '../../lib/adminService'

export interface ScopeIndex {
  clinicChildren: Map<string, AdminClinic[]>
  rootClinics: AdminClinic[]
}

const byName = (a: AdminClinic, b: AdminClinic) => a.name.localeCompare(b.name)

export function buildScopeIndex(clinics: AdminClinic[]): ScopeIndex {
  const clinicChildren = new Map<string, AdminClinic[]>()
  for (const c of clinics) {
    if (!c.parent_clinic_id) continue
    const arr = clinicChildren.get(c.parent_clinic_id)
    if (arr) arr.push(c)
    else clinicChildren.set(c.parent_clinic_id, [c])
  }
  for (const arr of clinicChildren.values()) arr.sort(byName)

  const clinicById = new Map(clinics.map(c => [c.id, c]))
  const rootClinics = clinics
    .filter(c => !c.parent_clinic_id || !clinicById.has(c.parent_clinic_id))
    .sort(byName)

  return { clinicChildren, rootClinics }
}
