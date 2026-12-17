import { INSET_L } from '@/Components/primitives/rowDensity'
import { ASSIGNABLE_ROLES, roleLabel } from '../../Utilities/roles'
import { ROLE_TONE } from './adminUtils'
import { FieldRow } from './FieldRow'

export function RolePicker({ roles, onChange }: {
  roles: string[]
  onChange: (roles: string[]) => void
}) {
  return (
    <FieldRow label="Roles" hint={roles.length === 0 ? 'Select at least one role.' : undefined}>
      <div role="group" aria-label="Roles" className={`flex flex-wrap gap-1.5 ${INSET_L} py-2.5`}>
        {ASSIGNABLE_ROLES.map(role => {
          const on = roles.includes(role)
          return (
            <button
              key={role}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? roles.filter(r => r !== role) : [...roles, role])}
              className={`px-2 py-1 rounded-md border text-[10pt] font-medium active:scale-95 transition-all ${
                on ? ROLE_TONE[role] : 'border-primary/15 text-tertiary'
              }`}
            >
              {roleLabel(role)}
            </button>
          )
        })}
      </div>
    </FieldRow>
  )
}
