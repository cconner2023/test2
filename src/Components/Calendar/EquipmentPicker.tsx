import { useMemo, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import type { MenuCardRow, SearchLevelSpec } from '@/Components/primitives/ContextMenu'
import type { PropertyItemOption } from './EventForm'

interface EquipmentPickerProps {
  items: readonly PropertyItemOption[]
  selectedIds: readonly string[]
  onChange: (ids: string[]) => void
}

export function EquipmentPicker({ items, selectedIds, onChange }: EquipmentPickerProps) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])

  const summary = useMemo(
    () => items.filter(i => selectedSet.has(i.id)).map(i => i.name).join(' · '),
    [items, selectedSet],
  )

  const search = useMemo<SearchLevelSpec>(() => ({
    title: 'Equipment',
    placeholder: 'Search equipment…',
    emptyText: 'No equipment matches',
    multi: true,
    rows: (filter) => {
      const q = filter.trim().toLowerCase()
      const matched = q
        ? items.filter(i =>
            i.name.toLowerCase().includes(q)
            || (i.nsn ?? '').toLowerCase().includes(q)
            || (i.serial_number ?? '').toLowerCase().includes(q))
        : items
      return matched.map<MenuCardRow>(i => ({
        id: i.id,
        label: i.name,
        sub: [i.nsn ? `NSN ${i.nsn}` : null, i.serial_number].filter(Boolean).join(' · ') || undefined,
        selected: selectedSet.has(i.id),
      }))
    },
    onPick: (row) => {
      if (selectedSet.has(row.id)) onChange(selectedIds.filter(x => x !== row.id))
      else onChange([...selectedIds, row.id])
    },
  }), [items, selectedSet, selectedIds, onChange])

  return (
    <div className="block border-b border-primary/6 last:border-b-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`w-full bg-transparent px-4 py-3 text-left text-base md:text-sm flex items-center justify-between gap-3 focus:outline-none ${summary ? 'text-primary' : 'text-tertiary'}`}
      >
        <span className="truncate">{summary || 'Equipment'}</span>
        <ChevronDown size={16} className="shrink-0 text-tertiary" />
      </button>
      <AnchoredMenu
        isOpen={open}
        anchorRect={null}
        anchorRef={triggerRef}
        layout="list"
        items={[]}
        rootSearch={search}
        onClose={() => setOpen(false)}
      />
    </div>
  )
}
