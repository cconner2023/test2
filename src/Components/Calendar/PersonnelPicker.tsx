import { useMemo, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import type { MenuCardRow, SearchLevelSpec } from '@/Components/primitives/ContextMenu'

export interface MedicOption {
  id: string
  initials: string
  name: string
  credential?: string
  avatarId?: string | null
  firstName?: string | null
  lastName?: string | null
}

interface PersonnelPickerProps {
  medics: readonly MedicOption[]
  selectedIds: readonly string[]
  onChange: (ids: string[]) => void
}

export function PersonnelPicker({ medics, selectedIds, onChange }: PersonnelPickerProps) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])

  const summary = useMemo(
    () => medics.filter(m => selectedSet.has(m.id)).map(m => m.name).join(' · '),
    [medics, selectedSet],
  )

  const search = useMemo<SearchLevelSpec>(() => ({
    title: 'Personnel',
    placeholder: 'Search personnel…',
    emptyText: 'No personnel match',
    rowVariant: 'personnel',
    multi: true,
    rows: (filter) => {
      const q = filter.trim().toLowerCase()
      const matched = q
        ? medics.filter(m =>
            m.name.toLowerCase().includes(q)
            || (m.credential ?? '').toLowerCase().includes(q))
        : medics
      return matched.map<MenuCardRow>(m => ({
        id: m.id,
        label: m.name,
        sub: m.credential,
        selected: selectedSet.has(m.id),
      }))
    },
    onPick: (row) => {
      if (selectedSet.has(row.id)) onChange(selectedIds.filter(x => x !== row.id))
      else onChange([...selectedIds, row.id])
    },
  }), [medics, selectedSet, selectedIds, onChange])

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
        <span className="truncate">{summary || 'Personnel'}</span>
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
