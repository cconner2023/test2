
export const ASSIGNABLE_ROLES = ['medic', 'supervisor', 'dev', 'provider'] as const
export type AssignableRole = typeof ASSIGNABLE_ROLES[number]

export const SUPERVISOR_ASSIGNABLE_ROLES = ['medic', 'supervisor', 'provider'] as const
export type SupervisorAssignableRole = typeof SUPERVISOR_ASSIGNABLE_ROLES[number]

export const isAssignableRole = (role: string): role is AssignableRole =>
  (ASSIGNABLE_ROLES as readonly string[]).includes(role)

export const roleLabel = (role: string): string => role.charAt(0).toUpperCase() + role.slice(1)

export const roleOptions = (roles: readonly string[]): { value: string; label: string }[] =>
  roles.map(role => ({ value: role, label: roleLabel(role) }))
