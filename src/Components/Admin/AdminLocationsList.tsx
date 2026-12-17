import { useMemo } from 'react'
import { Plus } from 'lucide-react'
import type { AdminLocation } from '../../lib/adminService'
import { locationMatches } from '../../lib/adminModel'
import { useAdminLists } from '../../Hooks/useAdminLists'
import { ListItemRow } from '@/Components/primitives/ListItemRow'
import { EmptyState } from '@/Components/primitives/EmptyState'
import { SkeletonRows } from '@/Components/primitives/Skeleton'
import { adminRowCls } from './adminUtils'

interface AdminLocationsListProps {
  searchQuery: string
  onSelect: (loc: AdminLocation) => void
  onCreate: () => void
}

export function AdminLocationsList({ searchQuery, onSelect, onCreate }: AdminLocationsListProps) {
  const { locations, loaded } = useAdminLists()
  const q = searchQuery.trim().toLowerCase()
  const visible = useMemo(() => locations
    .filter(l => !q || locationMatches(l, q))
    .sort((a, b) => a.display_name.localeCompare(b.display_name)), [locations, q])

  if (!loaded) return <SkeletonRows count={6} variant="text" divided={false} />
  if (locations.length === 0) {
    return (
      <div className="px-4 py-4">
        <EmptyState title="No locations yet" action={{ icon: Plus, label: 'New location', onClick: onCreate }} />
      </div>
    )
  }
  if (visible.length === 0) return <EmptyState title="No matches" bordered={false} />

  return (
    <>
      {visible.map(loc => (
        <ListItemRow
          key={loc.id}
          onClick={() => onSelect(loc)}
          className={adminRowCls(false)}
          center={
            <>
              <p className="text-[10pt] font-medium text-primary truncate">{loc.display_name}</p>
              {loc.command && <p className="text-[9pt] text-tertiary mt-0.5 truncate">{loc.command}</p>}
            </>
          }
        />
      ))}
    </>
  )
}
