import { useMemo, useState, forwardRef, useImperativeHandle } from 'react'
import { Eye, Pencil, Trash2, PackageCheck } from 'lucide-react'
import { SearchInput } from '@/Components/primitives/SearchInput'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { EmptyState } from '@/Components/primitives/EmptyState'
import { FillBar } from '@/Components/primitives/FillBar'
import { PdfPreview } from '@/Components/primitives/PdfPreview'
import { TreeRow, TreeRowCount } from '@/Components/primitives/TreeRow'
import { UnderlineTabs } from '@/Components/primitives/UnderlineTabs'
import type { CardMorphHost } from '@/Components/primitives/OverlayStack'
import { usePropertyStore } from '../../stores/usePropertyStore'
import { useDA2062Export } from '../../Hooks/useDA2062Export'
import { groupAuthorized } from '../../Utilities/propertyAuthorized'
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
  onDelete: (item: LocalPropertyItem) => void
  onView: (item: LocalPropertyItem) => void
  scope: AuthScope
  onScopeChange: (s: AuthScope) => void
  stagedTurnInIds?: Set<string>
  cardHost?: CardMorphHost
}

export const PropertyAuthorizedPanel = forwardRef<PropertyAuthorizedHandle, PropertyAuthorizedPanelProps>(
  function PropertyAuthorizedPanel({ onEdit, onDelete, onView, scope, onScopeChange, stagedTurnInIds, cardHost }, ref) {
  const items = usePropertyStore((s) => s.items)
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

  const [menu, setMenu] = useState<{ item: LocalPropertyItem; rect: DOMRect } | null>(null)
  const openMenu = (item: LocalPropertyItem, rect: DOMRect) => setMenu({ item, rect })

  if (trackedCount === 0 && linCount === 0) {
    return (
      <EmptyState
        variant="surface"
        title="No hand receipt"
        className="py-8"
      />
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
                onOpenMenu={container ? (rect) => openMenu(container, rect) : undefined}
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
                      onOpenMenu={comp ? (rect) => openMenu(comp, rect) : undefined}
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
            { key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onAction: () => onDelete(menu.item) },
          ]}
        />
      )}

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
