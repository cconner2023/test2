import { useMemo, useRef, useState } from 'react'
import { ChevronDown, UserPlus } from 'lucide-react'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import type { MenuCardRow, SearchLevelSpec } from '@/Components/primitives/ContextMenu'

export type Party =
  | { kind: 'member'; id: string; displayName: string }
  | { kind: 'external'; name: string }

/** The display string for a party — the single source both the picker row and any
 *  string-only payload (operator / mechanic / TC) read. Empty string when unset. */
export function partyLabel(p: Party | null): string {
  if (!p) return ''
  return p.kind === 'member' ? p.displayName : p.name
}

type Member = { id: string; displayName: string }

const EXTERNAL_ROW = '__external__'

interface PartyPickerProps {
  /** Cluster roster — anything with an id + displayName (HolderInfo / mapped medic). */
  members: Member[]
  value: Party | null
  /** Null clears the selection (re-tapping the picked member) — every consumer
   *  holds `Party | null`, so this is safe. */
  onChange: (party: Party | null) => void
  /** Row placeholder shown when nothing is picked (e.g. "Operator", "Sign to…"). */
  placeholder: string
  /** Picker overlay / drill-screen title. Defaults to `placeholder`. */
  title?: string
  searchPlaceholder?: string
  /** Placeholder for the add-outside-cluster input. */
  externalPlaceholder?: string
  /** Offer the free-text outside-cluster path. Default true. */
  allowExternal?: boolean
}

export function PartyPicker({
  members,
  value,
  onChange,
  placeholder,
  title = placeholder,
  searchPlaceholder = 'Search members…',
  externalPlaceholder = 'Outside cluster',
  allowExternal = true,
}: PartyPickerProps) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const selectedId = value?.kind === 'member' ? value.id : null
  const label = partyLabel(value)
  const externalSub = externalPlaceholder.replace(/…$/, '')

  const search = useMemo<SearchLevelSpec>(() => ({
    title,
    placeholder: allowExternal ? `${searchPlaceholder.replace(/…$/, '')} or type a name…` : searchPlaceholder,
    emptyText: 'No members match.',
    rowVariant: 'personnel',
    rows: (filter) => {
      const q = filter.trim().toLowerCase()
      const rows: MenuCardRow[] = (q ? members.filter((m) => m.displayName.toLowerCase().includes(q)) : members)
        .map((m) => ({ id: m.id, label: m.displayName, selected: m.id === selectedId }))
      if (allowExternal && !q && value?.kind === 'external') {
        rows.unshift({ id: EXTERNAL_ROW, label: value.name, sub: externalSub, selected: true })
      }
      return rows
    },
    onPick: (row) => {
      if (row.id === EXTERNAL_ROW) { onChange(null); return }
      if (row.id === selectedId) { onChange(null); return }
      const m = members.find((x) => x.id === row.id)
      if (m) onChange({ kind: 'member', id: m.id, displayName: m.displayName })
    },
    ...(allowExternal
      ? {
          actions: (filter) => {
            const typed = filter.trim()
            if (!typed) return []
            if (members.some((m) => m.displayName.toLowerCase() === typed.toLowerCase())) return []
            return [{
              key: EXTERNAL_ROW,
              label: `Add “${typed}”`,
              icon: UserPlus,
              onAction: () => onChange({ kind: 'external', name: typed }),
            }]
          },
        }
      : {}),
  }), [title, allowExternal, searchPlaceholder, externalSub, members, value, selectedId, onChange])

  return (
    <div className="block border-b border-primary/6 last:border-b-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`w-full bg-transparent px-4 py-3 text-left text-base md:text-sm flex items-center justify-between gap-3 focus:outline-none ${
          label ? 'text-primary' : 'text-tertiary'
        }`}
      >
        <span className="truncate">{label || placeholder}</span>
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
