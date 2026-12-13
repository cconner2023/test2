
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { Check, Trash2, Layers } from 'lucide-react'
import { TextInput } from '@/Components/primitives/FormInputs'
import { FooterPill } from '@/Components/primitives/FooterPill'
import { SectionMenu } from '@/Components/primitives/SectionMenu'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { type ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { PaneStack } from '@/Components/primitives/PaneStack'
import { CardGroupBand } from '@/Components/primitives/Section'
import type { StackScreen } from '@/Components/stackNav'
import { HQ_BUCKET } from '../Utilities/subCluster'
import { SkeletonRows } from '@/Components/primitives/Skeleton'
import { INSET } from '@/Components/primitives/rowDensity'
import type { SubCluster } from '../lib/subClusterService'

export const BARE_GROUP = '__bare__'

export interface ExtraRosterGroup<T> {
  id: string
  name: string
  items: T[]
}

interface Group<T> {
  id: string
  name: string
  items: T[]
  bare?: boolean
  subUnit: SubCluster | null
}

interface ClusterRosterSectionProps<T> {
  title?: string
  subUnits: SubCluster[]
  members: T[]
  subUnitIdOf: (member: T) => string | null | undefined
  extraGroups?: ExtraRosterGroup<T>[]
  renderItem: (member: T, groupId: string) => ReactNode
  onCreateSubUnit?: (name: string) => Promise<boolean>
  onRenameSubUnit?: (id: string, name: string) => Promise<boolean>
  onDeleteSubUnit?: (id: string) => Promise<boolean>
  addActions?: ContextMenuItem[]
  itemsClassName?: string
  cardClassName?: string
  headerClassName?: string
  children?: ReactNode
  loading?: boolean
  emptyText?: string
  className?: string
}

export function ClusterRosterSection<T>({
  title = 'Roster',
  subUnits,
  members,
  subUnitIdOf,
  extraGroups,
  renderItem,
  onCreateSubUnit,
  onRenameSubUnit,
  onDeleteSubUnit,
  addActions,
  itemsClassName,
  cardClassName = 'rounded-2xl bg-themewhite2 overflow-hidden',
  headerClassName = '',
  children,
  loading = false,
  emptyText = 'No members assigned',
  className = 'mt-4',
}: ClusterRosterSectionProps<T>) {
  const [pane, setPane] = useState<{ mode: 'add' } | { mode: 'edit'; sc: SubCluster } | null>(null)
  const [pendingDelete, setPendingDelete] = useState<SubCluster | null>(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)

  const canManage = !!(onCreateSubUnit && onRenameSubUnit && onDeleteSubUnit)

  const groups = useMemo<Group<T>[]>(() => {
    const out: Group<T>[] = []
    if (subUnits.length === 0) {
      out.push({ id: BARE_GROUP, name: '', items: members, subUnit: null, bare: true })
    } else {
      const known = new Set(subUnits.map(s => s.id))
      const byKey = new Map<string, T[]>()
      for (const m of members) {
        const raw = subUnitIdOf(m)
        const key = raw && known.has(raw) ? raw : HQ_BUCKET
        const arr = byKey.get(key)
        if (arr) arr.push(m)
        else byKey.set(key, [m])
      }
      for (const s of subUnits) {
        out.push({ id: s.id, name: s.name, items: byKey.get(s.id) ?? [], subUnit: s })
      }
      const hq = byKey.get(HQ_BUCKET)
      if (hq?.length) out.push({ id: HQ_BUCKET, name: 'HQ / Unassigned', items: hq, subUnit: null })
    }
    for (const g of extraGroups ?? []) {
      if (g.items.length === 0) continue
      out.push({ id: g.id, name: g.name, items: g.items, subUnit: null })
    }
    return out
  }, [subUnits, members, subUnitIdOf, extraGroups])

  const saveAdd = async () => {
    const name = draft.trim()
    if (!name || busy || !onCreateSubUnit) return
    setBusy(true)
    const ok = await onCreateSubUnit(name)
    setBusy(false)
    if (ok) setPane(null)
  }

  const editTarget = pane?.mode === 'edit' ? pane.sc : null

  const saveEdit = async () => {
    const name = draft.trim()
    if (!name || busy || !editTarget || !onRenameSubUnit) return
    setBusy(true)
    const ok = await onRenameSubUnit(editTarget.id, name)
    setBusy(false)
    if (ok) setPane(null)
  }

  const confirmDelete = async () => {
    if (!pendingDelete || busy || !onDeleteSubUnit) return
    setBusy(true)
    await onDeleteSubUnit(pendingDelete.id)
    setBusy(false)
    setPendingDelete(null)
  }

  const nameField = (onSave: () => void) => (
    <div className="py-3">
      <TextInput
        value={draft}
        onChange={setDraft}
        placeholder="Sub-unit (platoon / squad)"
        onKeyDown={(e) => { if (e.key === 'Enter') onSave() }}
      />
    </div>
  )

  const openAdd = useCallback(() => {
    setDraft('')
    setPane({ mode: 'add' })
  }, [])

  const openEdit = useCallback((sc: SubCluster) => {
    setDraft(sc.name)
    setPane({ mode: 'edit', sc })
  }, [])

  const closePane = () => { if (!busy) setPane(null) }

  const paneScreens: Record<string, StackScreen> = {
    add: {
      title: 'New sub-unit',
      rightFooter: draft.trim() && !busy ? (
        <FooterPill side="right">
          <ActionButton
            icon={Check}
            label="Add"
            variant="confirm"
            onClick={() => void saveAdd()}
          />
        </FooterPill>
      ) : undefined,
      render: () => nameField(() => void saveAdd()),
    },
    edit: {
      title: 'Sub-unit',
      footer: (
        <FooterPill>
          <ActionButton
            icon={Trash2}
            label="Delete"
            variant="danger"
            onClick={() => { const sc = editTarget; setPane(null); if (sc) setPendingDelete(sc) }}
          />
        </FooterPill>
      ),
      rightFooter: draft.trim() && !busy ? (
        <FooterPill side="right">
          <ActionButton
            icon={Check}
            label="Save"
            variant="confirm"
            onClick={() => void saveEdit()}
          />
        </FooterPill>
      ) : undefined,
      render: () => nameField(() => void saveEdit()),
    },
  }

  const menuItems = useMemo<ContextMenuItem[]>(() => {
    const items: ContextMenuItem[] = []
    if (canManage) items.push({ key: 'sub-unit', label: 'New sub-unit', icon: Layers, onAction: openAdd })
    for (const a of addActions ?? []) items.push(a)
    return items
  }, [canManage, addActions, openAdd])

  return (
    <section className={className}>
      <div className={`pb-2 flex items-center justify-between gap-2 ${headerClassName}`}>
        <p className="text-[9pt] font-semibold text-tertiary uppercase tracking-widest truncate">{title}</p>
        <SectionMenu items={menuItems} label={`${title} actions`} />
      </div>

      <div className={`relative @container/roster ${cardClassName}`}>
          {loading && members.length === 0 ? <SkeletonRows count={4} variant="text" /> : groups.map((g, idx) => {
            const rows = (
              <div className={itemsClassName}>
                {g.items.length === 0
                  ? <div className={g.bare ? `${INSET} py-3.5 text-[10pt] text-tertiary` : `${INSET} py-3 text-[9.5pt] text-tertiary/70`}>
                      {g.bare ? emptyText : 'No members'}
                    </div>
                  : g.items.map(m => renderItem(m, g.id))}
              </div>
            )
            if (g.bare) return <div key={g.id}>{rows}</div>

            return (
              <div key={g.id}>
                <CardGroupBand
                  first={idx === 0}
                  ariaLabel={`Edit ${g.name}`}
                  onClick={canManage && g.subUnit ? () => openEdit(g.subUnit!) : undefined}
                >
                  {g.name}
                </CardGroupBand>
                {rows}
              </div>
            )
          })}
          {children}
      </div>

      <PaneStack
        isOpen={!!pane}
        onClose={closePane}
        initial={{ key: pane?.mode ?? 'add' }}
        screens={paneScreens}
        loading={busy}
      />

      <ConfirmDialog
        visible={!!pendingDelete}
        title="Delete sub-unit?"
        subtitle={pendingDelete ? `"${pendingDelete.name}" — its members move to HQ / Unassigned. Property and events stay; they just lose the squad tag.` : undefined}
        confirmLabel="Delete"
        variant="danger"
        processing={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    </section>
  )
}
