import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ChevronRight, Link2, Plus, Trash2, type LucideIcon } from 'lucide-react'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import { FooterPill } from '@/Components/primitives/FooterPill'
import { ListItemRow, RowMoreButton } from '@/Components/primitives/ListItemRow'
import { PaneStack } from '@/Components/primitives/PaneStack'
import { INSET } from '@/Components/primitives/rowDensity'
import { SectionHeader } from '@/Components/primitives/Section'
import { SectionMenu } from '@/Components/primitives/SectionMenu'
import { updateClinic, type AdminClinic } from '../../lib/adminService'
import { descendantIds } from '../../lib/adminModel'
import type { ServiceResult } from '../../lib/result'
import { invalidate } from '../../stores/useInvalidationStore'
import { useHeldWhileOpen } from '../../Hooks/useHeldWhileOpen'
import { useRunAction } from '../../Hooks/useRunAction'
import { CLUSTER_ROW, ClusterLines, ClusterPickList } from './ClusterPickList'

export type ClusterCreatePrefill =
  | { kind: 'sub-of'; parentId: string }
  | { kind: 'parent-of'; childId: string }
  | { kind: 'associated-with'; clinicId: string }

type Relation = 'parent' | 'child' | 'peer'

const RELATIONS: Record<Relation, { label: string; icon: LucideIcon; add: string; create: string; remove: string }> = {
  parent: { label: 'Parent', icon: ArrowUp, add: 'Set parent cluster', create: 'Create new parent cluster', remove: 'Remove parent' },
  child: { label: 'Child', icon: ArrowDown, add: 'Add child cluster', create: 'Create new child cluster', remove: 'Remove child cluster' },
  peer: { label: 'Associated', icon: Link2, add: 'Add associated cluster', create: 'Create new associated cluster', remove: 'Remove from associated' },
}

const prefillFor = (relation: Relation, clinicId: string): ClusterCreatePrefill =>
  relation === 'parent' ? { kind: 'parent-of', childId: clinicId }
  : relation === 'child' ? { kind: 'sub-of', parentId: clinicId }
  : { kind: 'associated-with', clinicId }

const byName = (a: AdminClinic, b: AdminClinic) => a.name.localeCompare(b.name)

export function RelatedClustersSection({ clinic, clinics, onSelectClinic, onCreateRelatedCluster }: {
  clinic: AdminClinic
  clinics: AdminClinic[]
  onSelectClinic: (clinic: AdminClinic) => void
  onCreateRelatedCluster: (prefill: ClusterCreatePrefill) => void
}) {
  const [menu, setMenu] = useState<{ relation: Relation; target: AdminClinic; rect: DOMRect } | null>(null)
  const [adding, setAdding] = useState<Relation | null>(null)
  const pick = useHeldWhileOpen(adding !== null, adding) ?? 'child'
  const { busy, error, run } = useRunAction()

  const associated = useMemo(() => clinic.associated_clinic_ids ?? [], [clinic.associated_clinic_ids])
  const rows = useMemo<{ relation: Relation; target: AdminClinic }[]>(() => [
    ...clinics.filter(c => c.id === clinic.parent_clinic_id).map(target => ({ relation: 'parent' as const, target })),
    ...clinics.filter(c => c.parent_clinic_id === clinic.id).sort(byName).map(target => ({ relation: 'child' as const, target })),
    ...clinics.filter(c => associated.includes(c.id)).sort(byName).map(target => ({ relation: 'peer' as const, target })),
  ], [clinics, clinic.id, clinic.parent_clinic_id, associated])
  const hasParent = rows.some(r => r.relation === 'parent')
  const subtree = useMemo(() => descendantIds(clinics, clinic.id, c => c.parent_clinic_id), [clinics, clinic.id])

  const mutate = async (action: () => Promise<ServiceResult>) => {
    setMenu(null)
    setAdding(null)
    await run(action)
    invalidate('clinics')
  }

  const link = (relation: Relation, id: string) => mutate(() =>
    relation === 'parent' ? updateClinic(clinic.id, { parent_clinic_id: id })
    : relation === 'child' ? updateClinic(id, { parent_clinic_id: clinic.id })
    : updateClinic(clinic.id, { associated_clinic_ids: [...associated, id] }))

  const unlink = (relation: Relation, id: string) => mutate(() =>
    relation === 'parent' ? updateClinic(clinic.id, { parent_clinic_id: null })
    : relation === 'child' ? updateClinic(id, { parent_clinic_id: null })
    : updateClinic(clinic.id, { associated_clinic_ids: associated.filter(a => a !== id) }))

  const excluded = (c: AdminClinic) =>
    pick === 'peer' ? c.id === clinic.id || associated.includes(c.id)
    : subtree.has(c.id) || (pick === 'child' && (!!c.parent_clinic_id || descendantIds(clinics, c.id, x => x.parent_clinic_id).has(clinic.id)))

  const addItems: ContextMenuItem[] = (Object.keys(RELATIONS) as Relation[])
    .filter(relation => relation !== 'parent' || !hasParent)
    .map(relation => ({ key: relation, label: RELATIONS[relation].add, icon: RELATIONS[relation].icon, onAction: () => setAdding(relation) }))

  return (
    <section className="mt-4">
      <div className={INSET}>
        <SectionHeader action={<SectionMenu items={addItems} label="Related cluster actions" />}>Related clusters</SectionHeader>
        {error && <ErrorDisplay className="mb-2" message={error} />}
        {rows.length === 0 && <p className="py-3 text-[10pt] text-tertiary">No related clusters.</p>}
      </div>
      <div className={busy ? 'opacity-50 pointer-events-none' : undefined}>
        {rows.map(({ relation, target }) => (
          <ListItemRow
            key={`${relation}:${target.id}`}
            onClick={() => onSelectClinic(target)}
            className={CLUSTER_ROW}
            center={<ClusterLines title={target.name} sub={[RELATIONS[relation].label, target.uics.join(', ')].filter(Boolean).join(' · ')} />}
            right={<RowMoreButton onMore={rect => setMenu({ relation, target, rect })} />}
          />
        ))}
      </div>

      {menu && (
        <AnchoredMenu
          isOpen
          layout="list"
          anchorRect={menu.rect}
          items={[
            { key: 'open', label: 'Open cluster', icon: ChevronRight, onAction: () => onSelectClinic(menu.target) },
            { key: 'remove', label: RELATIONS[menu.relation].remove, icon: Trash2, destructive: true, onAction: () => void unlink(menu.relation, menu.target.id) },
          ]}
          onClose={() => setMenu(null)}
        />
      )}

      <PaneStack
        isOpen={adding !== null}
        onClose={() => setAdding(null)}
        initial={{ key: 'pick' }}
        width={320}
        screens={{
          pick: {
            title: RELATIONS[pick].add,
            flush: true,
            searchPlaceholder: 'Search by name or UIC...',
            render: (_p, _nav, filter) => (
              <ClusterPickList clinics={clinics} filter={filter} exclude={excluded} onPick={id => void link(pick, id)} icon={Plus} />
            ),
            footer: (
              <FooterPill>
                <ActionButton
                  icon={Plus}
                  label={RELATIONS[pick].create}
                  onClick={() => {
                    setAdding(null)
                    onCreateRelatedCluster(prefillFor(pick, clinic.id))
                  }}
                />
              </FooterPill>
            ),
          },
        }}
      />
    </section>
  )
}
