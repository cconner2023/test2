import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSpring, useTransition, animated } from '@react-spring/web'
import type { ReactNode, RefObject } from 'react'
import { Check, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { ActionPill } from '@/Components/primitives/ActionPill'
import { PersonnelRow } from '@/Components/primitives/PersonnelRow'
import { SearchInput } from '@/Components/primitives/SearchInput'
import { SelectedCheck } from '@/Components/primitives/SelectedCheck'
import { Scrim } from '@/Components/primitives/Scrim'
import { FooterPill, FooterSlotReset } from '@/Components/primitives/FooterPill'
import { useOverlay } from '@/Hooks/useOverlay'
import { useKeyboardViewport } from '@/Hooks/useKeyboardViewport'
import { visibleBottom } from '@/lib/viewportInsets'
import { MenuItemButton, contextMenuItemVariant, type ContextMenuItem, type MenuCardRow, type SearchLevelSpec } from '@/Components/primitives/ContextMenu'

interface AnchoredMenuProps {
  isOpen: boolean
  /** Bounding rect the menu anchors to — the long-pressed/right-clicked row, or
   *  the trigger button (ellipsis / selector). Ignored when `anchorRef` is set. */
  anchorRect?: DOMRect | null
  /** Live trigger element. When set, the menu re-measures its rect on
   *  scroll / resize / visualViewport changes instead of freezing a snapshot — so
   *  an iOS keyboard collapse (which reflows the layout after the tap) re-pins the
   *  menu to the button's true position rather than stranding it at the top.
   *  Takes precedence over `anchorRect`. */
  anchorRef?: RefObject<HTMLElement | null>
  /** Visual clone of the row — rendered floating, lifted off the list (iOS peek).
   *  OMIT for ellipsis / selector menus: with no clone the menu still dims the bg
   *  and rises into place (same lifted feel) — it just has no row to lift. */
  row?: ReactNode
  items: ContextMenuItem[]
  onClose: () => void
  /** Skip the white card wrapper — the clone brings its own surface (e.g. a chat
   *  bubble). Uses a shape-following drop-shadow instead of a box shadow. */
  bare?: boolean
  /** Which edge of the anchor the menu aligns to. Defaults to 'left'. */
  align?: 'left' | 'right'
  /** Vertical direction. 'auto' (default) drops below and flips up only when the
   *  menu wouldn't fit. Pass 'up' for an anchor that sits in an action footer: the
   *  auto check measures the CURRENT menu, so a short one still "fits" below a
   *  footer and drops off the bottom of the card. Ignored for clone peeks. */
  direction?: 'auto' | 'up' | 'down'
  /** Menu shape: 'pill' = horizontal icon tiles (default); 'list' = vertical
   *  iOS-style text rows (icon-left, label). */
  layout?: 'pill' | 'list'
  /** Reaction glyphs — rendered as a horizontal icon strip (the icon context
   *  menu) ABOVE the lifted row. List layout only. */
  reactions?: ContextMenuItem[]
  /** Optional uppercase section header at the top of a list card (selectors). */
  header?: string
  /** Open the menu DIRECTLY into a searchable card list (list layout only) — the
   *  filter field + scrollable cards are the ROOT level, no tap-through. Use when the
   *  whole surface is a "browse & pick from a filtered list" (e.g. the note-editor
   *  text-template picker). When set, `items` is ignored for the root. */
  rootSearch?: SearchLevelSpec
  rootContent?: { node: ReactNode; height: number; width?: number }
  centered?: boolean
  modal?: boolean
}

export function PopoverHeader({ title, titleNode, onClose, onBack, headerLeft, headerActions, hideClose }: { title: string; titleNode?: ReactNode; onClose: () => void; onBack?: () => void; headerLeft?: ReactNode; headerActions?: ReactNode; hideClose?: boolean }) {
  return (
    <div className="flex items-center justify-between px-4 pt-3.5 pb-3">
      <div className="flex items-center gap-1 min-w-0">
        {onBack && (
          <button
            onClick={onBack}
            className="w-8 h-8 rounded-full flex items-center justify-center text-tertiary hover:text-tertiary active:scale-95 transition-all -ml-1"
            aria-label="Back"
          >
            <ChevronLeft size={16} />
          </button>
        )}
        {headerLeft}
        {titleNode
          ? <div className="min-w-0 flex-1">{titleNode}</div>
          : <span className="text-sm font-medium text-primary truncate">{title}</span>}
      </div>
      <div className="flex items-center gap-1 shrink-0">
        {headerActions}
        {!hideClose && (
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-tertiary hover:text-tertiary active:scale-95 transition-all"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        )}
      </div>
    </div>
  )
}

const MENU_H = 52    // ActionPill height (36px button + padding)
const GAP = 12       // space between lifted row and menu
const SAFE = 12      // viewport edge padding
const BASE_LIFT = 34 // baseline upward pop so the row always visibly detaches

// Vertical list-card geometry
const LIST_W = 216   // fixed card width
const ROW_H = 40     // approx per-row height (py-2.5 + 10pt line) — geometry estimate
const LIST_PAD = 0   // card has no extra vertical padding (rows are full-bleed)
const STRIP_H = 52   // reaction-strip height (pill + reserve)
const HEADER_H = 30  // section-header height (list layout, when `header` set)
const BACK_HEADER_H = 52 // PopoverHeader height (back chevron + title + close), submenu only
const ROWS_MAX_H = 320
const rowsH = (n: number) => Math.min(n * ROW_H, ROWS_MAX_H)

// Searchable-level geometry (a drill-in `search` level: back header + filter + cards)
const SEARCH_W = 300      // wider card so label/sub cards breathe (vs 216 for plain rows)
const SEARCHBAR_H = 46
const SEARCH_BODY_H = 240
const SEARCH_SCROLL_H = SEARCHBAR_H + SEARCH_BODY_H
const SEARCH_MIN_SCROLL_H = 150
const ACTION_ROW_H = 48

/** One drill level: a plain menu (root or a pushed submenu) OR a searchable card list. */
type Level =
  | { kind: 'menu'; key: string; title?: string; items: ContextMenuItem[]; reactRow: boolean; sectionHeader: boolean }
  | { kind: 'search'; key: string; spec: SearchLevelSpec }
  | { kind: 'content'; key: string; node: ReactNode }

function scrollSelectedIntoView(el: HTMLDivElement | null) {
  const sel = el?.querySelector<HTMLElement>('[data-selected]')
  if (!el || !sel) return
  el.scrollTop = Math.max(0, sel.offsetTop - (el.clientHeight - sel.offsetHeight) / 2)
}

function appCentreRect(): DOMRect {
  const shell = document.getElementById('app-drawer-root')?.getBoundingClientRect()
  const x = shell ? shell.left + shell.width / 2 : window.innerWidth / 2
  const y = shell ? shell.top + shell.height / 2 : window.innerHeight / 2
  return new DOMRect(x, y, 0, 0)
}

export function MenuListRow({ item, onSelect }: { item: ContextMenuItem; onSelect: (item: ContextMenuItem) => void }) {
  const variant = contextMenuItemVariant(item)
  const isDisabled = variant === 'disabled'
  const isDanger = variant === 'danger'
  const toneCx = isDisabled ? 'text-tertiary' : isDanger ? 'text-themeredred' : item.tone ?? 'text-primary'
  const Icon = item.icon
  const rowCx = `w-full flex items-center gap-3 py-2.5 px-4 text-left transition-colors ${
    item.selected ? 'bg-themeblue3/8' : ''
  } ${isDisabled ? 'cursor-default' : 'active:bg-black/[0.06]'}`
  const inner = (
    <>
      {item.node ? (
        <span className="shrink-0 flex items-center justify-center w-4 h-4">{item.node}</span>
      ) : (
        Icon && <Icon size={16} className={`shrink-0 ${toneCx}`} />
      )}
      <span className={`text-[10pt] truncate flex-1 ${toneCx}`}>
        {item.label}
      </span>
      {item.selected && <Check size={14} className="shrink-0 text-themeblue2" />}
    </>
  )
  // A real <a href> is the only form that reliably launches mailto:/tel: in the
  // installed shell — onSelect still closes the menu. See src/lib/mailto.ts.
  if (item.href && !isDisabled) {
    return (
      <a href={item.href} onClick={() => onSelect(item)} aria-label={item.label} className={rowCx}>
        {inner}
      </a>
    )
  }
  return (
    <button
      disabled={isDisabled}
      onClick={() => { if (!isDisabled) onSelect(item) }}
      aria-label={item.label}
      data-selected={item.selected || undefined}
      className={rowCx}
    >
      {inner}
    </button>
  )
}

/** A rich card row for a searchable level — circular icon tile · label/sub, optional
 *  drill chevron. Mirrors the object-picker's row shape (icon tile + two lines) so
 *  every "share an object" surface reads the same. */
function MenuCardListRow({ row, onSelect }: { row: MenuCardRow; onSelect: (row: MenuCardRow) => void }) {
  const Icon = row.icon
  return (
    <button
      onClick={() => onSelect(row)}
      aria-label={row.label}
      data-selected={row.selected || undefined}
      className={`w-full flex items-center gap-3 px-3 py-2.5 text-left active:bg-black/[0.06] transition-colors ${row.selected ? 'bg-themeblue3/8' : ''}`}
    >
      {row.node ?? (Icon ? (
        <div className="w-9 h-9 rounded-full bg-themeblue3/10 flex items-center justify-center shrink-0">
          <Icon size={16} className="text-themeblue3" />
        </div>
      ) : null)}
      <div className="min-w-0 flex-1">
        <p className="text-[10pt] text-secondary truncate">{row.label}</p>
        {row.sub && <p className="text-[9pt] text-tertiary truncate">{row.sub}</p>}
      </div>
      {row.selected && <Check size={14} className="text-themeblue2 shrink-0" />}
      {row.drill && <ChevronRight size={16} className="text-tertiary shrink-0" />}
    </button>
  )
}

function MenuPersonnelListRow({ row, onSelect }: { row: MenuCardRow; onSelect: (row: MenuCardRow) => void }) {
  return (
    <PersonnelRow
      name={row.label}
      sub={row.sub}
      selected={row.selected}
      onClick={() => onSelect(row)}
      trailing={
        row.selected
          ? <SelectedCheck />
          : row.drill
          ? <ChevronRight size={16} className="text-tertiary shrink-0" />
          : undefined
      }
    />
  )
}

/**
 * Anchored portal menu — the single menu primitive.
 *
 * WITH a `row` clone (iOS "peek"): the pressed row lifts off the list — scales up,
 * gains a shadow (reads as selected) — and slides upward just enough to make room
 * for the action menu that drops in beneath it, over a light tint+blur (Scrim
 * 'peek') that sets the lifted row apart. Shared by mobile (long-press) and
 * desktop (right-click) object rows.
 *
 * WITHOUT a `row` (ellipsis menus, selectors): NO scrim — the menu floats over the
 * live page like PaneCard (2026-11-19). The card RISES into place off the anchor;
 * its shadow carries the elevation. A transparent catcher still dismisses on an
 * outside press and swallows that press so it can't hit the row beneath.
 */
export function AnchoredMenu({ isOpen, anchorRect: anchorRectProp, anchorRef, row, items, onClose, bare = false, align = 'left', direction = 'auto', layout = 'pill', reactions, header, rootSearch, rootContent, centered = false, modal = true }: AnchoredMenuProps) {
  // Stays mounted through the exit so the menu (and scrim / lifted clone) animate
  // OUT the same way they came in, rather than blinking away on close.
  const { mounted, open: visible } = useOverlay(isOpen)
  // Last non-null prop rect. Callers commonly close by nulling the rect
  // (`setRect(null)`), which would otherwise strand the exit with nowhere to draw.
  const [heldRect, setHeldRect] = useState<DOMRect | null>(anchorRectProp ?? null)
  if (anchorRectProp && anchorRectProp !== heldRect) setHeldRect(anchorRectProp)
  // Live-anchor rect — re-measured from `anchorRef` on any reflow (see prop doc).
  const [liveRect, setLiveRect] = useState<DOMRect | null>(null)
  // Drill stack — empty = root. A pushed level is a plain submenu (`menu`) or a
  // searchable card list (`search`); arbitrary depth (the object picker uses 2:
  // Map → overlays → features). Each pushed level shows a Back chevron (PopoverHeader)
  // so the user pops one level instead of being trapped until the whole menu dismisses.
  const [stack, setStack] = useState<Level[]>([])
  const kb = useKeyboardViewport(isOpen)
  const kbUp = !!kb
  const hasRect = useRef(false)
  // Shared filter query for the active search level. Reset on every push/pop.
  const [query, setQuery] = useState('')
  const menuRef = useRef<HTMLDivElement>(null)

  const isList = layout === 'list'
  const atRoot = stack.length === 0
  const showReactRow = isList && atRoot && !!reactions?.length
  const showHeader = isList && atRoot && !!header

  const ROOT: Level = rootContent
    ? { kind: 'content', key: 'root', node: rootContent.node }
    : rootSearch
    ? { kind: 'search', key: 'root', spec: rootSearch }
    : { kind: 'menu', key: 'root', items, reactRow: showReactRow, sectionHeader: showHeader }
  const current: Level = stack[stack.length - 1] ?? ROOT
  const activeItems = current.kind === 'menu' ? current.items : items
  const searchSpec = current.kind === 'search' ? current.spec : null
  const searchRows = useMemo(() => searchSpec?.rows(query) ?? [], [searchSpec, query])
  const searchActions = useMemo(() => searchSpec?.actions?.(query) ?? [], [searchSpec, query])

  const pushMenu = (title: string, sub: ContextMenuItem[]) =>
    setStack((s) => [...s, { kind: 'menu', key: `m:${s.length}:${title}`, title, items: sub, reactRow: false, sectionHeader: false }])
  const pushSearch = (spec: SearchLevelSpec) =>
    setStack((s) => [...s, { kind: 'search', key: `s:${s.length}:${spec.title}`, spec }])
  const back = () => setStack((s) => s.slice(0, -1))
  // Reset the filter whenever drill depth changes (enter/leave a search level).
  useEffect(() => { setQuery('') }, [stack.length])

  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    if (modal || !isOpen) return
    const away = (ev: PointerEvent) => {
      if (menuRef.current?.contains(ev.target as Node)) return
      closeRef.current()
    }
    document.addEventListener('pointerdown', away, true)
    return () => document.removeEventListener('pointerdown', away, true)
  }, [modal, isOpen])

  const [contentH, setContentH] = useState<number>()
  const roRef = useRef<ResizeObserver | null>(null)
  const sizerRef = useCallback((node: HTMLDivElement | null) => {
    roRef.current?.disconnect()
    if (!node) return
    const measure = () => setContentH(node.offsetHeight)
    measure()
    roRef.current = new ResizeObserver(measure)
    roRef.current.observe(node)
  }, [])
  const firstH = useRef(true)
  const heightSpring = useSpring({
    height: contentH ?? 0,
    immediate: firstH.current, // snap the first measured height; morph on later swaps
    config: { tension: 320, friction: 30 },
  })
  useEffect(() => { if (contentH != null) firstH.current = false }, [contentH])

  // Slide direction: descending (push) slides the new level in from the right, Back
  // pops it out to the right. depth = stack length (root is 0).
  const depth = stack.length
  const prevDepth = useRef(0)
  const slideDir = depth >= prevDepth.current ? 1 : -1
  useEffect(() => { prevDepth.current = depth }, [depth])

  const levelTransitions = useTransition(current, {
    keys: (l) => l.key,
    from: { opacity: 0, transform: `translateX(${slideDir * 14}px)` },
    enter: { opacity: 1, transform: 'translateX(0px)' },
    leave: { opacity: 0, transform: `translateX(${slideDir * -14}px)` },
    initial: { opacity: 1, transform: 'translateX(0px)' }, // no slide on first open
    config: { tension: 320, friction: 30 },
  })

  // Reset the drill state once the exit has finished — not on close, which would
  // swap the leaving card back to the root level mid-animation.
  useEffect(() => {
    if (mounted) return
    setStack([])
    setQuery('')
    firstH.current = true
    setContentH(undefined)
  }, [mounted])

  // Re-read the trigger's rect on scroll / resize / visualViewport changes so an
  // iOS keyboard collapse re-pins the menu instead of freezing a stale snapshot.
  useEffect(() => {
    if (!isOpen || !anchorRef) return
    const measure = () => {
      const el = anchorRef.current
      if (!el) return
      hasRect.current = true
      setLiveRect(el.getBoundingClientRect())
    }
    if (kbUp) { if (!hasRect.current) measure(); return }
    measure()
    const vvp = window.visualViewport
    window.addEventListener('resize', measure, { passive: true })
    window.addEventListener('scroll', measure, { passive: true, capture: true })
    vvp?.addEventListener('resize', measure)
    vvp?.addEventListener('scroll', measure)
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
      vvp?.removeEventListener('resize', measure)
      vvp?.removeEventListener('scroll', measure)
    }
  }, [isOpen, anchorRef, kbUp])

  useEffect(() => { if (!isOpen) hasRect.current = false }, [isOpen])

  const anchorRect = centered ? appCentreRect() : anchorRef ? liveRect : (anchorRectProp ?? heldRect)
  if (!mounted || !anchorRect) return null

  const vw = window.innerWidth
  const vTop = kb ? kb.top : 0
  const vBot = kb ? kb.top + kb.height : visibleBottom()
  const band = vBot - vTop

  const hasClone = !!row

  // Widen the card when the menu drills into searchable card lists (label/sub rows
  // need room); plain menus keep the tight 216 width. Constant across the flow so a
  // drill never jumps the width.
  const hasSearch = !!rootSearch || items.some((i) => i.search)
  const searchScrollH = (footerH: number) =>
    Math.max(SEARCH_MIN_SCROLL_H, Math.min(SEARCH_SCROLL_H, band - 2 * SAFE - GAP - BACK_HEADER_H - footerH))
  const searchLevelH = (footerH: number) => BACK_HEADER_H + searchScrollH(footerH) + footerH
  const listW = rootContent?.width ?? (hasSearch ? SEARCH_W : LIST_W)
  const menuH = isList
    ? (current.kind === 'content'
        ? rootContent?.height ?? 0
        : current.kind === 'search'
        ? searchLevelH(searchActions.length * ACTION_ROW_H)
        : rowsH(activeItems.length) + (showReactRow ? STRIP_H : 0) + (showHeader ? HEADER_H : 0) + (!atRoot ? BACK_HEADER_H : 0) + LIST_PAD)
    : MENU_H
  // Pill submenus prepend a Back chevron tile — reserve its width.
  const menuW = isList ? listW : (activeItems.length + (!atRoot ? 1 : 0)) * 40 + 12

  // Stable reference height spanning the root menu AND every submenu it can drill
  // into. Placement DECISIONS (open up/down, peek lift, clamps) key off this — never
  // the live `menuH` — so drilling into a shorter/taller submenu can't flip the
  // menu's direction or shove its anchored edge to a new spot. The card still renders
  // at its live `menuH`, morphing in place (growing/shrinking) from the fixed edge.
  const listRowsH = (rows: number, backHdr: boolean) =>
    rowsH(rows) + (backHdr ? BACK_HEADER_H : 0) + LIST_PAD
  const rootListH = listRowsH(items.length, false) + (showReactRow ? STRIP_H : 0) + (showHeader ? HEADER_H : 0)
  const submenuMaxH = items.reduce(
    (m, it) => (it.submenu ? Math.max(m, listRowsH(it.submenu.length, true)) : m),
    0,
  )
  // Search levels are a fixed height regardless of result count (the body scrolls),
  // so a single constant bounds them for placement.
  const searchMaxH = hasSearch
    ? searchLevelH(rootSearch?.actions || items.some((i) => i.search?.actions) ? ACTION_ROW_H : 0)
    : 0
  const stableH = isList ? (rootContent ? rootContent.height : Math.max(rootListH, submenuMaxH, searchMaxH)) : MENU_H

  // ── Vertical placement ──
  let lift = 0
  let menuTop: number
  let openUp = false
  if (centered) {
    menuTop = Math.max(vTop + SAFE, anchorRect.top - stableH / 2)
  } else if (hasClone) {
    // Peek: pop the row up by a baseline so it visibly detaches; lift further if
    // needed for the menu to clear the bottom edge. Never let the row top cross
    // the safe area, and never lift more than the room above allows. Size the lift
    // for the tallest state so a drill-down never re-lifts the row.
    const bottomNeed = (anchorRect.bottom + GAP + stableH + SAFE) - vBot
    const desiredLift = Math.max(BASE_LIFT, bottomNeed)
    const maxLift = Math.max(0, anchorRect.top - vTop - SAFE)
    lift = Math.min(desiredLift, maxLift)
    menuTop = anchorRect.bottom - lift + GAP
  } else {
    // Dropdown: drop below the anchor, flip above when there isn't room. Decide with
    // the tallest state so the direction is chosen once and holds across drill-downs.
    const spaceBelow = vBot - anchorRect.bottom
    openUp = direction === 'auto'
      ? spaceBelow < stableH + GAP + SAFE && anchorRect.top - vTop > spaceBelow
      : direction === 'up'
    // Anchor the edge that stays put: top edge when dropping down, bottom edge when
    // flipping up (`anchorRect.top - GAP` fixed, live menuH grows the card upward).
    menuTop = openUp ? anchorRect.top - GAP - menuH : anchorRect.bottom + GAP
    // Clamp against the stable height so a shorter submenu doesn't get pulled to a
    // new offset — since the direction already guarantees the tallest state fits.
    menuTop = Math.max(vTop + SAFE, Math.min(menuTop, vBot - stableH - SAFE))
  }

  const rawLeft = centered ? anchorRect.left - menuW / 2 : align === 'right' ? anchorRect.right - menuW : anchorRect.left
  const menuLeft = Math.max(SAFE, Math.min(rawLeft, vw - menuW - SAFE))
  const cloneOrigin = bare ? (align === 'right' ? 'right bottom' : 'left bottom') : 'center bottom'
  const vAlign = openUp ? 'bottom' : 'top'
  const menuOrigin = `${vAlign} ${align === 'right' ? 'right' : 'left'}`
  // Entrance: a clone-peek menu settles DOWN beneath the lifted row; a clone-less
  // menu RISES UP into place (echoes the lifted feel) instead of dropping flat.
  const menuHidden = hasClone ? 'scale(0.92) translateY(-8px)' : 'scale(0.96) translateY(12px)'
  const enterCurve = hasClone
    ? 'transform 260ms cubic-bezier(0.34, 1.45, 0.64, 1) 70ms, opacity 200ms ease-out 70ms'
    : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease-out'
  const menuTransition = visible
    ? `${enterCurve}, box-shadow 260ms ease-out`
    : 'transform 200ms ease-in, opacity 180ms ease-in, box-shadow 200ms ease-in'

  const renderRow = (item: ContextMenuItem) =>
    item.render ? (
      // Custom renderer owns its button + click + status feedback; the whole row is
      // the tap target and forwards to the inner button (pointer-events-none wrapper
      // keeps it firing once). The menu does NOT auto-close (dismiss via outside press).
      <div
        key={item.key}
        onClick={(e) => e.currentTarget.querySelector('button')?.click()}
        className="w-full flex items-center gap-3 py-1.5 px-3 cursor-pointer active:bg-black/[0.06] transition-colors"
      >
        <span className="shrink-0 flex items-center justify-center pointer-events-none">{item.render()}</span>
        <span className="text-[10pt] text-primary truncate flex-1 pointer-events-none">{item.label}</span>
      </div>
    ) : (
      <MenuListRow
        key={item.key}
        item={item}
        onSelect={(it) => {
          if (it.submenu) { pushMenu(it.label, it.submenu); return }
          // `search` drills into a searchable card list; `onAction` (if present)
          // fires once as a side-effect (e.g. a lazy fetch) right before the drill.
          if (it.search) { it.onAction?.(); pushSearch(it.search); return }
          it.onAction?.()
          onClose()
        }}
      />
    )

  const selectCard = (spec: SearchLevelSpec, r: MenuCardRow) => {
    if (r.drill) { pushSearch(r.drill); return }
    spec.onPick?.(r)
    if (!spec.multi) onClose()
  }

  // One drill level — a searchable card list (`search`), a pushed submenu (Back header
  // + rows), or the root (optional react strip / section header + rows). Rendered by
  // both the invisible sizer and each cross-sliding transition layer, so leaving/
  // entering levels keep their own content.
  const renderLevel = (lvl: Level) => {
    if (lvl.kind === 'content') return <div>{lvl.node}</div>
    if (lvl.kind === 'search') {
      const isCurrent = lvl.key === current.key
      const rows = isCurrent ? searchRows : lvl.spec.rows(query)
      const levelActions = isCurrent ? searchActions : lvl.spec.actions?.(query) ?? []
      const scrollH = searchScrollH(levelActions.length * ACTION_ROW_H)
      return (
        <div>
          <PopoverHeader title={lvl.spec.title} onBack={lvl.key === 'root' ? undefined : back} onClose={onClose} />
          <div
            ref={scrollSelectedIntoView}
            className="relative overflow-y-auto overscroll-contain"
            style={lvl.key === 'root' ? { maxHeight: scrollH } : { height: scrollH }}
          >
            <div className="border-b border-tertiary/10 px-2 py-1.5" style={{ height: SEARCHBAR_H }}>
              <SearchInput
                value={query}
                onChange={setQuery}
                placeholder={lvl.spec.placeholder ?? 'Filter…'}
                className="!bg-transparent !border-transparent !shadow-none text-[10pt]"
              />
            </div>
            {rows.length === 0 ? (
              <p className="text-[10pt] text-tertiary text-center py-10">{lvl.spec.emptyText ?? 'No results'}</p>
            ) : lvl.spec.rowVariant === 'personnel' ? (
              rows.map((r) => <MenuPersonnelListRow key={r.id} row={r} onSelect={(row) => selectCard(lvl.spec, row)} />)
            ) : (
              rows.map((r) => <MenuCardListRow key={r.id} row={r} onSelect={(row) => selectCard(lvl.spec, row)} />)
            )}
          </div>
          {levelActions.length > 0 && (
            <div className="border-t border-tertiary/10">
              <FooterPill>
                {levelActions.map((a) => (
                  <ActionButton
                    key={a.key}
                    icon={a.icon!}
                    label={a.label}
                    variant={a.variant}
                    onClick={() => {
                      if (a.closesOnAction === false) { a.onAction(); return }
                      a.onAction()
                      onClose()
                    }}
                  />
                ))}
              </FooterPill>
            </div>
          )}
        </div>
      )
    }
    return (
      <div className="divide-y divide-black/[0.06]">
        {lvl.key !== 'root' ? (
          <PopoverHeader title={lvl.title ?? ''} onBack={back} onClose={onClose} />
        ) : (
          <>
            {lvl.reactRow && (
              <div className="flex items-center justify-between px-3" style={{ height: STRIP_H }}>
                {reactions!.map((r) => (
                  <button
                    key={r.key}
                    onClick={() => { r.onAction?.(); onClose() }}
                    aria-label={r.label}
                    title={r.label}
                    className="w-8 h-8 flex items-center justify-center rounded-full active:scale-90 transition-transform"
                  >
                    {r.node}
                  </button>
                ))}
              </div>
            )}
            {lvl.sectionHeader && (
              <p className="px-4 pt-2.5 pb-1.5 text-[9pt] font-semibold text-tertiary uppercase tracking-wider">{header}</p>
            )}
          </>
        )}
        <div ref={scrollSelectedIntoView} className="relative overflow-y-auto overscroll-contain divide-y divide-black/[0.06]" style={{ maxHeight: ROWS_MAX_H }}>
          {lvl.items.map(renderRow)}
        </div>
      </div>
    )
  }

  return createPortal(
    // A closing menu no longer catches input — taps reach the page while it exits.
    <FooterSlotReset>
    <div className="fixed inset-0" style={{ zIndex: 9998, pointerEvents: isOpen && modal ? undefined : 'none' }}>
      {/* Peek only: light tint+blur behind the lifted row. Clone-less menus get no
          scrim. Scrim is visual only (interactive={false}); the catcher below owns
          dismissal for both, because this menu closes on PRESS (mousedown/touchstart)
          rather than click — Scrim's onClick would fire too late. */}
      {hasClone && (
        <Scrim
          variant="peek"
          progress={visible ? 1 : 0}
          position="absolute"
          interactive={false}
          transition="opacity 200ms ease-out"
        />
      )}
      {modal && (
        <div
          className="absolute inset-0"
          onMouseDown={onClose}
          onTouchStart={onClose}
        />
      )}

      {/* Lifted row clone (peek only) */}
      {hasClone && (
        <div
          className={
            bare
              ? 'absolute pointer-events-none'
              : 'absolute rounded-2xl bg-themewhite3 overflow-hidden pointer-events-none'
          }
          style={{
            left: anchorRect.left,
            top: anchorRect.top,
            width: anchorRect.width,
            ...(bare
              ? { filter: visible ? 'drop-shadow(0 14px 26px rgba(0,0,0,0.30))' : 'none' }
              : { boxShadow: visible ? '0 18px 44px rgba(0,0,0,0.28)' : '0 0 0 rgba(0,0,0,0)' }),
            transform: visible ? `translateY(${-lift}px) scale(1.05)` : 'translateY(0) scale(1)',
            transformOrigin: cloneOrigin,
            transition: visible
              ? 'transform 320ms cubic-bezier(0.2, 1.5, 0.5, 1), filter 320ms ease-out, box-shadow 320ms ease-out'
              : 'transform 240ms ease-in, filter 240ms ease-in, box-shadow 240ms ease-in',
          }}
        >
          {row}
        </div>
      )}

      {/* Action menu */}
      {isList ? (
        <animated.div
          ref={menuRef}
          className="absolute rounded-2xl bg-themewhite3 overflow-hidden select-none"
          style={{
            left: menuLeft,
            // Down/peek: top is fixed, height grows downward. Open-up: keep the bottom
            // edge planted (anchorRect.top − GAP) so the card grows/shrinks upward as
            // the height springs between levels — no jump at the anchored edge.
            top: openUp
              ? heightSpring.height.to((h) => Math.max(vTop + SAFE, anchorRect.top - GAP - h))
              : menuTop,
            width: menuW,
            height: heightSpring.height,
            WebkitTouchCallout: 'none',
            touchAction: 'manipulation',
            boxShadow: visible ? '0 18px 44px rgba(0,0,0,0.28)' : '0 0 0 rgba(0,0,0,0)',
            transform: visible ? 'scale(1) translateY(0)' : menuHidden,
            opacity: visible ? 1 : 0,
            transformOrigin: menuOrigin,
            transition: menuTransition,
            pointerEvents: modal ? undefined : 'auto',
          }}
        >
          {/* Invisible sizer — the settling level, measured so the height spring has a
              target. The visible levels are absolute, so they can't size the card. */}
          <div ref={sizerRef} aria-hidden className="invisible absolute inset-x-0 top-0">
            {renderLevel(current)}
          </div>
          {/* Cross-sliding levels: descending pushes the new level in from the right,
              Back pops the old one out — over the morphing height. */}
          {levelTransitions((style, lvl) => (
            <animated.div style={style} className="absolute inset-x-0 top-0">
              {renderLevel(lvl)}
            </animated.div>
          ))}
        </animated.div>
      ) : (
        <ActionPill
          ref={menuRef}
          style={{
            position: 'absolute',
            pointerEvents: modal ? undefined : 'auto',
            left: menuLeft,
            top: menuTop,
            transform: visible ? 'scale(1) translateY(0)' : menuHidden,
            opacity: visible ? 1 : 0,
            transformOrigin: menuOrigin,
            transition: menuTransition,
          }}
        >
          {/* Submenu Back tile — pill layout can't host a full header, so drill-out
              rides as a leading chevron button. */}
          {!atRoot && (
            <button
              onClick={back}
              aria-label="Back"
              title={current.kind === 'menu' ? current.title : ''}
              className="w-9 h-9 rounded-full flex items-center justify-center text-tertiary active:scale-95 transition-all"
            >
              <ChevronLeft size={16} />
            </button>
          )}
          {activeItems.map((item) =>
            item.render ? (
              <Fragment key={item.key}>{item.render()}</Fragment>
            ) : (
              <MenuItemButton
                key={item.key}
                item={item}
                onSelect={(it) => {
                  if (it.submenu) { pushMenu(it.label, it.submenu); return }
                  it.onAction?.()
                  onClose()
                }}
              />
            ),
          )}
        </ActionPill>
      )}
    </div>
    </FooterSlotReset>,
    document.body,
  )
}
