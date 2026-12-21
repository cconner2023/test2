import { useEffect, useMemo, useRef, useState } from 'react'
import { MoreHorizontal } from 'lucide-react'
import { WidgetIconButton } from './WidgetIconButton'
import { useTrackingBoardData } from '../../Hooks/useTrackingBoardData'
import { useTrackingWrite } from '../../Hooks/useTrackingWrite'
import { useNavigationStore } from '../../stores/useNavigationStore'
import { useAuthStore } from '../../stores/useAuthStore'
import { useCalendarStore } from '../../stores/useCalendarStore'
import {
  boardEntries, sinceAt, isComplete, moveData, movePush, transitData, acuityData, placeLabel, destinationLabel,
  tintFor, buildTrackingMenuItems,
  type TrackingEntry,
} from '../TrackingBoard/trackingModel'
import { AcuityBadge, buildAcuityReactions } from '../TrackingBoard/acuity'
import { menuPressHandlers, type MenuPressState } from '../Calendar/menuPress'
import { toDateKey } from '../../Utilities/dates'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { EmptyState } from '@/Components/primitives/EmptyState'
import { SkeletonRows } from '@/Components/primitives/Skeleton'

const ROW_LIMIT = 5
const DAY_WATCH_MS = 60_000

const CLONE_W = 240
const CLONE_H = 52

function cloneAnchor(r: DOMRect): DOMRect {
  const left = Math.max(12, Math.min(r.left + r.width / 2 - CLONE_W / 2, window.innerWidth - CLONE_W - 12))
  const top = Math.max(12, Math.min(r.top, window.innerHeight - CLONE_H - 80))
  return { x: left, y: top, left, top, width: CLONE_W, height: CLONE_H, right: left + CLONE_W, bottom: top + CLONE_H, toJSON() {} } as DOMRect
}

function stamp(at: number, todayStart: number): string {
  const d = new Date(at)
  return at >= todayStart
    ? d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })
    : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export function TrackingWidget() {
  const setShowTrackingBoardDrawer = useNavigationStore(s => s.setShowTrackingBoardDrawer)
  const openTrackingEntry = useNavigationStore(s => s.openTrackingEntry)
  const open = () => setShowTrackingBoardDrawer(true)
  const { viewerId, originFilter, net, events } = useTrackingBoardData(true)
  const calendarHydrated = useCalendarStore(s => s.hydrated)
  const { updateEntry, deleteEntry } = useTrackingWrite()
  const ownRank = useAuthStore(s => s.profile?.rank) ?? ''
  const ownLast = useAuthStore(s => s.profile?.lastName) ?? ''
  const me = [ownRank, ownLast].filter(Boolean).join(' ') || 'Member'
  const pressRef = useRef<MenuPressState | null>(null)
  const [menu, setMenu] = useState<{ entry: TrackingEntry; rect: DOMRect } | null>(null)
  const [ellipsisMenu, setEllipsisMenu] = useState<{ entry: TrackingEntry; rect: DOMRect } | null>(null)
  const [pendingDelete, setPendingDelete] = useState<TrackingEntry | null>(null)
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    let dayKey = toDateKey(new Date())
    const watch = setInterval(() => {
      const nextKey = toDateKey(new Date())
      if (nextKey === dayKey) return
      dayKey = nextKey
      setNow(Date.now())
    }, DAY_WATCH_MS)
    return () => clearInterval(watch)
  }, [])

  const todayStart = useMemo(() => new Date(now).setHours(0, 0, 0, 0), [now])
  const rows = useMemo(() =>
    boardEntries(events, net, viewerId, now, originFilter)
      .filter(e => !isComplete(e) || sinceAt(e) >= todayStart)
      .sort((a, b) => sinceAt(b) - sinceAt(a)),
  [events, net, viewerId, originFilter, now, todayStart])

  const total = rows.length
  const shown = rows.slice(0, ROW_LIMIT)
  const extra = total - shown.length

  const menuItems = (e: TrackingEntry) => buildTrackingMenuItems(e, {
    onEdit: x => openTrackingEntry(x.id),
    onMove: (x, to) => { void updateEntry(x.id, d => moveData(d, to, Date.now()), movePush(x, to)) },
    onTransit: (x, to) => { void updateEntry(x.id, d => transitData(d, to, me, Date.now()), to ? 'transit' : undefined) },
    onDelete: setPendingDelete,
    net,
    viewerId,
  })

  const reactions = (e: TrackingEntry) =>
    buildAcuityReactions(e, (x, a) => { void updateEntry(x.id, d => acuityData(d, a, me, Date.now())) })

  if (total === 0) {
    if (!calendarHydrated) return <SkeletonRows count={2} variant="text" />
    return <EmptyState title="No current items" bordered={false} />
  }

  return (
    <div>
      <div className="divide-y divide-themeblue3/8">
        {shown.map(e => (
          <div key={e.id} className="flex items-center">
            <button
              type="button"
              {...menuPressHandlers(rect => setMenu({ entry: e, rect: cloneAnchor(rect) }), pressRef, { onTap: () => openTrackingEntry(e.id) })}
              className="flex-1 min-w-0 flex items-center gap-3 px-3 py-2.5 text-left text-[10pt] text-primary active:bg-themeblue2/5"
            >
              <span className="truncate">{e.transit ? '→ ' : ''}{e.brnLabel}</span>
              <AcuityBadge acuity={e.acuity} complete={isComplete(e)} />
              <span className="truncate">{e.transit ? destinationLabel(net, e.transit.to) : placeLabel(net, e)}</span>
              <span className="shrink-0 tabular-nums">{stamp(sinceAt(e), todayStart)}</span>
            </button>
            <span className="mr-2 shrink-0 inline-flex">
              <WidgetIconButton
                icon={MoreHorizontal}
                onClick={(ev) => setEllipsisMenu({ entry: e, rect: ev.currentTarget.getBoundingClientRect() })}
                label="BRN actions"
              />
            </span>
          </div>
        ))}
      </div>
      {extra > 0 && (
        <button
          type="button"
          onClick={open}
          className="w-full text-[9pt] font-medium text-secondary text-left px-3 py-1.5 border-t border-themeblue3/8 active:text-themeblue1"
        >
          +{extra} more
        </button>
      )}
      <AnchoredMenu
        isOpen={!!menu}
        anchorRect={menu?.rect ?? null}
        row={menu && (
          <div className={`w-full rounded-lg px-2.5 py-2 ${tintFor(menu.entry).shell}`}>
            <p className="text-[10pt] font-mono font-medium text-primary truncate">{menu.entry.brnLabel}</p>
            <p className="text-[9pt] text-secondary truncate">
              {placeLabel(net, menu.entry)}
              {menu.entry.transit && ` → ${destinationLabel(net, menu.entry.transit.to)}`}
            </p>
          </div>
        )}
        items={menu ? menuItems(menu.entry) : []}
        reactions={menu ? reactions(menu.entry) : undefined}
        onClose={() => setMenu(null)}
        layout="list"
      />
      <AnchoredMenu
        isOpen={!!ellipsisMenu}
        anchorRect={ellipsisMenu?.rect ?? null}
        items={ellipsisMenu ? menuItems(ellipsisMenu.entry) : []}
        reactions={ellipsisMenu ? reactions(ellipsisMenu.entry) : undefined}
        onClose={() => setEllipsisMenu(null)}
        align="right"
        layout="list"
      />
      <ConfirmDialog
        visible={!!pendingDelete}
        title={`Remove ${pendingDelete?.brnLabel ?? ''} from the board?`}
        confirmLabel="Delete"
        variant="danger"
        onConfirm={() => { if (pendingDelete) void deleteEntry(pendingDelete.id); setPendingDelete(null) }}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  )
}
