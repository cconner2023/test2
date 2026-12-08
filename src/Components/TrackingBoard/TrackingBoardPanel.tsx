import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { UnderlineTabs } from '@/Components/primitives/UnderlineTabs'
import { ArrowRightLeft, ArrowRight, CircleCheck, Trash2, Ban, Pencil, Navigation, MapPinCheck, MapPin, X, ArrowUp, Plus, Copy } from 'lucide-react'
import { ListItemRow, RowMoreButton } from '@/Components/primitives/ListItemRow'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { ROW_META, useRowDensity } from '@/Components/primitives/rowDensity'
import { PersonnelGroupBand } from '@/Components/primitives/PersonnelRow'
import { BrnPinInput, BRN_PATTERN } from '@/Components/DomainInputs'
import { AnchoredMenu, MenuListRow } from '@/Components/primitives/AnchoredMenu'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { SwipeActionRow, type SwipeSide } from '@/Components/primitives/SwipeActionRow'
import { SwipeBindingPicker, type SwipeBindingDisplay } from '@/Components/Settings/SwipeActionsSection'
import { useIsTouch } from '@/Hooks/useIsMobile'
import {
  TRACKING_SWIPE_POOL, useTrackingSwipeActions, setTrackingSwipeActions, type TrackingSwipeBinding,
} from '../../Utilities/trackingSwipeActions'
import { SectionCard, PageSectionHeader } from '@/Components/primitives/Section'
import { MoreButton, type CardTint } from '@/Components/primitives/TintedCard'
import { formatDtg } from '../../Utilities/propertyDates'
import { ToggleSwitch } from '../Settings/ToggleSwitch'
import { MessageBubble } from '../Settings/MessageBubble'
import { SharedObjectPicker } from '../Messages/SharedObjectPicker'
import { UploadChip, useUploadTask } from '@/Components/primitives/UploadProgress'
import { deleteAttachments } from '../../lib/signal/attachmentService'
import { useMediaPickers, uploadMedia, type MediaSource } from '../../Hooks/useMediaPickers'
import { useAuthStore } from '../../stores/useAuthStore'
import type { DecryptedSignalMessage } from '../../lib/signal/transportTypes'
import type { LinkedFeatureRef } from '../../Types/MissionTypes'
import type { TrackingLink } from '../../Hooks/useTrackingBoardData'
import {
  positionOf, sinceAt, placeKey, samePlace, stationLabel, placeLabel, originUic,
  destinationLabel, moveTargets, boardLayout, isComplete, isPending, COMPLETE,
  type TrackingEntry, type TrackingComment, type TrackingTarget, type TrackingNetwork, type BoardGroupDef,
  type TrackingEditDraft,
} from './trackingModel'

export type { TrackingEntry, TrackingComment, TrackingEditDraft } from './trackingModel'

/**
 * Tracking Board — patient-flow board (BRN across places), echelon-aware.
 * Pure presentation over trackingModel.ts; data + writes live in the drawer
 * (useTrackingBoardData / useTrackingWrite).
 *
 * Every BRN sits at one station — a map feature marked "Add to tracking board",
 * shown by its cluster plus every cluster live-receiving from it — or at none
 * (Pending: the lack of a station, not a feature). Complete =
 * dispositioned, a place of its own at the far end. In transit
 * is a card marker ("→ destination"), not a place. A board shows patients ORIGINATED in the viewer's
 * cluster or below (origin + ancestors visibility), so a Role II board carries
 * its Role Is' patients and follows them up to Role III.
 * Desktop: T2T-style grid — a leading Pending column, then one flat column per
 * station, grouped by owning cluster (own first, then Role I → Role III),
 * then a trailing Complete column; the current place's whole cell is the marker. Rail / mobile tabs: the viewer's own
 * places one by one, every other cluster as one group.
 *
 * Data: one hidden calendar event per visit carrying tracking_data
 * { brn, moves[{ to: pin ref }], transit, comments[] } (Types/TrackingTypes.ts),
 * fanned to origin + ancestors. Stations are pins in E2E map overlays — names
 * only; entries reference them by id.
 * Comments ride the same E2E event payload (free text may carry PHI — never a
 * plaintext column, log or push body). moves[] / comments[] union-merge by id;
 * BRN last-write-wins.
 */

// ── Board scope ──
// viewerId = operating-as cluster: its stations are the board's columns / groups.

interface BoardScope {
  net: TrackingNetwork
  viewerId: string
}
const BoardScopeContext = createContext<BoardScope>({ net: { clusters: [], places: [] }, viewerId: '' })
export const TrackingBoardScope = BoardScopeContext.Provider
const useBoardScope = () => useContext(BoardScopeContext)

// ── Helpers ──

export const fmtTime = (ms: number) =>
  new Date(ms).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false }).replace(':', '')
/** Military date-time — 31OCT26 1423. */
const fmtDateTime = (ms: number) => `${formatDtg(new Date(ms).toISOString())} ${fmtTime(ms)}`

export const filterEntries = (entries: TrackingEntry[], query: string) => {
  const q = query.trim().toUpperCase()
  return q ? entries.filter(e => e.brn.includes(q)) : entries
}

/** A board group's stations. */
const groupPlaces = (g: BoardGroupDef) => g.places

interface ListProps {
  entries: TrackingEntry[]
  now: number
  activeId: string | null
  onSelect: (entry: TrackingEntry) => void
}

// ── Desktop: main-pane overview grid (T2T idiom — BRN rows × place columns) ──

const BRN_COL_WIDTH = 140
const CELL_MIN_WIDTH = 110
const ROW_HEIGHT = 36
const DRAG_LIFT_PX = 4
const GRID_UNDO_MS = 2500
const EDGE_SCROLL_ZONE = 56
const EDGE_SCROLL_MAX = 18
const UNDO_ROW_H = 40
const UNDO_CARD_W = 132
const RAIL_HIGHLIGHT: Accent = { bg: 'bg-themeblue3', border: 'border-themeblue3', text: 'text-themeblue3' }
const undoAccent = (to: TrackingTarget): Accent => (to ? accentForTarget(to) : RAIL_HIGHLIGHT)

interface GridColumn {
  key: string
  label: string
  here: (e: TrackingEntry) => boolean
  target: TrackingTarget
  station: LinkedFeatureRef | null
}

type GridVerb = 'move' | 'transit'

interface GridDrop {
  key: string
  verb: GridVerb
  zone: 'head' | 'body'
}

interface GridPending {
  entry: TrackingEntry
  col: GridColumn
  verb: GridVerb
  at: number
  rect: DOMRect | null
}

interface GridDragState {
  entry: TrackingEntry
  dx: number
  dy: number
  w: number
  h: number
  over: GridDrop | null
}

function GridUndoRow({ ms, accent, onUndo }: { ms: number; accent: Accent; onUndo: () => void }) {
  const [run, setRun] = useState(false)
  useEffect(() => {
    const id = requestAnimationFrame(() => setRun(true))
    return () => cancelAnimationFrame(id)
  }, [])
  return (
    <div className="relative">
      <MenuListRow
        item={{ key: 'undo', label: 'Undo', tone: accent.text, onAction: onUndo }}
        onSelect={it => it.onAction?.()}
      />
      <span className="absolute bottom-0 inset-x-0 h-[3px] bg-primary/5">
        <span
          className={`block h-full ${accent.bg}`}
          style={{ width: run ? '100%' : '0%', transition: `width ${ms}ms linear` }}
        />
      </span>
    </div>
  )
}

const cellRect = (id: string, colKey: string) =>
  document.querySelector<HTMLElement>(`[data-brn-row="${CSS.escape(id)}"] [data-drop-col="${CSS.escape(colKey)}"]`)?.getBoundingClientRect() ?? null

function dropAt(x: number, y: number): GridDrop | null {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop-col]')
  if (!el) return null
  const key = el.dataset.dropCol
  if (!key) return null
  return {
    key,
    verb: el.dataset.dropVerb === 'transit' ? 'transit' : 'move',
    zone: el.dataset.dropZone === 'head' ? 'head' : 'body',
  }
}

function useGridMoveDrag(
  columns: GridColumn[],
  scrollRef: RefObject<HTMLDivElement | null>,
  onMove: CardActions['onMove'],
  onTransit: CardActions['onTransit'],
) {
  const [drag, setDrag] = useState<GridDragState | null>(null)
  const [pending, setPending] = useState<GridPending | null>(null)
  const grab = useRef<{ entry: TrackingEntry; x0: number; y0: number; dx: number; dy: number; w: number; h: number; lifted: boolean } | null>(null)
  const swallow = useRef(false)
  const cols = useRef(columns)
  cols.current = columns
  const write = useRef({ onMove, onTransit })
  write.current = { onMove, onTransit }
  const live = useRef<GridPending | null>(null)
  const timer = useRef<number | null>(null)
  const raf = useRef<number | null>(null)
  const pointer = useRef({ x: 0, y: 0 })
  const ghostRef = useRef<HTMLDivElement | null>(null)
  const ghostPos = useRef({ x: 0, y: 0 })

  const commit = (p: GridPending | null) => {
    if (!p) return
    if (p.verb === 'transit' && p.col.station) write.current.onTransit(p.entry, p.col.station, p.at)
    else write.current.onMove(p.entry, p.col.target, p.at)
  }

  useEffect(() => () => {
    if (timer.current != null) clearTimeout(timer.current)
    if (raf.current != null) cancelAnimationFrame(raf.current)
    const p = live.current
    live.current = null
    if (!p) return
    if (p.verb === 'transit' && p.col.station) write.current.onTransit(p.entry, p.col.station, p.at)
    else write.current.onMove(p.entry, p.col.target, p.at)
  }, [])

  const undo = () => {
    if (timer.current != null) { clearTimeout(timer.current); timer.current = null }
    live.current = null
    setPending(null)
  }

  const flush = () => {
    if (timer.current != null) { clearTimeout(timer.current); timer.current = null }
    const p = live.current
    live.current = null
    commit(p)
    setPending(null)
  }

  const arm = (next: GridPending) => {
    if (timer.current != null) { clearTimeout(timer.current); timer.current = null }
    commit(live.current)
    live.current = next
    setPending(next)
    timer.current = window.setTimeout(() => {
      timer.current = null
      const p = live.current
      live.current = null
      commit(p)
      setPending(null)
    }, GRID_UNDO_MS)
  }

  const homeKey = (e: TrackingEntry) => (isComplete(e) ? COMPLETE : placeKey(positionOf(e)))

  const valid = (e: TrackingEntry, d: GridDrop | null): GridColumn | null => {
    if (!d) return null
    const col = cols.current.find(c => c.key === d.key)
    if (!col) return null
    const p = live.current
    const at = p && p.entry.id === e.id && p.verb === 'move' ? p.col.key : homeKey(e)
    if (d.verb === 'move') return col.key === at ? null : col
    if (!col.station || isComplete(e) || col.key === at) return null
    if (e.transit && samePlace(col.station, e.transit.to)) return null
    return col
  }

  const stop = () => {
    grab.current = null
    if (raf.current != null) { cancelAnimationFrame(raf.current); raf.current = null }
    setDrag(null)
  }

  const track = (over: GridDrop | null) => setDrag(prev => {
    if (!prev) return prev
    if (prev.over?.key === over?.key && prev.over?.verb === over?.verb && prev.over?.zone === over?.zone) return prev
    return { ...prev, over }
  })

  const edgeScroll = () => {
    if (raf.current != null) return
    const step = () => {
      const sc = scrollRef.current
      if (!sc || !grab.current?.lifted) { raf.current = null; return }
      const r = sc.getBoundingClientRect()
      const near = pointer.current.x - r.left
      const far = r.right - pointer.current.x
      let d = 0
      if (near < EDGE_SCROLL_ZONE) d = -Math.ceil(((EDGE_SCROLL_ZONE - near) / EDGE_SCROLL_ZONE) * EDGE_SCROLL_MAX)
      else if (far < EDGE_SCROLL_ZONE) d = Math.ceil(((EDGE_SCROLL_ZONE - far) / EDGE_SCROLL_ZONE) * EDGE_SCROLL_MAX)
      if (d !== 0) {
        sc.scrollLeft += d
        track(dropAt(pointer.current.x, pointer.current.y))
      }
      raf.current = requestAnimationFrame(step)
    }
    raf.current = requestAnimationFrame(step)
  }

  const cell = (entry: TrackingEntry, source: boolean) => ({
    onPointerDown: (ev: ReactPointerEvent<HTMLElement>) => {
      swallow.current = false
      if (!source || ev.pointerType === 'touch' || ev.button !== 0) return
      const r = ev.currentTarget.getBoundingClientRect()
      grab.current = {
        entry, x0: ev.clientX, y0: ev.clientY,
        dx: ev.clientX - r.left, dy: ev.clientY - r.top,
        w: r.width, h: r.height, lifted: false,
      }
      try { ev.currentTarget.setPointerCapture(ev.pointerId) } catch { }
    },
    onPointerMove: (ev: ReactPointerEvent<HTMLElement>) => {
      const g = grab.current
      if (!g) return
      pointer.current = { x: ev.clientX, y: ev.clientY }
      ghostPos.current = { x: ev.clientX - g.dx, y: ev.clientY - g.dy }
      const over = dropAt(ev.clientX, ev.clientY)
      if (!g.lifted) {
        if (Math.abs(ev.clientX - g.x0) < DRAG_LIFT_PX && Math.abs(ev.clientY - g.y0) < DRAG_LIFT_PX) return
        g.lifted = true
        swallow.current = true
        setDrag({ entry: g.entry, dx: g.dx, dy: g.dy, w: g.w, h: g.h, over })
        edgeScroll()
        return
      }
      const el = ghostRef.current
      if (el) el.style.transform = `translate3d(${ghostPos.current.x}px, ${ghostPos.current.y}px, 0)`
      track(over)
      edgeScroll()
    },
    onPointerUp: (ev: ReactPointerEvent<HTMLElement>) => {
      const g = grab.current
      stop()
      if (!g?.lifted) return
      const d = dropAt(ev.clientX, ev.clientY)
      const col = valid(g.entry, d)
      if (!col || !d) return
      if (live.current?.entry.id === g.entry.id && col.key === homeKey(g.entry)) { undo(); return }
      const seat = d.verb === 'transit' ? homeKey(g.entry) : col.key
      arm({ entry: g.entry, col, verb: d.verb, at: Date.now(), rect: cellRect(g.entry.id, seat) })
    },
    onPointerCancel: stop,
  })

  const hover = drag ? valid(drag.entry, drag.over) : null
  const hoverVerb = hover && drag?.over ? drag.over.verb : null

  const placeOf = (e: TrackingEntry): GridColumn | null => {
    if (drag?.entry.id === e.id && hover && hoverVerb === 'move') return hover
    if (pending?.entry.id === e.id && pending.verb === 'move') return pending.col
    return null
  }

  const transitOf = (e: TrackingEntry): LinkedFeatureRef | null => {
    if (drag?.entry.id === e.id && hover && hoverVerb === 'transit') return hover.station
    if (pending?.entry.id === e.id && pending.verb === 'transit') return pending.col.station
    return null
  }

  const ghostTint = drag ? (hover && hoverVerb === 'move' ? tintForTarget(hover.target) : tintFor(drag.entry)) : null

  const ghost = drag && ghostTint
    ? createPortal(
      <div
        ref={ghostRef}
        className="fixed left-0 top-0 pointer-events-none"
        style={{
          width: drag.w,
          height: drag.h,
          transform: `translate3d(${ghostPos.current.x}px, ${ghostPos.current.y}px, 0)`,
          zIndex: 10000,
        }}
      >
        <div className={`h-full w-full flex items-center px-2 rounded-lg shadow-lg ${ghostTint.shell} ${hover ? '' : 'opacity-40'}`}>
          <span className={`text-[9pt] font-mono font-semibold truncate ${ghostTint.foot}`}>
            {hoverVerb === 'transit' && hover ? `${drag.entry.brnLabel} → ${hover.label}` : drag.entry.brnLabel}
          </span>
        </div>
      </div>,
      document.body,
    )
    : null

  const undoMenu = (
    <AnchoredMenu
      isOpen={!!pending}
      anchorRect={pending?.rect ?? null}
      items={[]}
      rootContent={{
        height: UNDO_ROW_H,
        width: UNDO_CARD_W,
        node: pending && (
          <GridUndoRow
            key={pending.at}
            ms={GRID_UNDO_MS}
            accent={undoAccent(pending.col.target)}
            onUndo={undo}
          />
        ),
      }}
      onClose={flush}
      layout="list"
      modal={false}
    />
  )

  return {
    cell,
    placeOf,
    transitOf,
    stampOf: (e: TrackingEntry) => (pending?.entry.id === e.id ? pending.at : null),
    dropHot: (key: string) => !!hover && hover.key === key && drag?.over?.zone === 'head',
    swallowClick: () => { const s = swallow.current; swallow.current = false; return s },
    draggedId: drag?.entry.id ?? null,
    ghost,
    undoMenu,
  }
}

interface GridProps extends ListProps {
  onMove: CardActions['onMove']
  onTransit: CardActions['onTransit']
  onDelete: CardActions['onDelete']
}

export function TrackingGrid({ entries, activeId, onSelect, onMove, onTransit, onDelete }: GridProps) {
  const { net, viewerId } = useBoardScope()
  const scrollRef = useRef<HTMLDivElement>(null)
  const cardMenu = useBrnCardMenu({ onSelect, onMove, onTransit, onDelete }, () => null)
  // Pending leads, stations along the patient flow (Role I → Role III), Complete last.
  const columns: GridColumn[] = [
    { key: 'pending', label: 'Pending', here: isPending, target: null, station: null },
    ...boardLayout(net, viewerId).flatMap(g => groupPlaces(g)).map(pl => ({
      key: placeKey(pl.pos),
      label: pl.label,
      here: (e: TrackingEntry) => samePlace(positionOf(e), pl.pos),
      target: pl.pos,
      station: pl.pos,
    })),
    { key: COMPLETE, label: 'Complete', here: isComplete, target: COMPLETE, station: null },
  ]
  const dnd = useGridMoveDrag(columns, scrollRef, onMove, onTransit)
  const cols = `${BRN_COL_WIDTH}px repeat(${columns.length}, minmax(${CELL_MIN_WIDTH}px, 1fr))`
  return (
    <div className="relative h-full">
      <div ref={scrollRef} className="h-full overflow-auto bg-themewhite">
        <div className="min-w-max pb-8">
          {/* Column header — sticky, like the T2T time header */}
          <div className="sticky top-0 z-10 grid bg-themewhite border-b border-primary/10" style={{ gridTemplateColumns: cols }}>
            <div className="sticky left-0 z-20 flex items-center px-2 py-1.5 border-r border-primary/10 bg-themewhite">
              <span className="text-[9pt] font-semibold uppercase tracking-wider text-tertiary">BRN</span>
            </div>
            {columns.map(c => (
              <div
                key={c.key}
                data-drop-col={c.key}
                data-drop-verb={c.station ? 'transit' : 'move'}
                data-drop-zone="head"
                className={`flex items-center px-2 py-1.5 border-l border-l-primary/5 ${
                  dnd.dropHot(c.key) ? 'ring-2 ring-themeblue3 ring-inset bg-themeblue3/5' : ''
                }`}
              >
                <span className="text-[8.5pt] font-semibold uppercase tracking-wider text-tertiary truncate">{c.label}</span>
              </div>
            ))}
          </div>

          {/* BRN rows — the current place's whole cell is the marker */}
          {entries.map(e => {
            const active = activeId === e.id
            const placed = dnd.placeOf(e)
            const lifting = dnd.draggedId === e.id
            const slot = lifting && !!placed
            const transit = placed ? null : dnd.transitOf(e) ?? e.transit?.to ?? null
            const stamp = dnd.stampOf(e)
            const tint = placed ? tintForTarget(placed.target) : tintFor(e)
            const row = placed ? rowTintForTarget(placed.target) : rowTintFor(e)
            return (
              <button
                key={e.id}
                type="button"
                data-brn-row={e.id}
                onClick={() => { if (!dnd.swallowClick()) onSelect(e) }}
                onContextMenu={ev => {
                  ev.preventDefault()
                  cardMenu.setMenu({ entry: e, rect: new DOMRect(ev.clientX, ev.clientY, 0, 0), mode: 'all' })
                }}
                className="grid w-full text-left border-b border-primary/5 select-none"
                style={{ gridTemplateColumns: cols, height: ROW_HEIGHT }}
              >
                <div className="sticky left-0 z-[5] flex items-center gap-2 px-2 border-r border-primary/10 bg-themewhite">
                  {active && <span className={`absolute inset-0 ${row}`} />}
                  <span className="relative text-[10pt] font-mono font-medium text-primary truncate flex-1">{e.brnLabel}</span>
                </div>
                {/* Current cell wears the place tint — same shell + text as the cards */}
                {columns.map(c => {
                  const here = placed ? placed.key === c.key : c.here(e)
                  return (
                    <div
                      key={c.key}
                      data-drop-col={c.key}
                      data-drop-verb="move"
                      data-drop-zone="body"
                      {...dnd.cell(e, here)}
                      className={`flex items-center px-2 border-l border-l-primary/5 ${
                        here ? `${tint.shell} ${slot ? 'ring-1 ring-inset ring-primary/20' : ''} ${lifting ? 'cursor-grabbing' : 'cursor-grab'}` : active ? row : ''
                      }`}
                    >
                      {here && !slot && (transit
                        ? <span className={`text-[9pt] font-semibold truncate ${tint.foot}`}>→ {destinationLabel(net, transit)}</span>
                        : <span className={`text-[9pt] font-mono font-semibold truncate ${tint.foot}`}>{fmtDateTime(stamp ?? sinceAt(e))}</span>)}
                    </div>
                  )
                })}
              </button>
            )
          })}
        </div>
      </div>
      {dnd.undoMenu}
      {dnd.ghost}
      {cardMenu.surfaces}
    </div>
  )
}

// ── Grouping shared by the desktop rail and the mobile tabs ──
// Pending first, stations along the patient flow (the grid's columns, same
// labels), Complete last.

/** 'all', 'pending', 'complete' or a station key. */
export type TrackingCategory = string

export interface BoardGroup {
  key: TrackingCategory
  label: string
  match: (e: TrackingEntry) => boolean
}

export function boardGroups(net: TrackingNetwork, viewerId: string): BoardGroup[] {
  const out: BoardGroup[] = [{ key: 'pending', label: 'Pending', match: isPending }]
  for (const g of boardLayout(net, viewerId)) {
    for (const pl of groupPlaces(g)) out.push({ key: placeKey(pl.pos), label: pl.label, match: e => samePlace(positionOf(e), pl.pos) })
  }
  out.push({ key: COMPLETE, label: 'Complete', match: isComplete })
  return out
}

// ── Desktop left rail: list grouped by place ──
// Calendar personnel-filter idiom: collapsible PersonnelGroupBand per group,
// condensed BRN cards (BrnRailCard) under it. No counts / dwell indicators.

export function TrackingBoardList({ entries, activeId, onSelect, onMove, onTransit, onDelete }: ListProps & CardActions) {
  const { net, viewerId } = useBoardScope()
  const cardMenu = useBrnCardMenu({ onSelect, onMove, onTransit, onDelete }, e => (
    <div className="rounded-xl bg-themewhite overflow-hidden"><BrnRailRow entry={e} /></div>
  ))
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  const toggle = (key: string) => setCollapsed(prev => {
    const next = new Set(prev)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    return next
  })
  return (
    <div className="pb-8">
      {boardGroups(net, viewerId).map(g => {
        const rows = entries.filter(g.match)
        const open = !collapsed.has(g.key)
        return (
          <div key={g.key}>
            <PersonnelGroupBand
              label={g.label}
              expanded={open}
              onToggle={() => toggle(g.key)}
            />
            {open && rows.length > 0 && (
              <div className="py-1">
                {rows.map(e => (
                  <BrnRailCard
                    key={e.id}
                    entry={e}
                    active={activeId === e.id}
                    onOpen={() => cardMenu.open(e)}
                    onMenu={rect => cardMenu.setMenu({ entry: e, rect, mode: 'all' })}
                  />
                ))}
              </div>
            )}
          </div>
        )
      })}
      {cardMenu.surfaces}
    </div>
  )
}

// ── Mobile: category strip + BRN cards ──

/** Horizontal-scroll category strip: All, own places, then other clusters.
 *  Plain text tabs; the active one alone carries a themeblue3 underline. */
export function TrackingCategoryBar({ value, onChange }: { entries: TrackingEntry[]; value: TrackingCategory; onChange: (v: TrackingCategory) => void }) {
  const { net, viewerId } = useBoardScope()
  const tabs = [{ key: 'all', label: 'All' }, ...boardGroups(net, viewerId).map(g => ({ key: g.key, label: g.label }))]
  return <UnderlineTabs tabs={tabs} value={value} onChange={onChange} ariaLabel="Location" />
}

export function filterByCategory(entries: TrackingEntry[], cat: TrackingCategory, net: TrackingNetwork, viewerId: string): TrackingEntry[] {
  if (cat === 'all') return entries
  const g = boardGroups(net, viewerId).find(x => x.key === cat)
  return g ? entries.filter(g.match) : entries
}

export const brnCardFace = (id: string) =>
  document.querySelector<HTMLElement>(`[data-brn-card="${CSS.escape(id)}"] [data-card-face]`)

interface CardActions {
  onSelect: (entry: TrackingEntry) => void
  /** Move a BRN to a station its origin's chain shows, Pending (null) or Complete. */
  onMove: (entry: TrackingEntry, to: TrackingTarget, at?: number) => void
  /** Set / clear (null) the "leaving → destination station" marker. */
  onTransit: (entry: TrackingEntry, to: LinkedFeatureRef | null, at?: number) => void
  /** Remove the BRN from the board — called after the ConfirmDialog. */
  onDelete: (entry: TrackingEntry) => void
}

interface CardListProps extends CardActions {
  entries: TrackingEntry[]
}

/** Swipe-binding display — shared by the card reveal and the settings picker. */
export const TRACKING_SWIPE_DISPLAY: Record<TrackingSwipeBinding, SwipeBindingDisplay> = {
  open: { label: 'Edit', icon: Pencil, panel: 'bg-themeblue2' },
  move: { label: 'Move', icon: ArrowRightLeft, panel: 'bg-themeblue3' },
  delete: { label: 'Delete', icon: Trash2, panel: 'bg-themeredred' },
  off: { label: 'None', icon: Ban, panel: null },
}

/** Station shell tints, by pin-id hash — the card sits
 *  on its place's color (footer band reads on it), so the board scans by color
 *  before text. Pending is always gray, Complete always green. Footer text is always the theme's
 *  text-primary — accent tokens (themeblue3, themeredred…) stay dark in dark
 *  themes and vanish on the tinted shell; the shell carries the color. */
const PENDING_TINT: CardTint = { shell: 'bg-themegray1/30', foot: 'text-primary' }
const COMPLETE_TINT: CardTint = { shell: 'bg-themegreen/25', foot: 'text-primary' }
const STATION_TINTS: CardTint[] = [
  { shell: 'bg-themeblue1/30', foot: 'text-primary' },
  { shell: 'bg-themeyellow/30', foot: 'text-primary' },
  { shell: 'bg-themeblue2/25', foot: 'text-primary' },
  { shell: 'bg-themepurple/25', foot: 'text-primary' },
  { shell: 'bg-themered/30', foot: 'text-primary' },
]
export function tintForTarget(to: TrackingTarget): CardTint {
  if (to === COMPLETE) return COMPLETE_TINT
  if (!to) return PENDING_TINT
  return STATION_TINTS[tintIndex(to.feature_id)]
}
export const tintFor = (e: TrackingEntry): CardTint => tintForTarget(isComplete(e) ? COMPLETE : positionOf(e))

const PENDING_ROW = 'bg-themegray1/15'
const COMPLETE_ROW = 'bg-themegreen/15'
const STATION_ROWS = [
  'bg-themeblue1/15',
  'bg-themeyellow/15',
  'bg-themeblue2/15',
  'bg-themepurple/15',
  'bg-themered/15',
]
export function rowTintForTarget(to: TrackingTarget): string {
  if (to === COMPLETE) return COMPLETE_ROW
  if (!to) return PENDING_ROW
  return STATION_ROWS[tintIndex(to.feature_id)]
}
export const rowTintFor = (e: TrackingEntry): string => rowTintForTarget(isComplete(e) ? COMPLETE : positionOf(e))

// Hash of the place id — stable on every device and board, no lookup, and a
// place added later gets a color too.
function tintIndex(featureId: string) {
  let h = 0
  for (const ch of featureId) h = (h * 31 + ch.charCodeAt(0)) | 0
  return Math.abs(h) % STATION_TINTS.length
}

interface Accent { bg: string; border: string; text: string }
const PENDING_ACCENT: Accent = { bg: 'bg-themegray1', border: 'border-themegray1', text: 'text-themegray1' }
const COMPLETE_ACCENT: Accent = { bg: 'bg-themegreen', border: 'border-themegreen', text: 'text-themegreen' }
const STATION_ACCENTS: Accent[] = [
  { bg: 'bg-themeblue1', border: 'border-themeblue1', text: 'text-themeblue1' },
  { bg: 'bg-themeyellow', border: 'border-themeyellow', text: 'text-themeyellow' },
  { bg: 'bg-themeblue2', border: 'border-themeblue2', text: 'text-themeblue2' },
  { bg: 'bg-themepurple', border: 'border-themepurple', text: 'text-themepurple' },
  { bg: 'bg-themered', border: 'border-themered', text: 'text-themered' },
]
export function accentForTarget(to: TrackingTarget): Accent {
  if (to === COMPLETE) return COMPLETE_ACCENT
  if (!to) return PENDING_ACCENT
  return STATION_ACCENTS[tintIndex(to.feature_id)]
}
export const accentFor = (e: TrackingEntry): Accent => accentForTarget(isComplete(e) ? COMPLETE : positionOf(e))

/** Footer parts: location (→ destination while in transit) · since / en-route stamp. */
function useBrnFoot(entry: TrackingEntry) {
  const { net } = useBoardScope()
  const t = entry.transit
  const left = (
    <>
      {placeLabel(net, entry)}
      {t && <> <ArrowRight size={10} className="inline -mt-px" /> {destinationLabel(net, t.to)}</>}
    </>
  )
  const right = t ? `En route ${fmtTime(t.at)}` : `Since ${fmtDateTime(sinceAt(entry))}`
  return { left, right }
}

export function BrnSheetHead({ entry, only }: { entry: TrackingEntry; only?: 'title' | 'place' }) {
  const { net } = useBoardScope()
  const { left } = useBrnFoot(entry)
  const uic = originUic(net.clusters, entry)
  return (
    <>
      {only !== 'place' && (
        <p className="min-w-0 truncate leading-tight">
          <span className="text-[15pt] font-mono font-bold tracking-wide text-primary">{entry.brnLabel}</span>
          {uic && <span className="text-[15pt] font-mono font-bold tracking-wide text-primary"> · {uic}</span>}
        </p>
      )}
      {only !== 'title' && <p className={`${only ? '' : 'mt-0.5 '}min-w-0 truncate text-[9.5pt] text-tertiary`}>{left}</p>}
    </>
  )
}

function BrnCard({ entry, onMore }: { entry: TrackingEntry; onMore?: (rect: DOMRect) => void }) {
  const { net } = useBoardScope()
  const { left } = useBrnFoot(entry)
  const uic = originUic(net.clusters, entry)
  const at = entry.transit ? entry.transit.at : sinceAt(entry)
  return (
    <div data-card-face className="relative grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-0.5 rounded-2xl bg-themewhite2 py-3 pl-[18px] pr-3.5 overflow-hidden">
      <span data-morph-fade className={`absolute inset-y-0 left-0 w-[5px] ${accentFor(entry).bg}`} />
      <span className="min-w-0 truncate leading-tight text-[14pt] font-mono font-bold tracking-wide text-primary">{entry.brnLabel}</span>
      <span className="leading-tight text-right whitespace-nowrap text-[14pt] font-mono font-medium tracking-wide text-primary">{uic}</span>
      {onMore
        ? <span data-morph-fade className="col-start-3 row-start-1 row-span-2 -my-1.5 -mr-[7px]"><MoreButton onMore={onMore} compact={false} /></span>
        : <span className="col-start-3 row-start-1 row-span-2" />}
      <span className="min-w-0 truncate text-[9.5pt] text-tertiary">{left}</span>
      <span data-morph-fade className="text-[9pt] font-mono text-tertiary text-right whitespace-nowrap">{fmtDateTime(at)}</span>
    </div>
  )
}

/** Desktop rail row: BRN · UIC over station · DTG, ellipsis.
 *  Rail row and its lifted clone. */
function BrnRailRow({ entry, active = false, onMore }: { entry: TrackingEntry; active?: boolean; onMore?: (rect: DOMRect) => void }) {
  const { net } = useBoardScope()
  const { left } = useBrnFoot(entry)
  const uic = originUic(net.clusters, entry)
  const at = entry.transit ? entry.transit.at : sinceAt(entry)
  const top = 'text-[10pt] font-mono font-medium text-primary'
  return (
    <ListItemRow
      as="div"
      className={`px-4 py-2.5 cursor-pointer ${active ? 'bg-themeblue3/10' : 'hover:bg-primary/3'}`}
      center={
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5">
          <span className={`${top} truncate`}>{entry.brnLabel}</span>
          <span className={`${top} text-right`}>{uic}</span>
          <span className={`${ROW_META} truncate`}>{left}</span>
          <span className={`${ROW_META} font-mono text-right`}>{fmtDateTime(at)}</span>
        </div>
      }
      right={onMore && <RowMoreButton onMore={onMore} />}
    />
  )
}

/** Desktop rail row. Click opens the BRN PaneCard over the grid pane;
 *  right-click / long-press / ellipsis lifts it into the shared card menu. */
function BrnRailCard({ entry, active, onOpen, onMenu }: {
  entry: TrackingEntry
  active: boolean
  onOpen: () => void
  onMenu: (rect: DOMRect) => void
}) {
  return (
    <div data-brn-rail={entry.id}>
      <SwipeActionRow
        surfaceClassName="bg-themewhite"
        onClick={onOpen}
        onLongPress={onMenu}
      >
        <BrnRailRow entry={entry} active={active} onMore={onMenu} />
      </SwipeActionRow>
    </div>
  )
}

/** "Move to" targets — one flat list: Pending, every station on the board (board
 *  order), then Complete, minus the BRN's current spot. No per-cluster buckets.
 *  Moving a Complete BRN reopens it. */
export function trackingMoveItems(e: TrackingEntry, onMove: (entry: TrackingEntry, to: TrackingTarget) => void, net: TrackingNetwork, viewerId: string): ContextMenuItem[] {
  const at = positionOf(e)
  const pending: ContextMenuItem[] = isPending(e) ? [] : [{ key: 'pending', label: 'Pending', icon: ArrowRight, onAction: () => onMove(e, null) }]
  const complete: ContextMenuItem[] = isComplete(e) ? [] : [{ key: COMPLETE, label: 'Complete', icon: CircleCheck, onAction: () => onMove(e, COMPLETE) }]
  const places: ContextMenuItem[] = moveTargets(net, viewerId)
    .filter(pl => !samePlace(pl.pos, at))
    .map(pl => ({ key: placeKey(pl.pos), label: pl.label, icon: ArrowRight, onAction: () => onMove(e, pl.pos) }))
  return [...pending, ...places, ...complete]
}

/** "Send to" destinations — the same flat station list, minus where the BRN
 *  sits / is already headed. */
export function trackingTransitItems(e: TrackingEntry, onTransit: (entry: TrackingEntry, to: LinkedFeatureRef | null) => void, net: TrackingNetwork, viewerId: string): ContextMenuItem[] {
  const at = positionOf(e)
  return moveTargets(net, viewerId)
    .filter(d => !samePlace(d.pos, at) && !(e.transit && samePlace(d.pos, e.transit.to)))
    .map(d => ({ key: placeKey(d.pos), label: d.label, icon: Navigation, onAction: () => onTransit(e, d.pos) }))
}

/** BRN action menu — shared by the card long-press, the mobile detail Sheet
 *  ellipsis and the desktop header ellipsis. `onOpen` omitted = already open. */
export function buildTrackingMenuItems(e: TrackingEntry, h: {
  onEdit?: (entry: TrackingEntry) => void
  onMove: (entry: TrackingEntry, to: TrackingTarget) => void
  /** Set (or clear, null) the "leaving → destination station" marker. */
  onTransit: (entry: TrackingEntry, to: LinkedFeatureRef | null) => void
  onDelete: (entry: TrackingEntry) => void
  net: TrackingNetwork
  viewerId: string
}): ContextMenuItem[] {
  const t = e.transit
  // Complete = done moving; reopen through Move to… first.
  const sendTo = isComplete(e) ? [] : trackingTransitItems(e, h.onTransit, h.net, h.viewerId)
  return [
    ...(h.onEdit ? [{ key: 'edit', label: 'Edit', icon: Pencil, onAction: () => h.onEdit!(e) }] : []),
    { key: 'move', label: 'Move to…', icon: ArrowRightLeft, submenu: trackingMoveItems(e, h.onMove, h.net, h.viewerId) },
    // In transit: land them (move to the destination) or call it off.
    ...(t ? [
      { key: 'arrived', label: 'Arrived', icon: MapPinCheck, onAction: () => h.onMove(e, t.to) },
      { key: 'cancel-transit', label: 'Cancel en route', icon: X, onAction: () => h.onTransit(e, null) },
    ] : []),
    ...(sendTo.length > 0 ? [{ key: 'send', label: t ? 'Redirect to…' : 'Send to…', icon: Navigation, submenu: sendTo }] : []),
    { key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onAction: () => h.onDelete(e) },
  ]
}

function useBrnCardMenu(
  { onSelect, onMove, onTransit, onDelete }: CardActions,
  row: (entry: TrackingEntry) => ReactNode,
) {
  const { net, viewerId } = useBoardScope()
  // mode 'all' = full menu; 'move' = swipe-bound Move, straight to the places.
  const [menu, setMenu] = useState<{ entry: TrackingEntry; rect: DOMRect; mode: 'all' | 'move' } | null>(null)
  const [pendingDelete, setPendingDelete] = useState<TrackingEntry | null>(null)

  const open = (e: TrackingEntry) => onSelect(e)
  const moveItems = (e: TrackingEntry) => trackingMoveItems(e, onMove, net, viewerId)
  const menuItems = (e: TrackingEntry) => buildTrackingMenuItems(e, { onMove, onTransit, onDelete: setPendingDelete, net, viewerId })

  const surfaces = (
    <>
      <AnchoredMenu
        isOpen={!!menu}
        anchorRect={menu?.rect ?? null}
        row={menu && row(menu.entry)}
        items={menu ? (menu.mode === 'move' ? moveItems(menu.entry) : menuItems(menu.entry)) : []}
        header={menu?.mode === 'move' ? 'Move to' : undefined}
        onClose={() => setMenu(null)}
        layout="list"
      />
      <ConfirmDialog
        visible={!!pendingDelete}
        title={`Remove ${pendingDelete?.brnLabel ?? ''} from the board?`}
        confirmLabel="Delete"
        variant="danger"
        onConfirm={() => { if (pendingDelete) onDelete(pendingDelete); setPendingDelete(null) }}
        onCancel={() => setPendingDelete(null)}
      />
    </>
  )

  return { open, setMenu, setPendingDelete, surfaces }
}

export function TrackingCardList({ entries, onSelect, onMove, onTransit, onDelete }: CardListProps) {
  const swipe = useTrackingSwipeActions()
  const cardMenu = useBrnCardMenu({ onSelect, onMove, onTransit, onDelete }, e => <BrnCard entry={e} />)

  const fire = (b: TrackingSwipeBinding, e: TrackingEntry, rect: DOMRect) => {
    if (b === 'open') cardMenu.open(e)
    else if (b === 'move') cardMenu.setMenu({ entry: e, rect, mode: 'move' })
    else if (b === 'delete') cardMenu.setPendingDelete(e)
  }

  const sideFor = (b: TrackingSwipeBinding, e: TrackingEntry): SwipeSide | null => {
    const d = TRACKING_SWIPE_DISPLAY[b]
    return d.panel ? { icon: d.icon, panel: d.panel, danger: b === 'delete', onFire: rect => fire(b, e, rect) } : null
  }

  return (
    <div className="px-3 pb-8 space-y-2 overflow-x-clip">
      {entries.map(e => (
        <div key={e.id} data-brn-card={e.id}>
          <SwipeActionRow
            reveal="chip"
            className="rounded-2xl"
            surfaceClassName="rounded-2xl"
            ltr={sideFor(swipe.ltr, e)}
            rtl={sideFor(swipe.rtl, e)}
            onClick={() => cardMenu.open(e)}
            onLongPress={rect => cardMenu.setMenu({ entry: e, rect, mode: 'all' })}
          >
            <BrnCard entry={e} onMore={rect => cardMenu.setMenu({ entry: e, rect, mode: 'all' })} />
          </SwipeActionRow>
        </div>
      ))}
      {cardMenu.surfaces}
    </div>
  )
}

// ── Detail ──

/** Own = the author stamp matches this member's rank + last name (comments
 *  carry a display name, not a user id — same string the writer stamps). */
function useOwnStamp() {
  const rank = useAuthStore(s => s.profile?.rank) ?? ''
  const last = useAuthStore(s => s.profile?.lastName) ?? ''
  return [rank, last].filter(Boolean).join(' ')
}

interface ThreadItem {
  key: string
  text: string
  by: string
  at: number
  editedBy?: string
  attachment?: TrackingComment['attachment']
  /** Sent from the Edit form's input, not saved yet — clock glyph like a sending message. */
  pending?: boolean
  /** Check-in / move, not a comment — never takes the Edit menu. */
  history?: boolean
}

/** Ordered by first write (chat order), so an edit doesn't move the bubble. */
const commentItem = (c: TrackingComment, text = c.text): ThreadItem =>
  ({ key: c.id, text, by: c.by, at: c.at, editedBy: c.editedBy, attachment: c.attachment })

/** Check-in + moves as incoming messages from "System": they are the
 *  cluster's actions, not a member's (legacy move `by` is ignored). */
function historyItems(net: TrackingNetwork, entry: TrackingEntry): ThreadItem[] {
  return [
    { key: `checkin-${entry.id}`, text: 'Checked in', by: 'System', at: entry.checkedInAt, history: true },
    ...entry.moves.map(m => ({
      key: `move-${m.id}`,
      text: m.complete ? 'Complete' : `Moved to ${stationLabel(net, m.to)}`,
      by: 'System',
      at: m.at,
      history: true,
    })),
  ]
}

/** One conversation: history and comments by time; ties keep history first. */
const byTime = (items: ThreadItem[]) =>
  items.map((i, n) => [i, n] as const).sort(([a, na], [b, nb]) => a.at - b.at || na - nb).map(([i]) => i)

/** Item → the message shape MessageBubble renders (text, or the chat's own
 *  image / file content). */
const itemMessage = (i: ThreadItem): DecryptedSignalMessage => ({
  id: i.key,
  senderId: i.by,
  recipientId: '',
  plaintext: i.text,
  content: i.attachment ?? { type: 'text', text: i.text },
  messageType: 'message',
  createdAt: new Date(i.at).toISOString(),
  readAt: null,
  status: i.pending ? 'sending' : 'sent',
})

type BubbleLongPress = (key: string, x: number, y: number, rect?: DOMRect, cloneHtml?: string) => void

/** Comment thread drawn with the chat conversation's MessageBubble, date pill
 *  when the day changes. Without onLongPress it is read-only. */
function CommentThread({ items, onLongPress, editingKey, editText, onEditTextChange, onSaveEdit, onCancelEdit }: {
  items: ThreadItem[]
  onLongPress?: BubbleLongPress
  editingKey?: string | null
  editText?: string
  onEditTextChange?: (t: string) => void
  onSaveEdit?: () => void
  onCancelEdit?: () => void
}) {
  const me = useOwnStamp()
  let prevDay = ''
  return (
    <div className="pt-1">
      {items.map(i => {
        const day = new Date(i.at).toDateString()
        const showDay = day !== prevDay
        prevDay = day
        const own = !i.history && !!me && i.by === me
        const editing = editingKey === i.key
        return (
          <div key={i.key}>
            {showDay && (
              <div className="flex justify-center my-2">
                <span className="text-[9pt] font-medium text-tertiary px-2.5 py-0.5 rounded-full bg-themewhite2">
                  {formatDtg(new Date(i.at).toISOString())}
                </span>
              </div>
            )}
            <MessageBubble
              message={itemMessage(i)}
              isOwn={own}
              senderName={own ? undefined : i.editedBy && i.editedBy !== i.by ? `${i.by} · edited by ${i.editedBy}` : i.by}
              onLongPress={onLongPress && !i.history ? (m, x, y, rect, html) => onLongPress(m.id, x, y, rect, html) : undefined}
              isEditing={editing}
              editText={editing ? editText : undefined}
              onEditTextChange={onEditTextChange}
              onSaveEdit={onSaveEdit}
              onCancelEdit={onCancelEdit}
            />
          </div>
        )
      })}
    </div>
  )
}

// ── Form (check-in create + ellipsis Edit; Calendar EventForm idiom) ──

export const emptyDraft = (): TrackingEditDraft => ({ brn: '', comments: [], newComment: '' })

/** Must fit a pasted encrypted note token (enc:… runs well past 500); a silent
 *  maxLength truncation cuts the GCM tag and the note can never decrypt. */
const COMMENT_MAX_CHARS = 4000

export const draftFromEntry = (e: TrackingEntry): TrackingEditDraft => ({
  brn: e.brn,
  comments: e.comments.map(c => ({ id: c.id, text: c.text })),
  newComment: '',
})

export const draftIsValid = (d: TrackingEditDraft) => BRN_PATTERN.test(d.brn)

export const draftIsDirty = (d: TrackingEditDraft, e: TrackingEntry) =>
  d.brn !== e.brn || (d.added?.length ?? 0) > 0 || !!d.staged || !!d.newComment.trim()
  || d.comments.some(c => c.removed || c.text !== e.comments.find(x => x.id === c.id)?.text)

/** A check-in draft worth keeping: a BRN started, or a note typed / sent / staged. */
export const draftHasContent = (d: TrackingEditDraft) =>
  !!d.brn || !!d.newComment.trim() || !!d.staged || (d.added?.length ?? 0) > 0

const draftNoteCount = (d: TrackingEditDraft) =>
  (d.added?.length ?? 0) + (d.staged ? 1 : 0) + (d.newComment.trim() ? 1 : 0)

/** Drop a draft that never became an entry: its uploads are referenced by
 *  nothing, so the objects go now rather than waiting on a lifecycle reap. */
export function discardDraftAttachments(d: TrackingEditDraft) {
  const paths = [...(d.added ?? []).map(a => a.attachment?.path), d.staged?.path].filter((x): x is string => !!x)
  if (paths.length > 0) void deleteAttachments(paths)
}

/** Batch check-in: every draft already filled in sits collapsed above the live
 *  BRN fields. Tap one to pull it back into the fields (the live draft takes its
 *  slot); X drops it. */
export function TrackingCheckInQueue({ drafts, onEdit, onRemove }: {
  drafts: TrackingEditDraft[]
  onEdit: (index: number) => void
  onRemove: (index: number) => void
}) {
  const row = useRowDensity()
  if (drafts.length === 0) return null
  return (
    <div className="-mx-4 mb-3 divide-y divide-primary/6">
      {drafts.map((d, i) => {
        const notes = draftNoteCount(d)
        return (
          <ListItemRow
            key={i}
            as="div"
            onClick={() => onEdit(i)}
            className={`${row.pad} ${row.press} cursor-pointer transition-all`}
            center={
              <>
                <p className={`${row.label} font-mono font-medium text-primary truncate`}>{d.brn}</p>
                <p className={`${ROW_META} truncate`}>{notes > 0 ? `${notes} note${notes > 1 ? 's' : ''}` : 'No notes'}</p>
              </>
            }
            right={
              <PillButton
                icon={X}
                iconSize={18}
                onClick={e => { e.stopPropagation(); onRemove(i) }}
                label={`Remove ${d.brn}`}
              />
            }
          />
        )
      })}
    </div>
  )
}

export function TrackingCheckInFields({ draft, onChange }: {
  draft: TrackingEditDraft
  onChange: (d: TrackingEditDraft) => void
}) {
  return (
    <>
      <BrnPinInput value={draft.brn} onChange={brn => onChange({ ...draft, brn })} spread autoFocus />
      <div className="mt-3">
        <DraftConversation draft={draft} onChange={onChange} />
      </div>
    </>
  )
}

type StagedAttachment = NonNullable<TrackingComment['attachment']>

/** Chat composer (ChatDetailView idiom): + | input | send. No voice. Send
 *  appends to draft.added; unsent text and a finished upload (newComment /
 *  staged) still go with the header Save. */
export function CommentComposer({ draft, onChange }: {
  draft: TrackingEditDraft
  onChange: (d: TrackingEditDraft) => void
}) {
  const userId = useAuthStore(s => s.user?.id) ?? ''
  const [attachOpen, setAttachOpen] = useState(false)
  const [stagedSource, setStagedSource] = useState<MediaSource | null>(null)
  const staged = draft.staged ?? null
  // Upload completion lands after awaits; write through the latest draft.
  const draftRef = useRef(draft)
  draftRef.current = draft
  const setStaged = (a: StagedAttachment | null) => {
    const { staged: _, ...rest } = draftRef.current
    const next = a ? { ...rest, staged: a } : rest
    draftRef.current = next
    onChange(next)
  }
  const upload = useUploadTask<StagedAttachment>()
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const attachBtnRef = useRef<HTMLButtonElement>(null)

  // Auto-grow to 120px, same as the chat input.
  useLayoutEffect(() => {
    const el = inputRef.current
    if (!el) return
    // Empty: rows=1, so a wrapped placeholder can't grow it.
    if (!draft.newComment) { el.style.height = ''; return }
    // The auto collapse clamps the scroller; restore it so paste doesn't jump.
    let scroller: HTMLElement | null = el.parentElement
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement
    const top = scroller?.scrollTop ?? 0
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`
    if (scroller) scroller.scrollTop = top
  }, [draft.newComment])

  // A staged object the user dismisses goes now rather than at the m/ lifecycle.
  const releaseStaged = (deleteObject: boolean) => {
    upload.clear()
    const content = draftRef.current.staged
    if (deleteObject && content) void deleteAttachments([content.path])
    if (stagedSource?.kind === 'image') URL.revokeObjectURL(stagedSource.preview)
    setStagedSource(null)
    if (content) setStaged(null)
  }

  const runUpload = async (source: MediaSource) => {
    if (draftRef.current.staged) setStaged(null)
    const meta = source.kind === 'image'
      ? { name: 'Photo', size: source.file.size, preview: source.preview }
      : { name: source.file.name, size: source.file.size }
    const content = await upload.start(meta, ({ onProgress, signal }) => uploadMedia(userId, source, { onProgress, signal }))
    if (content) setStaged(content)
  }
  const stage = (source: MediaSource) => {
    releaseStaged(true)
    setStagedSource(source)
    void runUpload(source)
    inputRef.current?.focus()
  }
  const media = useMediaPickers({
    enabled: true,
    onImage: (file, original) => stage({ kind: 'image', file, original, preview: URL.createObjectURL(file) }),
    onFile: file => stage({ kind: 'file', file }),
  })

  // Chat rule: a finished upload sends; text alone only with no upload in the chip.
  const canSend = !!staged || (!!draft.newComment.trim() && !upload.task)
  const send = () => {
    if (!canSend) return
    // Chat send order: the attachment is its own bubble, then the text.
    const text = draft.newComment.trim()
    const next = [...(draft.added ?? []), ...(staged ? [{ text: '', attachment: staged }] : []), ...(text ? [{ text }] : [])]
    const { staged: _, ...rest } = draft
    draftRef.current = { ...rest, added: next, newComment: '' }
    // Ownership passes to the comment; release without deleting the object.
    upload.clear()
    if (stagedSource?.kind === 'image') URL.revokeObjectURL(stagedSource.preview)
    setStagedSource(null)
    onChange(draftRef.current)
  }

  return (
    <>
      {media.inputs}
      <UploadChip
        task={upload.task}
        onDismiss={() => releaseStaged(true)}
        onRetry={stagedSource ? () => void runUpload(stagedSource) : undefined}
      />
      <div className="flex items-end gap-2">
        <button
          ref={attachBtnRef}
          onClick={() => setAttachOpen(true)}
          aria-label="Attach"
          className={`w-10 h-10 rounded-full bg-themewhite2/90 dark:bg-themewhite3/90 flex items-center justify-center active:scale-95 transition-all shrink-0
                      ${attachOpen ? 'rotate-45' : ''}`}
        >
          <Plus size={18} className="text-tertiary" />
        </button>
        <div className="chat-input-bar relative flex flex-1 items-center rounded-[22px] border border-themeblue3/20 shadow-xs bg-themewhite
            focus-within:border-themeblue1/40 focus-within:bg-themewhite2 transition-all duration-300">
          <textarea
            ref={inputRef}
            rows={1}
            value={draft.newComment}
            maxLength={COMMENT_MAX_CHARS}
            onChange={e => onChange({ ...draft, newComment: e.target.value })}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }}
            onPaste={media.onPaste}
            placeholder={upload.task ? 'Add a comment...' : 'Type a comment...'}
            aria-label="Comment"
            className="w-full bg-transparent outline-none text-[12pt] text-tertiary px-3.5 py-2.5
                rounded-[22px] min-w-0 placeholder:text-tertiary resize-none leading-snug"
          />
        </div>
        {canSend && (
          <button
            onClick={send}
            aria-label="Send"
            className="animate-spring-in w-10 h-10 rounded-full bg-themeblue3 flex items-center justify-center active:scale-95 transition-all shrink-0"
          >
            <ArrowUp size={18} className="text-white" />
          </button>
        )}
      </div>
      <SharedObjectPicker
        isOpen={attachOpen}
        anchorRef={attachBtnRef}
        clinicId={null}
        onClose={() => setAttachOpen(false)}
        onPickPhoto={media.pickPhoto}
        onPickFile={media.pickFile}
      />
      {media.editor}
    </>
  )
}

/** BRN + comments — the open BRN's ellipsis Edit form. Comments read as the
 *  chat conversation: bubbles (long-press / hover ellipsis -> the chat's lifted
 *  menu: Copy, Edit, Delete) over the chat input bar with its + (Photo / File).
 *  Nothing writes until the header Save; "sent" comments show the sending clock
 *  until then, and a removed comment drops out of the thread (soft-deleted on
 *  save). Save also keeps unsent input: typed text and a finished upload
 *  (draft.staged). Uploads run on pick (chat staging idiom) to R2 m/, so backing
 *  out of the Edit orphans objects the m/ lifecycle reaps; only an explicit
 *  dismiss / Delete of a never-saved attachment deletes now. */
export function TrackingEditForm({ entry, draft, onChange }: {
  entry?: TrackingEntry
  draft: TrackingEditDraft
  onChange: (d: TrackingEditDraft) => void
}) {
  return (
    <div className="space-y-4">
      <SectionCard>
        <BrnPinInput
          value={draft.brn}
          base={entry?.brn}
          onChange={brn => onChange({ ...draft, brn })}
          spread
          autoFocus={!entry}
        />
      </SectionCard>

      <section>
        <PageSectionHeader>Activity</PageSectionHeader>
        <DraftConversation entry={entry} draft={draft} onChange={onChange} />
      </section>
    </div>
  )
}

export function TrackingSheetForm({ entry, draft, onChange }: {
  entry: TrackingEntry
  draft: TrackingEditDraft
  onChange: (d: TrackingEditDraft) => void
}) {
  const endRef = useRef<HTMLDivElement>(null)
  const sent = draft.added?.length ?? 0
  const sentRef = useRef(sent)
  useEffect(() => {
    if (sent > sentRef.current) endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
    sentRef.current = sent
  }, [sent])
  return (
    <div className="space-y-4">
      <SectionCard>
        <BrnPinInput value={draft.brn} base={entry.brn} onChange={brn => onChange({ ...draft, brn })} spread />
      </SectionCard>
      <section>
        <PageSectionHeader>Activity</PageSectionHeader>
        <DraftConversation entry={entry} draft={draft} onChange={onChange} composer={false} />
      </section>
      <div ref={endRef} />
    </div>
  )
}

/** Thread (history + comments + sent-but-unsaved) over the composer, with the
 *  chat's bubble menu. Shared by Edit and check-in. */
function DraftConversation({ entry, draft, onChange, composer = true }: {
  entry?: TrackingEntry
  draft: TrackingEditDraft
  onChange: (d: TrackingEditDraft) => void
  composer?: boolean
}) {
  const me = useOwnStamp()
  const [menu, setMenu] = useState<{ key: string; x: number; y: number; rect?: DOMRect; cloneHtml?: string } | null>(null)
  const [editing, setEditing] = useState<{ key: string; text: string } | null>(null)
  const added = draft.added ?? []
  const addedKey = (i: number) => `added-${i}`
  const addedIndex = (key: string) => key.startsWith('added-') ? Number(key.slice(6)) : -1

  const { net } = useBoardScope()
  const now = Date.now()
  const items: ThreadItem[] = byTime([
    ...(entry ? historyItems(net, entry) : []),
    ...draft.comments.flatMap(dc => {
      const c = entry?.comments.find(x => x.id === dc.id)
      return c && !dc.removed && (dc.text.trim() || c.attachment) ? [commentItem(c, dc.text)] : []
    }),
    ...added.map((a, i) => ({ key: addedKey(i), text: a.text, attachment: a.attachment, by: me || 'Member', at: now, pending: true })),
  ])

  const setText = (key: string, text: string) => {
    const ai = addedIndex(key)
    if (ai >= 0) onChange({ ...draft, added: added.map((a, i) => i === ai ? { ...a, text } : a) })
    else onChange({ ...draft, comments: draft.comments.map(c => c.id === key ? { ...c, text } : c) })
  }
  const remove = (key: string) => {
    const ai = addedIndex(key)
    if (ai >= 0) {
      // Never saved — nothing references the object, so it goes now.
      const att = added[ai]?.attachment
      if (att) void deleteAttachments([att.path])
      onChange({ ...draft, added: added.filter((_, i) => i !== ai) })
    } else {
      onChange({ ...draft, comments: draft.comments.map(c => c.id === key ? { ...c, removed: true } : c) })
    }
  }
  const saveEdit = () => {
    if (editing) {
      const item = items.find(i => i.key === editing.key)
      // A text-only comment cleared to nothing is a delete.
      if (!editing.text.trim() && !item?.attachment) remove(editing.key)
      else setText(editing.key, editing.text)
    }
    setEditing(null)
  }

  const menuItem = menu ? items.find(i => i.key === menu.key) : undefined
  const menuItems: ContextMenuItem[] = menu && menuItem ? [
    ...(menuItem.text ? [{ key: 'copy', label: 'Copy', icon: Copy, onAction: () => { void navigator.clipboard?.writeText(menuItem.text) } }] : []),
    ...(!menuItem.attachment ? [{ key: 'edit', label: 'Edit', icon: Pencil, onAction: () => setEditing({ key: menu.key, text: menuItem.text }) }] : []),
    { key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onAction: () => remove(menu.key) },
  ] : []
  const menuOwn = !!menuItem && !!me && menuItem.by === me

  return (
    <>
        {/* History rides the thread (no menu on those bubbles). */}
        <CommentThread
          items={items}
          onLongPress={(key, x, y, rect, cloneHtml) => setMenu({ key, x, y, rect, cloneHtml })}
          editingKey={editing?.key}
          editText={editing?.text}
          onEditTextChange={text => setEditing(e => e && { ...e, text })}
          onSaveEdit={saveEdit}
          onCancelEdit={() => setEditing(null)}
        />
        {composer && (
          <div className="mt-2">
            <CommentComposer draft={draft} onChange={onChange} />
          </div>
        )}
        {menu && (
          <AnchoredMenu
            isOpen
            anchorRect={menu.rect ?? new DOMRect(menu.x, menu.y, 0, 0)}
            row={menu.rect && menu.cloneHtml ? <div dangerouslySetInnerHTML={{ __html: menu.cloneHtml }} /> : undefined}
            items={menuItems}
            onClose={() => setMenu(null)}
            bare={!!(menu.rect && menu.cloneHtml)}
            align={menuOwn ? 'right' : 'left'}
            layout="list"
          />
        )}
    </>
  )
}

export interface TrackingSettingsHandlers {
  /** Hierarchy neighbours with both sides' link flags. null = hidden (not a
   *  supervisor, or not loaded). */
  links?: TrackingLink[] | null
  onSetLink?: (clinicId: string, next: { send?: boolean; receive?: boolean }) => void
}

/** Link row sub-line — what the other side has done. */
const sendSub = (l: TrackingLink) => (l.iSend ? (l.theyReceive ? 'Receiving your stations' : 'Waiting for them to receive') : undefined)

export function TrackingBoardSettings(h: TrackingSettingsHandlers) {
  const { net } = useBoardScope()
  const swipe = useTrackingSwipeActions()
  const isTouch = useIsTouch()
  // Receive rows only for clusters sending to us (or still on) — nothing to accept otherwise.
  const receivable = (h.links ?? []).filter(l => l.theySend || l.iReceive)

  const linkRow = (l: TrackingLink, key: 'send' | 'receive', on: boolean, sub?: string) => (
    <ListItemRow
      key={`${key}:${l.clinicId}`}
      onClick={() => h.onSetLink!(l.clinicId, { [key]: !on })}
      className="px-4 py-2.5 border-b border-primary/5 last:border-b-0"
      left={
        <span className="w-9 h-9 rounded-full bg-themewhite2 flex items-center justify-center text-themeblue3 shrink-0">
          {key === 'send' ? <Navigation size={15} /> : <MapPin size={15} />}
        </span>
      }
      center={
        <div className="min-w-0">
          <p className="text-[10pt] text-primary truncate">{l.label}</p>
          {sub && <p className="text-[9pt] text-tertiary truncate">{sub}</p>}
        </div>
      }
      right={<ToggleSwitch checked={on} />}
    />
  )

  return (
    <div className="px-5 py-4 space-y-6">
      {/* Card swipe bindings — Messaging's swipe picker, tracking actions. */}
      {isTouch && (
        <SwipeBindingPicker
          value={swipe}
          pool={TRACKING_SWIPE_POOL}
          display={TRACKING_SWIPE_DISPLAY}
          off="off"
          onChange={setTrackingSwipeActions}
        />
      )}

      {/* Sharing — per cluster. A link runs only when this cluster sends AND the
          other receives: the receiver gets these stations on its board and a
          view-only copy of them on its map. A live link to the parent also
          carries patients up. */}
      {h.links && h.onSetLink && h.links.length > 0 && (
        <>
          <section>
            <PageSectionHeader>Send stations to</PageSectionHeader>
            <SectionCard>
              {h.links.map(l => linkRow(l, 'send', l.iSend, sendSub(l)))}
            </SectionCard>
          </section>
          {receivable.length > 0 && (
            <section>
              <PageSectionHeader>Receive stations from</PageSectionHeader>
              <SectionCard>
                {receivable.map(l => linkRow(l, 'receive', l.iReceive, l.theySend ? undefined : 'No longer sending'))}
              </SectionCard>
            </section>
          )}
        </>
      )}

      {net.places.length === 0 && (
        <p className="text-[9pt] text-tertiary px-1">No stations yet — on the map, open a feature and turn on “Add to tracking board”.</p>
      )}

    </div>
  )
}
