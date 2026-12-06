import { useEffect, useState, useRef } from 'react'
import { Route, FileText, Paperclip, History, CalendarClock, Check } from 'lucide-react'
import type { AuditEvent } from '../../lib/auditTypes'
import { usePropertyStore } from '../../stores/usePropertyStore'
import { useAuthStore } from '../../stores/useAuthStore'
import { useSubjectAudit } from '../../Hooks/useSubjectAudit'
import { useRosterParties } from '../../Hooks/useRosterParties'
import { TextInput, DatePickerInput } from '@/Components/primitives/FormInputs'
import { FooterPill } from '@/Components/primitives/FooterPill'
import { PartyPicker, partyLabel, type Party } from './PartyPicker'
import { OverlayStack, type CardMorphHost } from '@/Components/primitives/OverlayStack'
import type { StackNav } from '@/Components/stackNav'
import { useRecordPreview, recordScreen } from './RecordPreview'
import { AuditHistoryList } from '../Timeline/AuditHistoryList'
import { auditRow } from '../Timeline/auditPresent'
import { DocScanner } from './DocScanner'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { AttachedDocRow } from '@/Components/primitives/AttachedDocRow'
import { uploadRecordDoc, DOC_UPLOAD_ERROR } from '../../lib/recordDoc'
import type { PmcsDoc } from '../../lib/propertyService'
import { DISPATCH_EVENT_TYPES, foldOpenDispatches, type DispatchStatus } from '../../lib/dispatchFold'
import { createLogger } from '../../Utilities/Logger'
import { getErrorMessage } from '../../Utilities/errorUtils'
import { toDateKey, formatShortDate } from '../../Utilities/dates'

const logger = createLogger('DispatchSheet')

/**
 * DispatchSheet — the vehicle-dispatch surface (DA 5982/5987 motor-equipment
 * dispatch), the ops twin of PmcsSheet. Launched from the vehicle's header
 * ellipsis (NOT inline). A dispatch is append-only audit_log on the vehicle
 * location (dispatch.opened / dispatch.closed); the CURRENT dispatch is the open
 * dispatch.opened with no close, folded client-side (see lib/dispatchFold). No
 * PHI — exp date / odometer / dispatch form ride in the encrypted payload.
 *
 * An OverlayStack (the drill-down/morph primitive) — one card whose body morphs
 * across three screens instead of toggling a `view` flag + z-stacking a nested
 * RecordPreview. The same shape as PmcsSheet, scoped to the property drawer:
 *  - CURRENT (root): if on dispatch, the active card (exp date + status +
 *    odometer-out + dispatch doc) and a Return form (return date, odometer-in,
 *    optional return doc); the header verb returns the vehicle. If NOT on
 *    dispatch, the open intake (exp date, odometer-out, operator, TC, attach
 *    dispatch doc), whose Dispatch verb appears once an exp date is set. The Scan
 *    action opens DocScanner as a nested overlay on top.
 *  - HISTORY: every dispatch event as a row — tap one to drill into…
 *  - RECORD: the tapped event's detail (view dispatch form / delete), shared with
 *    the timeline via the headless useRecordPreview hook; its delete confirm is a
 *    z-stacked interrupt. Back pops history → current.
 *
 * Deleting the open dispatch.opened event removes the vehicle from the open-dispatch
 * fold, so its derived (render-only) calendar exp-date entry disappears too — the
 * store delete bumps the `properties` generation that useVehicleDispatches /
 * useDispatchCalendarEvents fold off (no real calendar row exists to delete).
 */

interface DispatchSheetProps {
  isOpen: boolean
  onClose: () => void
  /** The vehicle location this dispatch is on. */
  subjectId: string
  clinicId: string
  /** Morph into the host's detail card (desktop) or bottom sheet (mobile) instead of opening an overlay. */
  cardHost?: CardMorphHost
}

export function DispatchSheet({ isOpen, onClose, subjectId, clinicId, cardHost }: DispatchSheetProps) {
  const [busy, setBusy] = useState(false)
  const [previewEvent, setPreviewEvent] = useState<AuditEvent | null>(null)
  // Live stack nav (history → record drill-down is async from row taps).
  const navRef = useRef<StackNav | null>(null)

  // Open-intake form state.
  const [expDate, setExpDate] = useState('')
  const [odoOut, setOdoOut] = useState('')
  // Operator (driver) + TC (track commander) — each a cluster member or an off-roster
  // (other-unit) party; only the display name persists into the dispatch payload.
  const [operator, setOperator] = useState<Party | null>(null)
  const [tc, setTc] = useState<Party | null>(null)
  const [openNote, setOpenNote] = useState('')
  const [openDocFile, setOpenDocFile] = useState<File | null>(null)
  // Return form state.
  const [returnDate, setReturnDate] = useState('')
  const [odoIn, setOdoIn] = useState('')
  const [returnNote, setReturnNote] = useState('')
  const [returnDocFile, setReturnDocFile] = useState<File | null>(null)
  const [docError, setDocError] = useState<string | null>(null)
  const [scannerOpen, setScannerOpen] = useState(false)

  const userId = useAuthStore((s) => s.user?.id)
  const members = useRosterParties()
  const openDispatch = usePropertyStore((s) => s.openDispatch)
  const closeDispatch = usePropertyStore((s) => s.closeDispatch)
  const { events, loading } = useSubjectAudit(subjectId, clinicId, { enabled: isOpen, filter: DISPATCH_EVENT_TYPES })

  // Reset transient UI when the overlay closes.
  useEffect(() => {
    if (!isOpen) {
      setPreviewEvent(null); setDocError(null)
      setExpDate(''); setOdoOut(''); setOperator(null); setTc(null); setOpenNote(''); setOpenDocFile(null)
      setReturnDate(''); setOdoIn(''); setReturnNote(''); setReturnDocFile(null)
      setScannerOpen(false)
    }
  }, [isOpen])

  const current = foldOpenDispatches(events, Date.now()).get(subjectId) ?? null

  const handleOpen = async () => {
    if (!expDate || busy) return
    setBusy(true); setDocError(null)
    try {
      let doc: PmcsDoc | undefined
      if (openDocFile) {
        const uploaded = await uploadRecordDoc(userId, openDocFile)
        if (!uploaded) { setDocError(DOC_UPLOAD_ERROR); return }
        doc = uploaded
      }
      const miles = parseInt(odoOut, 10)
      const id = await openDispatch(subjectId, {
        exp_date: expDate,
        ...(doc ? { doc } : {}),
        ...(openNote.trim() ? { note: openNote.trim() } : {}),
        ...(Number.isFinite(miles) ? { odo_out: miles } : {}),
        ...(partyLabel(operator) ? { operator: partyLabel(operator) } : {}),
        ...(partyLabel(tc) ? { tc: partyLabel(tc) } : {}),
      })
      if (id) onClose()
      else setDocError('Could not save — try again.')
    } catch (e) {
      logger.warn('dispatch open failed:', e)
      setDocError(getErrorMessage(e, 'Could not save — try again.'))
    } finally {
      setBusy(false)
    }
  }

  const handleReturn = async () => {
    if (!current || busy) return
    setBusy(true); setDocError(null)
    try {
      let doc: PmcsDoc | undefined
      if (returnDocFile) {
        const uploaded = await uploadRecordDoc(userId, returnDocFile)
        if (!uploaded) { setDocError(DOC_UPLOAD_ERROR); return }
        doc = uploaded
      }
      const miles = parseInt(odoIn, 10)
      const ok = await closeDispatch(subjectId, {
        dispatches: current.dispatchId,
        returned_at: returnDate || toDateKey(new Date()),
        ...(doc ? { doc } : {}),
        ...(returnNote.trim() ? { note: returnNote.trim() } : {}),
        ...(Number.isFinite(miles) ? { odo_in: miles } : {}),
      })
      if (ok) onClose()
      else setDocError('Could not save — try again.')
    } catch (e) {
      logger.warn('dispatch return failed:', e)
      setDocError(getErrorMessage(e, 'Could not save — try again.'))
    } finally {
      setBusy(false)
    }
  }

  // ── CURRENT view ────────────────────────────────────────────────────────────
  const currentBody = (
    current ? (
    <div className="divide-y divide-tertiary/8">
      {/* Active dispatch — exp date + status. */}
      <div className="flex items-center gap-3 px-4 py-3">
        <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${statusBg(current.status)}`}>
          <CalendarClock size={14} />
        </div>
        <div className="flex-1 min-w-0">
          <p className={`text-sm font-semibold ${statusText(current.status)}`}>{statusLabel(current.status)}</p>
          <p className="text-[9pt] text-tertiary">
            Expires {formatShortDate(current.expDate)}{current.odoOut != null ? ` · out ${current.odoOut.toLocaleString()} mi` : ''}
          </p>
        </div>
      </div>

      {/* Return form — return date defaults today; odometer-in + return doc optional. */}
      <div className="px-4 pt-2.5 pb-1 text-[8.5pt] font-semibold text-tertiary tracking-widest uppercase">
        Return
      </div>
      <DatePickerInput value={returnDate} onChange={setReturnDate} placeholder="Return date (today)" />
      <TextInput value={odoIn} onChange={(v) => setOdoIn(v.replace(/[^\d]/g, ''))} inputMode="numeric" placeholder="Odometer in" />
      {returnDocFile && <AttachedDocRow name={returnDocFile.name} onRemove={() => setReturnDocFile(null)} busy={busy} />}
      {docError && <p className="px-4 pb-2 text-[9pt] font-medium text-themered">{docError}</p>}
    </div>
  ) : (
    // No current dispatch — the open intake.
    <div className="divide-y divide-tertiary/8">
      <DatePickerInput value={expDate} onChange={setExpDate} placeholder="Dispatch expires" minDate={toDateKey(new Date())} />
      <TextInput value={odoOut} onChange={(v) => setOdoOut(v.replace(/[^\d]/g, ''))} inputMode="numeric" placeholder="Odometer out" />
      {/* Who took it out — operator (driver) + TC (track commander), each a cluster
          member OR an off-roster (other-unit) party via the shared PartyPicker. Ride
          in the encrypted payload as a display name only, no PHI. */}
      <PartyPicker
        members={members}
        value={operator}
        onChange={setOperator}
        placeholder="Operator"
        externalPlaceholder="Off-roster operator…"
      />
      <PartyPicker
        members={members}
        value={tc}
        onChange={setTc}
        placeholder="TC"
        externalPlaceholder="Off-roster TC…"
      />
      {openDocFile && <AttachedDocRow name={openDocFile.name} onRemove={() => setOpenDocFile(null)} busy={busy} />}
      {docError && <p className="px-4 pb-2 text-[9pt] font-medium text-themered">{docError}</p>}
    </div>
    )
  )

  // The footer Scan action opens the DocScanner; its finished PDF routes to the
  // active doc (the return doc when on dispatch, else the open doc).
  const activeDoc = current ? returnDocFile : openDocFile

  const previewParts = previewEvent ? auditRow(previewEvent) : null

  // The history → record drill-down screen, shared with the timeline via the
  // headless hook. Closing (back, or after edit/delete) pops to history.
  const recordView = useRecordPreview({
    event: previewEvent,
    onClose: () => { navRef.current?.pop(); setPreviewEvent(null) },
    label: previewParts?.label ?? '',
    detail: previewParts?.detail,
    Icon: previewParts?.Icon ?? Route,
    tint: previewParts?.tint ?? 'bg-themeblue3/10 text-themeblue2',
    attachInBody: true,
  })

  // Three morph screens (current ⇄ history → record) — one card whose body morphs
  // instead of toggling a `view` flag + z-stacking a nested RecordPreview. The
  // stack owns the back chevron; DocScanner stays a nested overlay launched on top
  // (its own self-contained capture flow), and the delete ConfirmDialog stays a
  // z-stacked INTERRUPT inside the record screen.
  const screens = {
    current: {
      title: 'Dispatch',
      headerActions: busy ? undefined : current ? (
        <PillButton icon={Check} iconSize={18} accent="success" onClick={handleReturn} label="Return" />
      ) : expDate ? (
        <PillButton icon={Check} iconSize={18} accent="success" onClick={handleOpen} label="Dispatch" />
      ) : undefined,
      footer: (_: unknown, nav: StackNav) => (
        <FooterPill>
          <ActionButton
            icon={activeDoc ? FileText : Paperclip}
            label={activeDoc ? 'Replace form' : (current ? 'Scan return form' : 'Scan dispatch form')}
            variant="default"
            onClick={() => setScannerOpen(true)}
          />
          <ActionButton
            icon={History}
            label={events.length > 0 ? `History · ${events.length}` : 'History'}
            variant="default"
            onClick={() => nav.push('history')}
          />
        </FooterPill>
      ),
      render: () => (
        <>
          {currentBody}
          {/* Nested capture overlay — auto-stacks above this card via context. */}
          <DocScanner
            isOpen={scannerOpen}
            onClose={() => setScannerOpen(false)}
            onComplete={(f) => { if (current) setReturnDocFile(f); else setOpenDocFile(f); setDocError(null) }}
            formLabel={current ? 'return form' : 'dispatch form'}
          />
        </>
      ),
    },
    history: {
      title: 'Dispatch history',
      render: (_: unknown, nav: StackNav) => (
        <AuditHistoryList
          events={events}
          loading={loading}
          emptyText="No dispatch history yet"
          onPick={(e) => { setPreviewEvent(e); nav.push('record') }}
        />
      ),
    },
    record: recordScreen(recordView, {
      fallbackTitle: previewParts?.label ?? '',
      onClosed: () => setPreviewEvent(null),
    }),
  }

  return (
    <OverlayStack
      isOpen={isOpen}
      onClose={onClose}
      navRef={navRef}
      cardHost={cardHost}
      initial={{ key: 'current' }}
      screens={screens}
      maxWidth={360}
      previewMaxHeight="90dvh"
      loading={loading || busy || recordView.saving}
    />
  )
}

function statusLabel(s: DispatchStatus): string {
  return s === 'expired' ? 'Dispatch expired' : s === 'expiring' ? 'Dispatch expiring' : 'On dispatch'
}
function statusText(s: DispatchStatus): string {
  return s === 'active' ? 'text-themegreen' : 'text-themered'
}
function statusBg(s: DispatchStatus): string {
  return s === 'active' ? 'bg-themegreen/10 text-themegreen' : 'bg-themered/10 text-themered'
}
