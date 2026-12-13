import { useMemo, useState, forwardRef, useImperativeHandle } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Eye, Pencil, Trash2, PackageCheck } from 'lucide-react'
import { SearchInput } from '@/Components/primitives/SearchInput'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { EmptyState } from '@/Components/primitives/EmptyState'
import { FillBar } from '@/Components/primitives/FillBar'
import { PdfPreview } from '@/Components/primitives/PdfPreview'
import { TreeRow, TreeRowCount } from '@/Components/primitives/TreeRow'
import { UnderlineTabs } from '@/Components/primitives/UnderlineTabs'
import type { CardMorphHost } from '@/Components/primitives/OverlayStack'
import { usePropertyStore } from '../../stores/usePropertyStore'
import { useDA2062Export } from '../../Hooks/useDA2062Export'
import { groupAuthorized, isAuthTarget, lineKeyOf } from '../../Utilities/propertyAuthorized'
import type { DA2062Params } from '../../Utilities/DA2062Export'
import type { HolderInfo, LocalPropertyItem } from '../../Types/PropertyTypes'

export type AuthScope = 'all' | 'short'

export interface PropertyAuthorizedHandle {
  exportAnnex: () => void
}

function annexHolder(displayName: string): HolderInfo {
  return { id: '', rank: null, firstName: null, lastName: null, displayName }
}

interface PropertyAuthorizedPanelProps {
  onClose?: () => void
  onEdit: (item: LocalPropertyItem) => void
  onView: (item: LocalPropertyItem) => void
  scope: AuthScope
  onScopeChange: (s: AuthScope) => void
  stagedTurnInIds?: Set<string>
  cardHost?: CardMorphHost
}

export const PropertyAuthorizedPanel = forwardRef<PropertyAuthorizedHandle, PropertyAuthorizedPanelProps>(
  function PropertyAuthorizedPanel({ onEdit, onView, scope, onScopeChange, stagedTurnInIds, cardHost }, ref) {
  const { items, editItem, removeItem } = usePropertyStore(
    useShallow((s) => ({ items: s.items, editItem: s.editItem, removeItem: s.removeItem })),
  )
  const { exportDA2062, da2062Preview, downloadDA2062, clearDA2062Preview, status: da2062Status } = useDA2062Export()

  const { groups: allGroups, trackedCount, linCount } = useMemo(
    () => groupAuthorized(items, stagedTurnInIds),
    [items, stagedTurnInIds],
  )

  const groups = useMemo(
    () =>
      scope === 'all'
        ? allGroups
        : allGroups
            .map((g) => ({
              ...g,
              lines: g.lines.filter((l) => l.short > 0).sort((a, b) => b.short - a.short),
            }))
            .filter((g) => g.lines.length > 0),
    [allGroups, scope],
  )

  const exportAnnex = () => {
    const params: DA2062Params = {
      items: allGroups
        .filter((g) => g.skoId !== null)
        .flatMap((g) => g.lines)
        .filter((l) => l.short > 0)
        .sort((a, b) => b.short - a.short)
        .map((l) => {
          const pack = l.packSize && l.packSize > 1 ? l.packSize : 1
          const desc = l.nomenclature || l.name
          return {
            name: l.name,
            nomenclature: pack > 1 ? `${desc} (SHORT ${l.short} EA)` : l.nomenclature,
            nsn: l.nsn,
            serial_number: l.serialNumber,
            quantity: Math.ceil(l.short / pack),
            quantity_authorized: l.authorized,
            unit_of_issue: l.unitOfIssue,
          }
        }),
      fromHolder: annexHolder('SHORTAGE ANNEX'),
      toHolder: annexHolder('SUPPLY'),
      handReceiptNumber: 'SHORTAGE ANNEX',
      date: new Date().toLocaleDateString(),
    }
    void exportDA2062(params)
  }
  useImperativeHandle(ref, () => ({ exportAnnex }))

  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()

  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const toggle = (key: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const shownGroups = useMemo(() => {
    if (!q) return groups
    return groups
      .map((g) => ({
        ...g,
        lines: g.lines.filter(
          (l) =>
            l.name.toLowerCase().includes(q) ||
            (l.nsn?.toLowerCase().includes(q) ?? false) ||
            (l.lin?.toLowerCase().includes(q) ?? false),
        ),
      }))
      .filter((g) => g.lines.length > 0)
  }, [groups, q])

  const [menu, setMenu] = useState<{ item: LocalPropertyItem; kind: 'lin' | 'component'; rect: DOMRect } | null>(null)
  const openMenu = (item: LocalPropertyItem, kind: 'lin' | 'component', rect: DOMRect) => setMenu({ item, kind, rect })

  const deleteComponent = async (comp: LocalPropertyItem) => {
    const key = lineKeyOf(comp)
    const members = items.filter(
      (i) => !i.deleted_at && !i.turned_in_at && i.parent_item_id === comp.parent_item_id && lineKeyOf(i) === key,
    )
    for (const m of members) {
      if (isAuthTarget(m)) await removeItem(m.id)
      else await editItem(m.id, { parent_item_id: null, lin: null, quantity_authorized: null })
    }
  }

  const [pendingDeleteLin, setPendingDeleteLin] = useState<LocalPropertyItem | null>(null)
  const confirmDeleteLin = async () => {
    const lin = pendingDeleteLin
    setPendingDeleteLin(null)
    if (!lin) return
    for (const child of items.filter((i) => i.parent_item_id === lin.id && !i.deleted_at && !i.turned_in_at)) {
      if (isAuthTarget(child)) await removeItem(child.id)
      else await editItem(child.id, { parent_item_id: null, lin: null, quantity_authorized: null })
    }
    await removeItem(lin.id)
  }

  if (trackedCount === 0 && linCount === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-8 px-6 text-center">
        <p className="text-sm text-secondary">No hand receipt yet.</p>
        <p className="text-[10pt] text-tertiary max-w-[260px]">
          Start by adding the <span className="font-medium">LINs</span> you're signed for with the{' '}
          <span className="font-medium">+</span> above — then assign your items to each. Or import a
          property CSV with a <span className="font-medium">Quantity Authorized</span> column.
        </p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-2 pl-[calc(var(--inset-l)-4px)] pr-[calc(var(--inset-r)-4px)]">
        <UnderlineTabs
          tabs={[{ key: 'all' as AuthScope, label: 'All' }, { key: 'short' as AuthScope, label: 'Short' }]}
          value={scope}
          onChange={onScopeChange}
          ariaLabel="Hand receipt scope"
        />
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder={scope === 'short' ? 'Search shortages' : 'Search authorized items'}
        />
      </div>

      {shownGroups.length === 0 && (q || scope === 'short') && (
        <EmptyState
          variant="gate"
          icon={q ? undefined : <PackageCheck className="w-10 h-10 text-themegreen" />}
          title={q ? 'No matches' : 'Fully stocked'}
          subtitle={q ? undefined : 'Nothing is short of its authorized quantity.'}
        />
      )}

      <div className="flex flex-col py-1">
        {shownGroups.map((g) => {
          const key = g.skoId ?? '__top__'
          const container = g.skoId ? items.find((i) => i.id === g.skoId) ?? null : null
          const isCollapsed = collapsed.has(key)
          return (
            <div key={key}>
              <TreeRow
                expanded={!isCollapsed}
                onToggle={() => toggle(key)}
                title={g.skoName ?? 'Custom'}
                sub={[container?.lin && `LIN ${container.lin}`]}
                emphasis
                onTap={container ? () => onView(container) : undefined}
                trailing={
                  scope === 'short'
                    ? <TreeRowCount tone="short">-{g.lines.reduce((s, l) => s + l.short, 0)}</TreeRowCount>
                    : g.authorizedBaseTotal > 0
                      ? <FillBar percent={g.fillPercent} className="w-28 shrink-0" />
                      : undefined
                }
                onOpenMenu={container ? (rect) => openMenu(container, 'lin', rect) : undefined}
                menuLabel="LIN actions"
              />

              {!isCollapsed &&
                g.lines.map((l) => {
                  const comp = items.find((i) => i.id === l.itemId)
                  return (
                    <TreeRow
                      key={l.itemId}
                      depth={1}
                      title={l.name}
                      sub={[l.nomenclature, l.nsn]}
                      onTap={comp ? () => onView(comp) : undefined}
                      trailing={
                        scope === 'short'
                          ? <TreeRowCount tone="short">-{l.short}</TreeRowCount>
                          : <TreeRowCount>{l.onHand} / {l.authorizedBase}</TreeRowCount>
                      }
                      onOpenMenu={comp ? (rect) => openMenu(comp, 'component', rect) : undefined}
                      menuLabel="Line actions"
                    />
                  )
                })}
            </div>
          )
        })}
      </div>

      {menu && (
        <AnchoredMenu
          isOpen
          anchorRect={menu.rect}
          onClose={() => setMenu(null)}
          layout="list"
          align="right"
          items={[
            { key: 'view', label: 'View', icon: Eye, onAction: () => onView(menu.item) },
            { key: 'edit', label: 'Edit', icon: Pencil, onAction: () => onEdit(menu.item) },
            menu.kind === 'lin'
              ? { key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onAction: () => setPendingDeleteLin(menu.item) }
              : { key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onAction: () => { void deleteComponent(menu.item) } },
          ]}
        />
      )}

      <ConfirmDialog
        visible={!!pendingDeleteLin}
        title="Remove this LIN from the hand receipt? Its items move to Unassigned (kept on-hand)."
        confirmLabel="Remove"
        variant="danger"
        onConfirm={confirmDeleteLin}
        onCancel={() => setPendingDeleteLin(null)}
      />

      <PdfPreview
        title="DA 2062"
        cardHost={cardHost}
        preview={da2062Preview}
        generating={da2062Status === 'generating'}
        onDownload={downloadDA2062}
        onClose={clearDA2062Preview}
      />
    </div>
  )
})
