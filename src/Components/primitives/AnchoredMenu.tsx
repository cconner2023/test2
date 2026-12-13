import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSpring, useTransition, animated } from '@react-spring/web'
import type { ReactNode, RefObject } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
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
import { MenuItemButton, contextMenuItemVariant, singleMenuAction, type ContextMenuItem, type MenuCardRow, type SearchLevelSpec } from '@/Components/primitives/ContextMenu'

interface AnchoredMenuProps {
  isOpen: boolean
  anchorRect?: DOMRect | null
  anchorRef?: RefObject<HTMLElement | null>
  row?: ReactNode
  items: ContextMenuItem[]
  onClose: () => void
  bare?: boolean
  align?: 'left' | 'right'
  direction?: 'auto' | 'up' | 'down'
  layout?: 'pill' | 'list'
  reactions?: ContextMenuItem[]
  header?: string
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

const MENU_H = 52
const GAP = 12
const SAFE = 12
const BASE_LIFT = 34

const LIST_W = 216
const ROW_H = 40
const LIST_PAD = 0
const STRIP_H = 52
const HEADER_H = 30
const BACK_HEADER_H = 52
const ROWS_MAX_H = 320
const rowsH = (n: number) => Math.min(n * ROW_H, ROWS_MAX_H)

const SEARCH_W = 300
const SEARCHBAR_H = 46
const SEARCH_BODY_H = 240
const SEARCH_SCROLL_H = SEARCHBAR_H + SEARCH_BODY_H
const SEARCH_MIN_SCROLL_H = 150
const ACTION_ROW_H = 48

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
      {item.selected && <SelectedCheck />}
    </>
  )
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
      {row.selected && <SelectedCheck />}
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

export function AnchoredMenu({ isOpen, anchorRect: anchorRectProp, anchorRef, row, items, onClose, bare = false, align = 'left', direction = 'auto', layout = 'pill', reactions, header, rootSearch, rootContent, centered = false, modal = true }: AnchoredMenuProps) {
  const { mounted, open: visible } = useOverlay(isOpen)
  const [heldRect, setHeldRect] = useState<DOMRect | null>(anchorRectProp ?? null)
  if (anchorRectProp && anchorRectProp !== heldRect) setHeldRect(anchorRectProp)
  const [liveRect, setLiveRect] = useState<DOMRect | null>(null)
  const [stack, setStack] = useState<Level[]>([])
  const kb = useKeyboardViewport(isOpen)
  const kbUp = !!kb
  const hasRect = useRef(false)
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
    immediate: firstH.current,
    config: { tension: 320, friction: 30 },
  })
  useEffect(() => { if (contentH != null) firstH.current = false }, [contentH])

  const depth = stack.length
  const prevDepth = useRef(0)
  const slideDir = depth >= prevDepth.current ? 1 : -1
  useEffect(() => { prevDepth.current = depth }, [depth])

  const levelTransitions = useTransition(current, {
    keys: (l) => l.key,
    from: { opacity: 0, transform: `translateX(${slideDir * 14}px)` },
    enter: { opacity: 1, transform: 'translateX(0px)' },
    leave: { opacity: 0, transform: `translateX(${slideDir * -14}px)` },
    initial: { opacity: 1, transform: 'translateX(0px)' },
    config: { tension: 320, friction: 30 },
  })

  useEffect(() => {
    if (mounted) return
    setStack([])
    setQuery('')
    firstH.current = true
    setContentH(undefined)
  }, [mounted])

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

  const plainMenu = atRoot && !row && !rootSearch && !rootContent && !reactions?.length && !header
  const wasOpen = useRef(false)
  const soleLatch = useRef<ContextMenuItem | null>(null)
  if (!isOpen) soleLatch.current = null
  else if (!wasOpen.current) soleLatch.current = plainMenu ? singleMenuAction(items) : null
  wasOpen.current = isOpen
  const soleAction = soleLatch.current
  const firedFor = useRef(false)
  useLayoutEffect(() => {
    if (!isOpen) { firedFor.current = false; return }
    const only = soleLatch.current
    if (!only || firedFor.current) return
    firedFor.current = true
    closeRef.current()
    only.onAction!()
  }, [isOpen])

  const anchorRect = centered ? appCentreRect() : anchorRef ? liveRect : (anchorRectProp ?? heldRect)
  if (soleAction) return null
  if (!mounted || !anchorRect) return null

  const vw = window.innerWidth
  const vTop = kb ? kb.top : 0
  const vBot = kb ? kb.top + kb.height : visibleBottom()
  const band = vBot - vTop

  const hasClone = !!row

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
  const menuW = isList ? listW : (activeItems.length + (!atRoot ? 1 : 0)) * 40 + 12

  const listRowsH = (rows: number, backHdr: boolean) =>
    rowsH(rows) + (backHdr ? BACK_HEADER_H : 0) + LIST_PAD
  const rootListH = listRowsH(items.length, false) + (showReactRow ? STRIP_H : 0) + (showHeader ? HEADER_H : 0)
  const submenuMaxH = items.reduce(
    (m, it) => (it.submenu ? Math.max(m, listRowsH(it.submenu.length, true)) : m),
    0,
  )
  const searchMaxH = hasSearch
    ? searchLevelH(rootSearch?.actions || items.some((i) => i.search?.actions) ? ACTION_ROW_H : 0)
    : 0
  const stableH = isList ? (rootContent ? rootContent.height : Math.max(rootListH, submenuMaxH, searchMaxH)) : MENU_H

  let lift = 0
  let menuTop: number
  let openUp = false
  if (centered) {
    menuTop = Math.max(vTop + SAFE, anchorRect.top - stableH / 2)
  } else if (hasClone) {
    const bottomNeed = (anchorRect.bottom + GAP + stableH + SAFE) - vBot
    const desiredLift = Math.max(BASE_LIFT, bottomNeed)
    const maxLift = Math.max(0, anchorRect.top - vTop - SAFE)
    lift = Math.min(desiredLift, maxLift)
    menuTop = anchorRect.bottom - lift + GAP
  } else {
    const spaceBelow = vBot - anchorRect.bottom
    openUp = direction === 'auto'
      ? spaceBelow < stableH + GAP + SAFE && anchorRect.top - vTop > spaceBelow
      : direction === 'up'
    menuTop = openUp ? anchorRect.top - GAP - menuH : anchorRect.bottom + GAP
    menuTop = Math.max(vTop + SAFE, Math.min(menuTop, vBot - stableH - SAFE))
  }

  const rawLeft = centered ? anchorRect.left - menuW / 2 : align === 'right' ? anchorRect.right - menuW : anchorRect.left
  const menuLeft = Math.max(SAFE, Math.min(rawLeft, vw - menuW - SAFE))
  const cloneOrigin = bare ? (align === 'right' ? 'right bottom' : 'left bottom') : 'center bottom'
  const vAlign = openUp ? 'bottom' : 'top'
  const menuOrigin = `${vAlign} ${align === 'right' ? 'right' : 'left'}`
  const menuHidden = hasClone ? 'scale(0.92) translateY(-8px)' : 'scale(0.96) translateY(12px)'
  const enterCurve = hasClone
    ? 'transform 260ms cubic-bezier(0.34, 1.45, 0.64, 1) 70ms, opacity 200ms ease-out 70ms'
    : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease-out'
  const menuTransition = visible
    ? `${enterCurve}, box-shadow 260ms ease-out`
    : 'transform 200ms ease-in, opacity 180ms ease-in, box-shadow 200ms ease-in'

  const renderRow = (item: ContextMenuItem) =>
    item.render ? (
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
    <FooterSlotReset>
    <div className="fixed inset-0" style={{ zIndex: 9998, pointerEvents: isOpen && modal ? undefined : 'none' }}>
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

      {isList ? (
        <animated.div
          ref={menuRef}
          className="absolute rounded-2xl bg-themewhite3 overflow-hidden select-none"
          style={{
            left: menuLeft,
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
          <div ref={sizerRef} aria-hidden className="invisible absolute inset-x-0 top-0">
            {renderLevel(current)}
          </div>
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
