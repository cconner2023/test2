import { useMemo } from 'react'
import { Check } from 'lucide-react'
import type { AdminUser } from '../../lib/adminService'
import { adminUserName } from '../../lib/adminModel'
import { useAdminLists } from '../../Hooks/useAdminLists'
import { EmptyState } from '@/Components/primitives/EmptyState'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { PersonnelRow } from '@/Components/primitives/PersonnelRow'
import { ASSIGNABLE_ROLES, roleLabel } from '../../Utilities/roles'
import { RailGroupLabel, RailRow } from './AdminRail'
import { formatLastActive } from './adminUtils'

export type PeopleFlag = 'unassigned' | 'no-roles' | 'inactive'

export interface PeopleFilter {
  flags: ReadonlySet<PeopleFlag>
  roles: ReadonlySet<string>
}

export const EMPTY_PEOPLE_FILTER: PeopleFilter = { flags: new Set(), roles: new Set() }

const INACTIVE_DAYS = 30

export const PEOPLE_FLAGS: { id: PeopleFlag; label: string }[] = [
  { id: 'unassigned', label: 'No home cluster' },
  { id: 'no-roles', label: 'No roles' },
  { id: 'inactive', label: `Inactive ${INACTIVE_DAYS}+ days` },
]

function hasFlag(u: AdminUser, flag: PeopleFlag, now: number): boolean {
  switch (flag) {
    case 'unassigned': return !u.clinic_id
    case 'no-roles': return (u.roles?.length ?? 0) === 0
    case 'inactive': return !u.last_active_at || now - new Date(u.last_active_at).getTime() > INACTIVE_DAYS * 86_400_000
  }
}

export const hasAnyFlag = (u: AdminUser, now: number) => PEOPLE_FLAGS.some(f => hasFlag(u, f.id, now))

export const onlyFlag = (flag: PeopleFlag): PeopleFilter => ({ flags: new Set([flag]), roles: new Set() })

export const filterTitle = (f: PeopleFilter): string =>
  [...PEOPLE_FLAGS.filter(x => f.flags.has(x.id)).map(x => x.label), ...[...f.roles].map(roleLabel)].join(', ') || 'Users'

export function matchesFilter(u: AdminUser, f: PeopleFilter, now: number): boolean {
  if (f.flags.size > 0 && ![...f.flags].some(fl => hasFlag(u, fl, now))) return false
  if (f.roles.size > 0 && !u.roles?.some(r => f.roles.has(r))) return false
  return true
}

export const isFilterActive = (f: PeopleFilter) => f.flags.size > 0 || f.roles.size > 0

const toggle = <T,>(set: ReadonlySet<T>, v: T): Set<T> => {
  const next = new Set(set)
  if (!next.delete(v)) next.add(v)
  return next
}

export function AdminPeopleFilterPanel({ value, onChange }: { value: PeopleFilter; onChange: (f: PeopleFilter) => void }) {
  const { users } = useAdminLists()
  const now = Date.now()
  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const u of users) {
      for (const f of PEOPLE_FLAGS) if (hasFlag(u, f.id, now)) m.set(f.id, (m.get(f.id) ?? 0) + 1)
      for (const r of u.roles ?? []) m.set(`role:${r}`, (m.get(`role:${r}`) ?? 0) + 1)
    }
    return m
  }, [users]) // eslint-disable-line react-hooks/exhaustive-deps

  const row = (key: string, label: string, active: boolean, count: number | undefined, onClick: () => void) => (
    <RailRow
      key={key}
      label={label}
      active={active}
      onClick={onClick}
      trailing={
        <>
          {!!count && <span className="text-[9pt] text-tertiary tabular-nums shrink-0">{count}</span>}
          {active && <Check size={14} className="text-themeblue2 shrink-0" />}
        </>
      }
    />
  )

  const attention = PEOPLE_FLAGS.filter(f => !!counts.get(f.id) || value.flags.has(f.id))

  return (
    <div className="flex flex-col">
      {attention.length > 0 && <RailGroupLabel>Needs attention</RailGroupLabel>}
      {attention.map(f => row(f.id, f.label, value.flags.has(f.id), counts.get(f.id),
        () => onChange({ ...value, flags: toggle(value.flags, f.id) })))}
      <RailGroupLabel>Role</RailGroupLabel>
      {ASSIGNABLE_ROLES.map(r => row(r, roleLabel(r), value.roles.has(r), counts.get(`role:${r}`),
        () => onChange({ ...value, roles: toggle(value.roles, r) })))}
    </div>
  )
}

export function peopleFilterItems(users: AdminUser[], value: PeopleFilter, onChange: (f: PeopleFilter) => void): ContextMenuItem[] {
  const now = Date.now()
  const flags = PEOPLE_FLAGS
    .map(f => ({ ...f, count: users.filter(u => hasFlag(u, f.id, now)).length, selected: value.flags.has(f.id) }))
    .filter(f => f.count > 0 || f.selected)
    .map(f => ({
      key: f.id,
      label: `${f.label} (${f.count})`,
      selected: f.selected,
      onAction: () => onChange({ ...value, flags: toggle(value.flags, f.id) }),
    }))
  const roles = ASSIGNABLE_ROLES.map(r => ({
    key: r,
    label: roleLabel(r),
    selected: value.roles.has(r),
    onAction: () => onChange({ ...value, roles: toggle(value.roles, r) }),
  }))
  return [...flags, ...roles]
}

export function AdminPeopleList({ users, showCluster, onSelect, onPeek }: {
  users: AdminUser[]
  showCluster: boolean
  onSelect: (user: AdminUser) => void
  onPeek: (user: AdminUser | null) => void
}) {
  if (users.length === 0) return <EmptyState title="No matches" bordered={false} />
  return (
    <div onPointerLeave={() => onPeek(null)}>
      {users.map(u => (
        <div key={u.id} onPointerEnter={e => { if (e.pointerType !== 'touch') onPeek(u) }}>
          <PersonnelRow
            name={[u.rank, adminUserName(u)].filter(Boolean).join(' ')}
            sub={[showCluster && (u.clinic_name ?? 'No home cluster'), `Last active: ${formatLastActive(u.last_active_at)}`].filter(Boolean).join(' · ')}
            onClick={() => onSelect(u)}
          />
        </div>
      ))}
    </div>
  )
}
