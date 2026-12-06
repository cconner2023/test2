import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Undo2, History, ChevronRight, Pencil } from 'lucide-react'
import { ListItemRow } from '@/Components/primitives/ListItemRow'
import { useRowDensity, ROW_META } from '@/Components/primitives/rowDensity'
import { OverlayStack, type CardMorphHost } from '@/Components/primitives/OverlayStack'
import { PillButton } from '@/Components/primitives/HeaderPill'
import type { StackNav } from '@/Components/stackNav'
import { usePropertyStore } from '../../stores/usePropertyStore'
import { useSubjectAudit } from '../../Hooks/useSubjectAudit'
import type { AuditEvent } from '../../lib/auditTypes'
import { foldOpenFaults } from '../../lib/pmcsFold'
import type { LocalPropertyLocation, HolderInfo } from '../../Types/PropertyTypes'
import { useRecordPreview, recordScreen } from '../Property/RecordPreview'
import { AuditHistoryList } from './AuditHistoryList'
import { auditRow } from './auditPresent'
import { formatShortDate } from '../../Utilities/dates'

export interface ItemTimelineHandle {
  open: () => void
}

interface ItemTimelineProps {
  /** The audit subject this timeline is about — a property item, or a property
   *  location (a kind='vehicle' zone with its own 5988 paper trail). */
  subjectId: string
  /** Subject's clinic — scopes the server read + payload decryption. */
  clinicId: string
  /** For resolving location ids in move events to names. */
  locations: LocalPropertyLocation[]
  /** For resolving holder ids in assign/transfer events to names. */
  holders: Map<string, HolderInfo>
  title?: string
  /** Render nothing when there are no events — so a blank
   *  subject (e.g. a vehicle zone with no 5988 trail yet) reads as "nothing here"
   *  rather than an empty "No history yet" card. */
  hideWhenEmpty?: boolean
  hideRow?: boolean
  /** Browse history by morphing the host's detail card (desktop) / bottom sheet
   *  (mobile) instead of opening a floating overlay. */
  cardHost?: CardMorphHost
  zIndex?: number
}

/** Head events the undo dispatcher can reverse. Custody/turn-in have their own
 *  flows; merge/delete are terminal; an item.edited needs the before/after map. */
function isUndoableHead(e: AuditEvent): boolean {
  switch (e.eventType) {
    case 'item.moved':
    case 'item.assigned':
    case 'item.split':
      return true
    case 'item.edited':
      return !!(e.payload && (e.payload as Record<string, unknown>).changes)
    default:
      return false
  }
}

export const ItemTimeline = forwardRef<ItemTimelineHandle, ItemTimelineProps>(function ItemTimeline(
  { subjectId, clinicId, locations, holders, title = 'History', hideWhenEmpty = false, hideRow = false, cardHost, zIndex },
  ref,
) {
  const row = useRowDensity()
  const [open, setOpen] = useState(false)
  useImperativeHandle(ref, () => ({ open: () => setOpen(true) }), [])
  const [previewEvent, setPreviewEvent] = useState<AuditEvent | null>(null)
  const navRef = useRef<StackNav | null>(null)
  const undoLastEvent = usePropertyStore((s) => s.undoLastEvent)
  const { events, loading } = useSubjectAudit(subjectId, clinicId)

  // The browse surface is scoped to one subject: a re-pointed sheet (mobile swaps
  // the item under a mounted detail) must not keep another item's history open.
  useEffect(() => { setOpen(false); setPreviewEvent(null) }, [subjectId])

  const locName = (id: unknown) =>
    typeof id === 'string' ? (locations.find((l) => l.id === id)?.name ?? 'a location') : 'unassigned'
  const holderName = (id: unknown) =>
    typeof id === 'string' ? (holders.get(id)?.displayName ?? 'someone') : 'no one'

  // Fold open faults (bundled pmcs.clear payloads + any legacy fault events): a row
  // that holds a still-open fault gets the red "unresolved" accent.
  const ctx = {
    locName,
    holderName,
    openFaultIds: new Set(foldOpenFaults(events).map((f) => f.id)),
  }

  const closeRecord = () => { navRef.current?.pop(); setPreviewEvent(null) }
  const previewParts = previewEvent ? auditRow(previewEvent, ctx) : null

  const recordView = useRecordPreview({
    event: previewEvent,
    onClose: closeRecord,
    label: previewParts?.label ?? '',
    detail: previewParts?.detail,
    Icon: previewParts?.Icon ?? Pencil,
    tint: previewParts?.tint ?? 'bg-themeblue3/10 text-themeblue2',
    attachInBody: true,
  })

  if (hideWhenEmpty && events.length === 0) return null

  const latest = events[0] ?? null
  const canUndoRecord = !!previewEvent && previewEvent.id === latest?.id && isUndoableHead(previewEvent)

  return (
    <>
      {!hideRow && (
      <ListItemRow
        as={events.length > 0 ? 'button' : 'div'}
        onClick={events.length > 0 ? () => setOpen(true) : undefined}
        className={`${row.pad} ${events.length > 0 ? `${row.press} hover:bg-secondary/5 transition-colors` : ''}`}
        left={
          <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 bg-themeblue3/10 text-themeblue2">
            <History size={14} />
          </div>
        }
        center={
          <>
            <p className={`${row.label} font-medium text-primary truncate`}>{title}</p>
            <p className={`${ROW_META} truncate`}>
              {loading && events.length === 0
                ? 'Loading…'
                : events.length === 0
                  ? 'No history yet'
                  : `${events.length} ${events.length === 1 ? 'entry' : 'entries'}${latest ? ` · ${formatShortDate(latest.occurredAt)}` : ''}`}
            </p>
          </>
        }
        right={events.length > 0 ? <ChevronRight size={16} className="text-tertiary shrink-0" /> : undefined}
      />
      )}

      <OverlayStack
        isOpen={open}
        onClose={() => { setOpen(false); setPreviewEvent(null) }}
        navRef={navRef}
        cardHost={cardHost}
        zIndex={zIndex}
        maxWidth={360}
        previewMaxHeight="90dvh"
        loading={recordView.saving}
        initial={{ key: 'history' }}
        screens={{
          history: {
            title,
            render: (_: unknown, nav: StackNav) => (
              <AuditHistoryList
                events={events}
                loading={loading}
                onPick={(e) => { setPreviewEvent(e); nav.push('record') }}
                ctx={ctx}
              />
            ),
          },
          record: recordScreen(recordView, {
            fallbackTitle: previewParts?.label ?? '',
            onClosed: () => setPreviewEvent(null),
            extraActions: canUndoRecord ? (
              <PillButton
                icon={Undo2}
                iconSize={18}
                label="Undo"
                onClick={() => { if (previewEvent) void undoLastEvent(subjectId, previewEvent); closeRecord(); setOpen(false) }}
              />
            ) : undefined,
          }),
        }}
      />
    </>
  )
})
