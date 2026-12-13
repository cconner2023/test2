import { useState, useMemo, useCallback, type MouseEvent } from 'react'
import { ChevronRight, ChevronDown, MoreHorizontal } from 'lucide-react'
import type { LocalPropertyLocation, LocalPropertyItem, HolderInfo } from '../../Types/PropertyTypes'
import { itemAlert } from '../../Types/PropertyTypes'
import { itemPassesLens } from '../../Utilities/subCluster'
import { isLinContainer, isAuthTarget, isZoneShadow } from '../../Utilities/propertyAuthorized'

interface PropertyLocationTreeProps {
  locations: LocalPropertyLocation[]
  items: LocalPropertyItem[]
  clinicName?: string
  holders?: Map<string, HolderInfo>
  searchQuery?: string
  rootId?: string
  onSelectLocation: (location: LocalPropertyLocation) => void
  onSelectItem: (item: LocalPropertyItem) => void
  activeLocationId?: string | null
  onSelectAll?: () => void
  allSelected?: boolean
  currentUserId?: string | null
  subClusterLens?: string[] | null
  primaryClinicId?: string | null
  onOpenItemMenu?: (item: LocalPropertyItem, rect: DOMRect) => void
  onOpenLocationMenu?: (loc: LocalPropertyLocation, rect: DOMRect) => void
}

interface TreeNode {
  location: LocalPropertyLocation
  children: TreeNode[]
  items: LocalPropertyItem[]
}

const ROW_PR = 'pr-[20.5px] md:pr-[13.5px]'

export function PropertyLocationTree({
  locations,
  items: itemsRaw,
  clinicName,
  holders,
  searchQuery,
  rootId,
  onSelectLocation,
  onSelectItem,
  activeLocationId,
  onSelectAll,
  allSelected,
  currentUserId,
  subClusterLens,
  primaryClinicId,
  onOpenItemMenu,
  onOpenLocationMenu,
}: PropertyLocationTreeProps) {
  const items = useMemo(() => itemsRaw.filter((i) => !isLinContainer(i) && !isAuthTarget(i) && !isZoneShadow(i)), [itemsRaw])

  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set(['__personnel__']))
  const toggleCollapse = useCallback((id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const rowPadLeft = (depth: number) => `calc(var(--inset-l) - 2px + ${Math.min(depth, 2) * 16}px)`

  const { roots, unassignedItems, memberNodes, rootItems } = useMemo(() => {
    const childrenMap = new Map<string | null, LocalPropertyLocation[]>()
    for (const loc of locations) {
      const key = loc.parent_id ?? null
      const arr = childrenMap.get(key)
      if (arr) arr.push(loc)
      else childrenMap.set(key, [loc])
    }

    const presentIds = new Set(items.map((i) => i.id))
    const isNested = (i: LocalPropertyItem) => !!i.parent_item_id && presentIds.has(i.parent_item_id)

    const itemsByLocation = new Map<string | null, LocalPropertyItem[]>()
    for (const item of items) {
      if (isNested(item)) continue
      const key = item.location_id ?? null
      const arr = itemsByLocation.get(key)
      if (arr) arr.push(item)
      else itemsByLocation.set(key, [item])
    }

    function buildNode(loc: LocalPropertyLocation): TreeNode {
      const children = (childrenMap.get(loc.id) ?? [])
        .filter(l => !l.holder_user_id)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(buildNode)
      const nodeItems = (itemsByLocation.get(loc.id) ?? [])
        .sort((a, b) => a.name.localeCompare(b.name))
      return { location: loc, children, items: nodeItems }
    }

    if (rootId) {
      const scopedRoots = (childrenMap.get(rootId) ?? [])
        .filter(l => !l.holder_user_id)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(buildNode)
      const scopedItems = (itemsByLocation.get(rootId) ?? []).sort((a, b) => a.name.localeCompare(b.name))
      return { roots: scopedRoots, unassignedItems: [], memberNodes: [], rootItems: scopedItems }
    }

    const memberNodes: TreeNode[] = locations
      .filter(l => !!l.holder_user_id)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(loc => ({
        location: loc,
        children: [],
        items: (itemsByLocation.get(loc.id) ?? []).sort((a, b) => a.name.localeCompare(b.name)),
      }))

    const rootLocations = locations
      .filter(l => !l.holder_user_id && (l.parent_id ?? null) === null)
      .sort((a, b) => {
        if (!!a.is_turn_in_zone !== !!b.is_turn_in_zone) return a.is_turn_in_zone ? 1 : -1
        return a.name.localeCompare(b.name)
      })
    const roots = rootLocations
      .map(buildNode)
      .filter(n => !(n.location.is_turn_in_zone && n.children.length === 0 && n.items.length === 0))

    const unassignedItems = items
      .filter(i => !isNested(i) && !i.location_id)
      .sort((a, b) => a.name.localeCompare(b.name))

    return { roots, unassignedItems, memberNodes, rootItems: [] as LocalPropertyItem[] }
  }, [locations, items, rootId])

  const q = (searchQuery ?? '').trim().toLowerCase()
  const isSearching = q.length > 0
  const subActive = Array.isArray(subClusterLens)
  const { displayRoots, displayMembers, displayUnassigned, displayRootItems } = useMemo(() => {
    if (!isSearching && !subActive) return { displayRoots: roots, displayMembers: memberNodes, displayUnassigned: unassignedItems, displayRootItems: rootItems }

    const locName = (id: string | null) => (id ? locations.find(l => l.id === id)?.name ?? null : null)
    const matchesSearch = (i: LocalPropertyItem) => {
      const holder = i.current_holder_id ? holders?.get(i.current_holder_id) : null
      return (
        i.name.toLowerCase().includes(q) ||
        !!i.nomenclature?.toLowerCase().includes(q) ||
        !!i.nsn?.toLowerCase().includes(q) ||
        !!i.lin?.toLowerCase().includes(q) ||
        !!i.serial_number?.toLowerCase().includes(q) ||
        !!i.notes?.toLowerCase().includes(q) ||
        !!holder?.displayName.toLowerCase().includes(q) ||
        !!locName(i.location_id ?? null)?.toLowerCase().includes(q)
      )
    }
    const inSubLens = (i: LocalPropertyItem) =>
      itemPassesLens(i, { lens: subClusterLens ?? null, primaryClinicId, currentUserId })
    const turnInZoneIds = new Set(locations.filter(l => l.is_turn_in_zone).map(l => l.id))
    const atTurnIn = (i: LocalPropertyItem) => i.location_id != null && turnInZoneIds.has(i.location_id)
    const showItem = (i: LocalPropertyItem) =>
      (!isSearching || matchesSearch(i)) && (atTurnIn(i) || inSubLens(i))

    const filterNode = (node: TreeNode): TreeNode | null => {
      if (isSearching && !subActive && node.location.name.toLowerCase().includes(q)) return node
      const children = node.children.map(filterNode).filter((n): n is TreeNode => n !== null)
      const nodeItems = node.items.filter(showItem)
      if (children.length === 0 && nodeItems.length === 0) return null
      return { ...node, children, items: nodeItems }
    }
    return {
      displayRoots: roots.map(filterNode).filter((n): n is TreeNode => n !== null),
      displayMembers: memberNodes.map(filterNode).filter((n): n is TreeNode => n !== null),
      displayUnassigned: unassignedItems.filter(showItem),
      displayRootItems: rootItems.filter(showItem),
    }
  }, [isSearching, subActive, subClusterLens, primaryClinicId, currentUserId, q, roots, memberNodes, unassignedItems, rootItems, locations, holders])

  const actionBtnCls = 'w-7 h-7 rounded-full flex items-center justify-center text-tertiary hover:text-primary active:scale-95 transition-all shrink-0'

  if (
    displayRoots.length === 0 &&
    displayUnassigned.length === 0 &&
    displayMembers.length === 0 &&
    displayRootItems.length === 0
  ) {
    return (
      <div className="px-6 py-8 text-center text-[10pt] text-tertiary">
        {isSearching ? 'No matches.' : rootId ? 'Nothing here yet' : 'No locations or items yet.'}
      </div>
    )
  }

  function renderItemRow(item: LocalPropertyItem, depth: number) {
    const alert = itemAlert(item)
    const isSoon = alert === 'expiring'
    const rowAlertCls = alert
      ? isSoon
        ? 'bg-themeyellow/[0.06] border-l-themeyellow/60'
        : 'bg-themeredred/[0.06] border-l-themeredred/60'
      : 'border-l-transparent hover:bg-secondary/5'
    const alertTextCls = isSoon ? 'text-themeyellow' : 'text-themeredred'
    const alertDotCls = isSoon ? 'bg-themeyellow' : 'bg-themeredred'
    const warnLabel = alert === 'depleted' ? 'DEP' : alert ? 'EXP' : null
    const hasActions = !!onOpenItemMenu
    const openMenu = (e: MouseEvent<HTMLElement>) => {
      e.stopPropagation()
      const row = (e.currentTarget as HTMLElement).closest('[data-prop-row]') as HTMLElement | null
      if (row) onOpenItemMenu?.(item, row.getBoundingClientRect())
    }
    return (
      <div
        key={item.id}
        role="button"
        tabIndex={0}
        className={`group flex items-center gap-2 w-full py-1.5 ${ROW_PR} transition-colors text-left cursor-pointer border-l-2 ${rowAlertCls}`}
        style={{ paddingLeft: rowPadLeft(depth) }}
        data-prop-row
        onClick={() => onSelectItem(item)}
        onKeyDown={(e) => { if (e.key === 'Enter') onSelectItem(item) }}
        onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); onOpenItemMenu?.(item, (e.currentTarget as HTMLElement).getBoundingClientRect()) }}
      >
        <span className="w-[18px] shrink-0 flex items-center justify-center">
          {alert && <span className={`w-1.5 h-1.5 rounded-full ${alertDotCls}`} />}
        </span>
        <div className="flex-1 min-w-0">
          <div className={`text-[10pt] truncate ${alert ? `${alertTextCls} font-medium` : 'text-primary'}`}>{item.name}</div>
          {item.serial_number && (
            <div className="text-[8pt] text-tertiary truncate tabular-nums">SN {item.serial_number}</div>
          )}
        </div>
        {item.quantity > 0 && (
          <span className="text-[10pt] text-tertiary tabular-nums shrink-0">{item.quantity}</span>
        )}
        {warnLabel && (
          <span className={`w-7 h-7 flex items-center justify-center text-[8pt] font-semibold ${alertTextCls} tabular-nums shrink-0`}>
            {warnLabel}
          </span>
        )}
        {hasActions && (
          <button onClick={openMenu} aria-label="More actions" className={actionBtnCls}>
            <MoreHorizontal size={15} />
          </button>
        )}
      </div>
    )
  }

  function renderNode(node: TreeNode, depth: number) {
    const isMember = !!node.location.holder_user_id
    const hasChildren = node.children.length > 0 || node.items.length > 0
    const isCollapsed = !isSearching && collapsed.has(node.location.id)
    const isActive = activeLocationId === node.location.id

    return (
      <div key={node.location.id}>
        <div
          className={`group flex items-center gap-2 py-1.5 ${ROW_PR} transition-colors border-l-2 ${
            isActive
              ? 'bg-themeblue3/8 border-l-themeblue3'
              : 'hover:bg-secondary/5 border-l-transparent'
          }`}
          style={{ paddingLeft: rowPadLeft(depth) }}
          data-prop-row
          onContextMenu={!isMember && onOpenLocationMenu ? (e) => { e.preventDefault(); e.stopPropagation(); onOpenLocationMenu(node.location, (e.currentTarget as HTMLElement).getBoundingClientRect()) } : undefined}
        >
          {hasChildren ? (
            <button
              className="p-0.5 rounded hover:bg-secondary/10 text-tertiary shrink-0"
              onClick={(e) => { e.stopPropagation(); toggleCollapse(node.location.id) }}
            >
              {isCollapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
            </button>
          ) : (
            <span className="w-[18px] shrink-0" />
          )}

          <div
            role="button"
            tabIndex={0}
            className="flex items-center gap-2 flex-1 min-w-0 text-left cursor-pointer"
            onClick={() => onSelectLocation(node.location)}
            onKeyDown={(e) => { if (e.key === 'Enter') onSelectLocation(node.location) }}
          >
            <span className="text-[10pt] font-medium text-primary truncate">{node.location.name}</span>
          </div>

          {!isMember && onOpenLocationMenu && (
            <button
              onClick={(e) => { e.stopPropagation(); const row = (e.currentTarget as HTMLElement).closest('[data-prop-row]') as HTMLElement | null; if (row) onOpenLocationMenu(node.location, row.getBoundingClientRect()) }}
              aria-label="More actions"
              className={actionBtnCls}
            >
              <MoreHorizontal size={15} />
            </button>
          )}
        </div>

        {hasChildren && !isCollapsed && (
          <>
            {node.children.map((child) => renderNode(child, depth + 1))}
            {node.items.map((item) => renderItemRow(item, depth + 1))}
          </>
        )}
      </div>
    )
  }

  const showUnassigned = !rootId && displayUnassigned.length > 0

  return (
    <div className="flex flex-col py-1">
      {onSelectAll && !isSearching && (
        <div
          role="button"
          tabIndex={0}
          className={`flex items-center gap-2 py-1.5 ${ROW_PR} transition-colors cursor-pointer border-l-2 ${
            allSelected
              ? 'bg-themeblue3/8 border-l-themeblue3'
              : 'hover:bg-secondary/5 border-l-transparent'
          }`}
          style={{ paddingLeft: rowPadLeft(0) }}
          onClick={onSelectAll}
          onKeyDown={(e) => { if (e.key === 'Enter') onSelectAll() }}
        >
          <span className="w-[18px] shrink-0" />
          <span className="text-[10pt] font-medium text-primary truncate">{clinicName || 'Cluster'}</span>
        </div>
      )}

      {!rootId && displayMembers.length > 0 && (
        <div>
          <div
            className={`flex items-center gap-2 py-1.5 ${ROW_PR} transition-colors border-l-2 hover:bg-secondary/5 border-l-transparent`}
            style={{ paddingLeft: rowPadLeft(0) }}
          >
            <button
              className="p-0.5 rounded hover:bg-secondary/10 text-tertiary shrink-0"
              onClick={(e) => { e.stopPropagation(); toggleCollapse('__personnel__') }}
            >
              {collapsed.has('__personnel__') ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
            </button>
            <span className="text-[10pt] font-medium text-primary truncate flex-1">Personnel</span>
          </div>

          {(isSearching || !collapsed.has('__personnel__')) && (
            <>
              {displayMembers.map((node) => renderNode(node, 1))}
            </>
          )}
        </div>
      )}

      {displayRoots.map((node) => renderNode(node, 0))}

      {rootId && displayRootItems.map((item) => renderItemRow(item, 0))}

      {showUnassigned && (
        <div>
          <div
            className={`flex items-center gap-2 py-1.5 ${ROW_PR} transition-colors border-l-2 hover:bg-secondary/5 border-l-transparent`}
            style={{ paddingLeft: rowPadLeft(0) }}
          >
            <button
              className="p-0.5 rounded hover:bg-secondary/10 text-tertiary shrink-0"
              onClick={(e) => { e.stopPropagation(); toggleCollapse('__unassigned__') }}
            >
              {collapsed.has('__unassigned__') ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
            </button>
            <span className="text-[10pt] font-medium text-tertiary italic flex-1">Unassigned</span>
          </div>

          {(isSearching || !collapsed.has('__unassigned__')) && (
            <>
              {displayUnassigned.map((item) => renderItemRow(item, 1))}
            </>
          )}
        </div>
      )}

    </div>
  )
}
