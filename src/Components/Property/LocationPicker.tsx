import { useCallback, useMemo, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { INSET } from '@/Components/primitives/rowDensity'
import type { MenuCardRow, SearchLevelSpec } from '@/Components/primitives/ContextMenu'
import type { LocalPropertyLocation } from '../../Types/PropertyTypes'
import { ROOT_LOCATION_NAME } from '../../Types/PropertyTypes'
import { isRootLocation } from '../../lib/propertyLayout'
import { useRosterParties } from '../../Hooks/useRosterParties'
import { usePropertyStore } from '../../stores/usePropertyStore'

const TOP_ROW = '__top__'
const PERSONNEL = '__personnel__'
const CLEAR_ROW = '__clear__'
const HERE = 'here:'

interface LocationPickerProps {
  locations: LocalPropertyLocation[]
  value: string
  onChange: (value: string) => void
  placeholder: string
  title?: string
  contextId?: string | null
  topValue?: string | null
  hidden?: (loc: LocalPropertyLocation) => boolean
  canPick?: (value: string) => boolean
  includePersonnel?: boolean
  clearLabel?: string
}

export function LocationPicker({
  locations,
  value,
  onChange,
  placeholder,
  title = placeholder,
  contextId,
  topValue,
  hidden,
  canPick,
  includePersonnel = true,
  clearLabel,
}: LocationPickerProps) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const roster = useRosterParties()
  const storeRootId = usePropertyStore((s) => s.rootLocationId)

  const tree = useMemo(() => {
    const root = locations.find(isRootLocation) ?? null
    const rootId = root?.id ?? storeRootId ?? null
    const top = topValue === undefined ? rootId : topValue
    const visible = locations.filter((l) => l.id !== rootId && !l.deleted_at && l.name !== ROOT_LOCATION_NAME && !hidden?.(l))
    const byId = new Map(visible.map((l) => [l.id, l]))
    const parentOf = (l: LocalPropertyLocation): string | null =>
      l.parent_id && l.parent_id !== rootId && byId.has(l.parent_id) ? l.parent_id : null
    const children = new Map<string | null, LocalPropertyLocation[]>()
    const members: LocalPropertyLocation[] = []
    for (const l of visible) {
      const p = parentOf(l)
      if (p === null && l.holder_user_id) {
        if (includePersonnel) members.push(l)
        continue
      }
      const arr = children.get(p)
      if (arr) arr.push(l)
      else children.set(p, [l])
    }
    const order = (a: LocalPropertyLocation, b: LocalPropertyLocation) => {
      const al = a.kind === 'level', bl = b.kind === 'level'
      if (al && bl) return (a.ordinal ?? 0) - (b.ordinal ?? 0)
      if (al !== bl) return al ? -1 : 1
      return a.name.localeCompare(b.name)
    }
    for (const arr of children.values()) arr.sort(order)
    const nameOf = (l: LocalPropertyLocation) =>
      l.holder_user_id && parentOf(l) === null
        ? roster.find((m) => m.id === l.holder_user_id)?.displayName ?? l.name
        : l.name
    members.sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
    const memberIds = new Set(members.map((m) => m.id))
    const chain = (id: string | null | undefined): LocalPropertyLocation[] => {
      const out: LocalPropertyLocation[] = []
      let cur = id ? byId.get(id) : undefined
      while (cur) {
        out.unshift(cur)
        const p = parentOf(cur)
        cur = p ? byId.get(p) : undefined
      }
      return out
    }
    const inPersonnel = (id: string | null | undefined) => {
      const first = chain(id)[0]
      return !!first && memberIds.has(first.id)
    }
    return { rootId, top, byId, children, members, nameOf, chain, inPersonnel, memberIds }
  }, [locations, storeRootId, topValue, hidden, includePersonnel, roster])

  const pickable = useCallback((v: string) => (canPick ? canPick(v) : true), [canPick])

  const labelFor = useCallback((v: string) => {
    if (!v && tree.top !== '') return ''
    if (v === tree.top || (v && v === tree.rootId)) return 'Top level'
    const loc = tree.byId.get(v)
    return loc ? tree.nameOf(loc) : ''
  }, [tree])

  const pathFor = useCallback((loc: LocalPropertyLocation) => {
    const names = tree.chain(loc.id).slice(0, -1).map(tree.nameOf)
    if (tree.inPersonnel(loc.id)) names.unshift('Personnel')
    return names.join(' › ')
  }, [tree])

  const searchRows = useCallback((q: string): MenuCardRow[] => {
    const rows: MenuCardRow[] = []
    if (tree.top !== null && 'top level'.includes(q) && pickable(tree.top)) {
      rows.push({ id: TOP_ROW, label: 'Top level', selected: value === tree.top })
    }
    const all = [...tree.byId.values()]
      .filter((l) => pickable(l.id) && tree.nameOf(l).toLowerCase().includes(q))
      .filter((l) => includePersonnel || !tree.inPersonnel(l.id))
      .sort((a, b) => tree.nameOf(a).localeCompare(tree.nameOf(b)))
    for (const l of all) rows.push({ id: l.id, label: tree.nameOf(l), sub: pathFor(l) || undefined, selected: value === l.id })
    return rows
  }, [tree, pickable, value, pathFor, includePersonnel])

  const pick = useCallback((row: MenuCardRow) => {
    const id = row.id.startsWith(HERE) ? row.id.slice(HERE.length) : row.id
    onChange(id === CLEAR_ROW ? '' : id === TOP_ROW ? tree.top ?? '' : id)
  }, [onChange, tree])

  const childRow = useCallback((l: LocalPropertyLocation, build: (id: string | null) => SearchLevelSpec): MenuCardRow | null => {
    const kids = tree.children.get(l.id)
    if (!kids?.length && !pickable(l.id)) return null
    return {
      id: l.id,
      label: tree.nameOf(l),
      sub: kids?.length ? `${kids.length} inside` : undefined,
      selected: value === l.id,
      drill: kids?.length ? build(l.id) : undefined,
    }
  }, [tree, value, pickable])

  const levelSpec = useCallback(function build(nodeId: string | null): SearchLevelSpec {
    const isTop = nodeId === null
    const isPersonnel = nodeId === PERSONNEL
    const node = !isTop && !isPersonnel ? tree.byId.get(nodeId) : undefined
    const levelTitle = isTop ? title : isPersonnel ? 'Personnel' : node ? tree.nameOf(node) : title
    return {
      title: levelTitle,
      placeholder: 'Search locations…',
      emptyText: 'No locations match.',
      rowVariant: isPersonnel ? 'personnel' : 'card',
      rows: (filter) => {
        const q = filter.trim().toLowerCase()
        if (q) return searchRows(q)
        const rows: MenuCardRow[] = []
        if (isTop) {
          if (clearLabel) rows.push({ id: CLEAR_ROW, label: clearLabel, selected: !value })
          if (tree.top !== null && pickable(tree.top)) rows.push({ id: TOP_ROW, label: 'Top level', sub: 'Choose this level', selected: value === tree.top })
          for (const l of tree.children.get(null) ?? []) { const r = childRow(l, build); if (r) rows.push(r) }
          if (tree.members.length) rows.push({ id: PERSONNEL, label: 'Personnel', sub: `${tree.members.length} members`, drill: build(PERSONNEL) })
          return rows
        }
        if (isPersonnel) {
          for (const l of tree.members) { const r = childRow(l, build); if (r) rows.push(r) }
          return rows
        }
        if (node && pickable(node.id)) rows.push({ id: HERE + node.id, label: tree.nameOf(node), sub: 'Choose this location', selected: value === node.id })
        for (const l of tree.children.get(nodeId) ?? []) { const r = childRow(l, build); if (r) rows.push(r) }
        return rows
      },
      onPick: (row) => {
        if (row.id !== PERSONNEL) pick(row)
      },
    }
  }, [tree, title, searchRows, pickable, value, childRow, pick, clearLabel])

  const rootSearch = useMemo(() => levelSpec(null), [levelSpec])

  const initialStack = useMemo<SearchLevelSpec[]>(() => {
    const anchor = contextId === undefined ? value : contextId
    if (!anchor) return []
    const ancestors = tree.chain(anchor).slice(0, -1)
    const stack: SearchLevelSpec[] = []
    if (tree.inPersonnel(anchor)) stack.push(levelSpec(PERSONNEL))
    for (const a of ancestors) stack.push(levelSpec(a.id))
    return stack
  }, [contextId, value, tree, levelSpec])

  const label = labelFor(value)

  return (
    <div className="block border-b border-primary/6 last:border-b-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`w-full bg-transparent ${INSET} py-3 text-left text-base md:text-sm flex items-center justify-between gap-3 focus:outline-none ${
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
        rootSearch={rootSearch}
        initialStack={initialStack}
        onClose={() => setOpen(false)}
      />
    </div>
  )
}
