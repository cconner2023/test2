import { ToggleSwitch } from '@/Components/Settings/ToggleSwitch'
import { roleLabel, type SupervisorAssignableRole } from '../../Utilities/roles'

const TOGGLE_ROLES = ['supervisor', 'provider'] as const

export function RoleToggles({ roles, onChange }: {
  roles: SupervisorAssignableRole[]
  onChange: (roles: SupervisorAssignableRole[]) => void
}) {
  return (
    <div className="flex items-center gap-3">
      {TOGGLE_ROLES.map(role => {
        const has = roles.includes(role)
        return (
          <button
            key={role}
            type="button"
            role="switch"
            aria-checked={has}
            onClick={() => onChange(has ? roles.filter(r => r !== role) : [...roles, role])}
            className="flex items-center gap-1.5 active:scale-95 transition-transform"
          >
            <span className="text-[10pt] text-primary">{roleLabel(role)}</span>
            <ToggleSwitch checked={has} />
          </button>
        )
      })}
    </div>
  )
}
