import type { LucideIcon } from 'lucide-react'
import { ListItemRow } from '@/Components/primitives/ListItemRow'
import { EmptyState } from '@/Components/primitives/EmptyState'
import { INSET } from '@/Components/primitives/rowDensity'
import { clinicMatches } from '../../lib/adminModel'
import type { AdminClinic } from '../../lib/adminService'

export function ClusterLines({ title, sub, muted = false }: { title: string; sub?: string; muted?: boolean }) {
  return (
    <>
      <p className={`text-[10pt] font-medium truncate ${muted ? 'text-tertiary' : 'text-primary'}`}>{title}</p>
      {sub && <p className="text-[9pt] text-tertiary mt-0.5 truncate">{sub}</p>}
    </>
  )
}

export const CLUSTER_ROW = `${INSET} py-3 transition-colors hover:bg-themeblue2/5`

export function ClusterPickList({ clinics, filter, exclude, onPick, icon: Icon }: {
  clinics: AdminClinic[]
  filter: string
  exclude: (clinic: AdminClinic) => boolean
  onPick: (id: string) => void
  icon: LucideIcon
}) {
  const q = filter.trim().toLowerCase()
  const rows = clinics.filter(c => !exclude(c) && (!q || clinicMatches(c, q)))
  if (rows.length === 0) return <EmptyState title={q ? 'No matches' : 'No clusters available'} bordered={false} />
  return (
    <>
      {rows.map(c => (
        <ListItemRow
          key={c.id}
          onClick={() => onPick(c.id)}
          className={CLUSTER_ROW}
          center={<ClusterLines title={c.name} sub={c.uics.join(' · ')} />}
          right={<Icon size={16} className="text-tertiary shrink-0" />}
        />
      ))}
    </>
  )
}
