import { useMemo, useState, forwardRef, useImperativeHandle } from 'react'
import { SearchInput } from '@/Components/primitives/SearchInput'
import { EmptyState } from '@/Components/primitives/EmptyState'
import { PdfPreview } from '@/Components/primitives/PdfPreview'
import { TreeRow, TreeRowCount } from '@/Components/primitives/TreeRow'
import type { CardMorphHost } from '@/Components/primitives/OverlayStack'
import { usePropertyStore } from '../../stores/usePropertyStore'
import { useDA2062Export } from '../../Hooks/useDA2062Export'
import type { SubHandReceipt } from '../../Utilities/subHandReceipt'
import type { HolderInfo, LocalPropertyItem } from '../../Types/PropertyTypes'

export interface SubHandReceiptHandle {
  exportReceipt: () => void
}

interface SubHandReceiptPanelProps {
  receipt: SubHandReceipt | null
  fromHolder: HolderInfo
  onView: (item: LocalPropertyItem) => void
  cardHost?: CardMorphHost
}

export const SubHandReceiptPanel = forwardRef<SubHandReceiptHandle, SubHandReceiptPanelProps>(
  function SubHandReceiptPanel({ receipt, fromHolder, onView, cardHost }, ref) {
  const items = usePropertyStore((s) => s.items)
  const { exportDA2062, da2062Preview, downloadDA2062, clearDA2062Preview, status: da2062Status } = useDA2062Export()

  const exportReceipt = () => {
    if (!receipt) return
    void exportDA2062({
      items: receipt.groups.flatMap((g) => g.lines).map((l) => ({
        name: l.name,
        nomenclature: l.nomenclature,
        nsn: l.nsn,
        serial_number: l.serialNumber,
        quantity: l.quantity,
        unit_of_issue: l.unitOfIssue,
      })),
      fromHolder,
      toHolder: receipt.holder,
      handReceiptNumber: `SUB ${(receipt.holder.lastName ?? receipt.holder.displayName).toUpperCase()}`,
      date: new Date().toLocaleDateString(),
    })
  }
  useImperativeHandle(ref, () => ({ exportReceipt }))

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
    const groups = receipt?.groups ?? []
    if (!q) return groups
    return groups
      .map((g) => ({
        ...g,
        lines: g.lines.filter(
          (l) =>
            l.name.toLowerCase().includes(q) ||
            (l.nsn?.toLowerCase().includes(q) ?? false) ||
            (l.serialNumber?.toLowerCase().includes(q) ?? false),
        ),
      }))
      .filter((g) => g.lines.length > 0)
  }, [receipt, q])

  if (!receipt || receipt.itemCount === 0) {
    return <EmptyState variant="surface" title="Nothing signed to this member" className="py-8" />
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-2 pl-[calc(var(--inset-l)-4px)] pr-[calc(var(--inset-r)-4px)]">
        <SearchInput value={query} onChange={setQuery} placeholder="Search this sub hand receipt" />
      </div>

      {shownGroups.length === 0 && q && <EmptyState variant="gate" title="No matches" />}

      <div className="flex flex-col py-1">
        {shownGroups.map((g) => {
          const container = g.skoId ? items.find((i) => i.id === g.skoId) ?? null : null
          const isCollapsed = collapsed.has(g.key)
          const rows = (depth: number) =>
            g.lines.map((l) => {
              const it = items.find((i) => i.id === l.itemId)
              return (
                <TreeRow
                  key={l.itemId}
                  depth={depth}
                  title={l.name}
                  sub={[l.nomenclature, l.nsn, l.serialNumber && `SN ${l.serialNumber}`]}
                  onTap={it ? () => onView(it) : undefined}
                  trailing={<TreeRowCount>{l.quantity}</TreeRowCount>}
                />
              )
            })
          if (g.title === null) return <div key={g.key}>{rows(0)}</div>
          return (
            <div key={g.key}>
              <TreeRow
                expanded={!isCollapsed}
                onToggle={() => toggle(g.key)}
                title={g.title}
                sub={[container?.lin && `LIN ${container.lin}`]}
                emphasis
                onTap={container ? () => onView(container) : undefined}
              />
              {!isCollapsed && rows(1)}
            </div>
          )
        })}
      </div>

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
