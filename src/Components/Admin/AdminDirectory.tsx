import { useState, useMemo, useCallback } from 'react'
import { Building2, Eye, Pencil, Trash2 } from 'lucide-react'
import type { AdminClinic } from '../../lib/adminService'
import { buildScopeIndex } from './adminScope'
import { useAdminLists } from '../../Hooks/useAdminLists'
import { EmptyState } from '@/Components/primitives/EmptyState'
import { SkeletonRows } from '@/Components/primitives/Skeleton'
import { TreeRow, TreeRowCount } from '@/Components/primitives/TreeRow'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { useDeleteCluster } from './useDeleteCluster'

interface AdminDirectoryProps {
  activeClinicId: string | null
  onOpenDrawer: (clinic: AdminClinic) => void
  onViewClinic: (clinic: AdminClinic) => void
  onEditClinic: (clinic: AdminClinic) => void
  onCreateClinic: () => void
  onDeleted: (id: string) => void
  onPeek: (clinicId: string | null) => void
}

export function AdminDirectory({
  activeClinicId, onOpenDrawer, onViewClinic, onEditClinic, onCreateClinic, onDeleted, onPeek,
}: AdminDirectoryProps) {
  const { users, clinics, locations, loaded } = useAdminLists()
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [menu, setMenu] = useState<{ rect: DOMRect; clinic: AdminClinic } | null>(null)
  const deleteCluster = useDeleteCluster(onDeleted)

  const toggle = useCallback((id: string) => {
    setCollapsed(prev => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }, [])

  const index = useMemo(() => buildScopeIndex(clinics), [clinics])
  const locationNames = useMemo(() => new Map(locations.map(l => [l.id, l.display_name])), [locations])
  const memberCount = useMemo(() => {
    const m = new Map<string, number>()
    for (const u of users) if (u.clinic_id) m.set(u.clinic_id, (m.get(u.clinic_id) ?? 0) + 1)
    return m
  }, [users])

  const renderNode = (clinic: AdminClinic, depth: number, parentLocId: string | null) => {
    const children = index.clinicChildren.get(clinic.id) ?? []
    const open = !collapsed.has(clinic.id)
    const locId = clinic.location_id
    const count = memberCount.get(clinic.id)
    return (
      <div key={clinic.id}>
        <div onPointerEnter={e => { if (e.pointerType !== 'touch') onPeek(clinic.id) }}>
          <TreeRow
            depth={depth}
            title={clinic.name}
            sub={[locId && locId !== parentLocId ? locationNames.get(locId) : null]}
            emphasis
            expanded={children.length > 0 ? open : undefined}
            onToggle={() => toggle(clinic.id)}
            onTap={() => onOpenDrawer(clinic)}
            active={activeClinicId === clinic.id}
            onOpenMenu={rect => setMenu({ clinic, rect })}
            menuLabel={`${clinic.name} actions`}
            trailing={count ? <TreeRowCount>{count}</TreeRowCount> : undefined}
          />
        </div>
        {open && children.map(c => renderNode(c, depth + 1, locId))}
      </div>
    )
  }

  if (!loaded) return <SkeletonRows count={3} variant="text" divided={false} />

  if (clinics.length === 0) {
    return (
      <div className="px-4 py-4">
        <EmptyState title="No clusters yet" action={{ icon: Building2, label: 'New cluster', onClick: onCreateClinic }} />
      </div>
    )
  }

  return (
    <>
      <div onPointerLeave={() => onPeek(null)}>
        {index.rootClinics.map(c => renderNode(c, 0, null))}
      </div>

      {menu && (
        <AnchoredMenu
          isOpen
          layout="list"
          anchorRect={menu.rect}
          items={[
            { key: 'view', label: 'View', icon: Eye, onAction: () => onViewClinic(menu.clinic) },
            { key: 'edit', label: 'Edit', icon: Pencil, onAction: () => onEditClinic(menu.clinic) },
            { key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onAction: () => deleteCluster.request(menu.clinic) },
          ]}
          onClose={() => setMenu(null)}
        />
      )}

      {deleteCluster.dialog}
    </>
  )
}
