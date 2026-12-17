import type { AdminClinic, AdminLocation, AdminUser } from './adminService'

const has = (q: string, ...fields: (string | null | undefined)[]) =>
  fields.some(f => (f ?? '').toLowerCase().includes(q))

export const adminUserName = (u: Pick<AdminUser, 'first_name' | 'last_name' | 'email'> | null | undefined): string =>
  (u && ([u.first_name, u.last_name].filter(Boolean).join(' ') || u.email)) || 'User'

export const userMatches = (u: AdminUser, q: string): boolean =>
  has(q, `${u.first_name ?? ''} ${u.last_name ?? ''}`, u.email, u.rank, u.uic, u.clinic_name, u.credential)

export const clinicMatches = (c: AdminClinic, q: string, locationName?: string | null): boolean =>
  has(q, c.name, locationName, ...c.uics)

export const locationMatches = (l: AdminLocation, q: string): boolean =>
  has(q, l.display_name, l.installation, l.sub_area, l.command, l.country_code)

export function descendantIds<T extends { id: string }>(
  nodes: readonly T[],
  rootId: string,
  parentOf: (node: T) => string | null,
): Set<string> {
  const children = new Map<string, string[]>()
  for (const n of nodes) {
    const parent = parentOf(n)
    if (parent) children.set(parent, [...(children.get(parent) ?? []), n.id])
  }
  const out = new Set<string>()
  const queue = [rootId]
  while (queue.length > 0) {
    const id = queue.pop()!
    if (out.has(id)) continue
    out.add(id)
    queue.push(...(children.get(id) ?? []))
  }
  return out
}

export const newAdminUser = (fields: Pick<AdminUser, 'id' | 'email' | 'roles'> & Partial<AdminUser>): AdminUser => ({
  first_name: null,
  last_name: null,
  middle_initial: null,
  credential: null,
  component: null,
  rank: null,
  uic: null,
  clinic_id: null,
  clinic_name: null,
  sub_cluster_id: null,
  surrogate_clinic_id: null,
  surrogate_clinic_name: null,
  created_at: new Date().toISOString(),
  last_active_at: null,
  avatar_id: null,
  supervisor_created: false,
  ...fields,
})
