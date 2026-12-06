import { useEffect, useState, useRef } from 'react'
import { Plus, Check, X, History, Paperclip, FileText } from 'lucide-react'
import type { AuditEvent } from '../../lib/auditTypes'
import { PMCS_EVENT_TYPES, foldOpenFaults } from '../../lib/pmcsFold'
import { usePropertyStore } from '../../stores/usePropertyStore'
import { useAuthStore } from '../../stores/useAuthStore'
import { useSubjectAudit } from '../../Hooks/useSubjectAudit'
import { useRosterParties } from '../../Hooks/useRosterParties'
import { TextInput } from '@/Components/primitives/FormInputs'
import { FooterPill } from '@/Components/primitives/FooterPill'
import { PartyPicker, partyLabel, type Party } from './PartyPicker'
import { FuelMeter } from '@/Components/DomainInputs'
import { OverlayStack, type CardMorphHost } from '@/Components/primitives/OverlayStack'
import type { StackNav } from '@/Components/stackNav'
import { useRecordPreview, recordScreen } from './RecordPreview'
import { AuditHistoryList } from '../Timeline/AuditHistoryList'
import { auditRow } from '../Timeline/auditPresent'
import { DocScanner } from './DocScanner'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { AttachedDocRow } from '@/Components/primitives/AttachedDocRow'
import { uploadRecordDoc, DOC_UPLOAD_ERROR } from '../../lib/recordDoc'
import type { PmcsDoc } from '../../lib/propertyService'
import { createLogger } from '../../Utilities/Logger'
import { getErrorMessage } from '../../Utilities/errorUtils'

const logger = createLogger('PmcsSheet')

/**
 * PmcsSheet — the PMCS (preventive-maintenance checks & services) surface for a
 * property subject (a stock item, or a vehicle location with its own 5988). Its
 * ops twin is the DispatchSheet; both are OverlayStacks (the drill-down/morph
 * primitive, NOT a mobile Sheet) scoped to the whole property drawer, launched
 * from the host's ellipsis menu. One card whose body morphs across three screens:
 *
 *  - CHECK (root): the standard PMCS intake — mileage + fuel-level readings
 *    (vehicle subjects only), who did it, the open faults to Correct or leave, an
 *    inline-add to report a new fault, and an optional 5988E attachment. THE WHOLE
 *    CHECK COMMITS AS ONE EVENT: marking a correction or reporting a fault is local
 *    UI state until the header's "Record PMCS" fires — that single pmcs.clear event
 *    carries the readings AND the faults found/corrected (see lib/pmcsFold). One
 *    PMCS = one history row that states its own outcome; faults are NOT separate
 *    fault.opened/fault.corrected rows. The Scan action opens DocScanner nested.
 *  - HISTORY: every PMCS as a row stating its outcome (no new faults / new
 *    fault: X / corrected: Y) + readings — tap one to drill into…
 *  - RECORD: the tapped event's detail (view 5988E / delete), shared with the
 *    timeline via the headless useRecordPreview hook; its delete confirm is a
 *    z-stacked interrupt. Back pops record → history → check.
 *
 * Open faults fold across checks (foldOpenFaults): a fault opened by one PMCS stays
 * OPEN until a later PMCS lists its id in faultsCorrected. Legacy standalone fault
 * events (pre-bundle) still fold for open-state, so an old open fault can be
 * corrected by a new check.
 */

interface PmcsSheetProps {
  isOpen: boolean
  onClose: () => void
  subjectType?: 'item' | 'location'
  subjectId: string
  clinicId: string
  /** Explicit z-tier — needed when this is launched from the shared ItemActionMenu,
   *  which mounts OUTSIDE any sheet (so there's no sheet context to inherit a ceiling
   *  from). Pass a value above the host sheet on mobile; omit when scoped (desktop). */
  zIndex?: number
  /** Morph into the host's detail card (desktop) or bottom sheet (mobile) instead of opening an overlay. */
  cardHost?: CardMorphHost
}

export function PmcsSheet({ isOpen, onClose, subjectType = 'item', subjectId, clinicId, zIndex, cardHost }: PmcsSheetProps) {
  const [desc, setDesc] = useState('')
  const [busy, setBusy] = useState(false)
  const [previewEvent, setPreviewEvent] = useState<AuditEvent | null>(null)
  // Live stack nav (history → record drill-down is async from row taps).
  const navRef = useRef<StackNav | null>(null)
  const [mileage, setMileage] = useState('')
  const [fuelLevel, setFuelLevel] = useState<number | null>(null)
  // Operator + mechanic are each a party (cluster member or off-roster free-text) —
  // only their display name persists into the encrypted PMCS payload.
  const [operator, setOperator] = useState<Party | null>(null)
  const [mechanic, setMechanic] = useState<Party | null>(null)
  const [docFile, setDocFile] = useState<File | null>(null)
  const [docError, setDocError] = useState<string | null>(null)
  const [scannerOpen, setScannerOpen] = useState(false)
  // Faults staged on THIS check — committed into the pmcs.clear event on Record,
  // not emitted live. `newFaults` = faults found now; `markedCorrect` = prior open
  // faults this check is closing (toggleable until Record).
  const [newFaults, setNewFaults] = useState<{ id: string; description: string }[]>([])
  const [markedCorrect, setMarkedCorrect] = useState<Set<string>>(new Set())
  // The open fault awaiting a "mark corrected?" confirm (null = none).
  const [confirmCorrectId, setConfirmCorrectId] = useState<string | null>(null)

  const userId = useAuthStore((s) => s.user?.id)
  const members = useRosterParties()

  // Mileage + fuel are a vehicle's 5988 intake; a stock item's PMCS is just the
  // fault check + a clean-check log.
  const isVehicle = subjectType === 'location'

  const recordPmcs = usePropertyStore((s) => s.recordPmcs)
  const { events, loading } = useSubjectAudit(subjectId, clinicId, { enabled: isOpen, filter: PMCS_EVENT_TYPES })

  // Reset transient UI when the overlay closes.
  useEffect(() => {
    if (!isOpen) {
      setPreviewEvent(null); setDesc('')
      setMileage(''); setFuelLevel(null); setOperator(null); setMechanic(null)
      setDocFile(null); setDocError(null); setScannerOpen(false)
      setNewFaults([]); setMarkedCorrect(new Set()); setConfirmCorrectId(null)
    }
  }, [isOpen])

  // Open faults carried from prior checks (folds both bundled + legacy events).
  const openFaults = foldOpenFaults(events)
  // History list — one row per PMCS (faults are folded INTO these, not separate).
  const pmcsEvents = events.filter((e) => e.eventType === 'pmcs.clear')

  const addFault = () => {
    const text = desc.trim()
    if (!text) return
    setNewFaults((prev) => [...prev, { id: crypto.randomUUID(), description: text }])
    setDesc('')
  }

  const removeNewFault = (id: string) =>
    setNewFaults((prev) => prev.filter((f) => f.id !== id))

  const toggleCorrect = (faultId: string) =>
    setMarkedCorrect((prev) => {
      const next = new Set(prev)
      if (next.has(faultId)) next.delete(faultId)
      else next.add(faultId)
      return next
    })

  // Most recent recorded mileage — shown as the "Current" hint so the inspector
  // updates from the last reading rather than guessing. events are newest-first.
  const lastMileage = (() => {
    for (const e of events) {
      if (e.eventType === 'pmcs.clear' && typeof e.payload?.mileage === 'number') return e.payload.mileage
    }
    return null
  })()

  // A vehicle intake needs both readings; a stock item's PMCS is always submittable
  // (it logs a clean check / the faults found-or-corrected during it).
  const canSubmit = !isVehicle || (mileage.trim() !== '' && fuelLevel != null)

  const handleRecord = async () => {
    if (!canSubmit || busy) return
    setBusy(true)
    setDocError(null)
    try {
      // Encrypt + upload the 5988E first (signal attachment pipeline: random AES key,
      // ciphertext to R2, key rides in the encrypted payload below). Abort the record
      // if the upload fails so nothing logs without it.
      let doc: PmcsDoc | undefined
      if (docFile) {
        const uploaded = await uploadRecordDoc(userId, docFile)
        if (!uploaded) { setDocError(DOC_UPLOAD_ERROR); return }
        doc = uploaded
      }

      const miles = parseInt(mileage, 10)
      // Corrections committed this check — denormalize the description so the history
      // row reads "Corrected: X" without resolving the originating check.
      const correctedList = openFaults
        .filter((f) => markedCorrect.has(f.id))
        .map((f) => ({ id: f.id, description: f.description }))
      const readings = {
        ...(isVehicle ? {
          mileage: Number.isFinite(miles) ? miles : undefined,
          fuelLevel: fuelLevel ?? undefined,
        } : {}),
        ...(partyLabel(operator) ? { operator: partyLabel(operator) } : {}),
        ...(partyLabel(mechanic) ? { mechanic: partyLabel(mechanic) } : {}),
        ...(doc ? { doc } : {}),
        ...(newFaults.length ? { faultsOpened: newFaults } : {}),
        ...(correctedList.length ? { faultsCorrected: correctedList } : {}),
      }
      const ok = await recordPmcs(subjectType, subjectId, Object.keys(readings).length ? readings : undefined)
      if (ok) onClose()
      else setDocError('Could not save — try again.')
    } catch (e) {
      logger.warn('PMCS record failed:', e)
      setDocError(getErrorMessage(e, 'Could not save — try again.'))
    } finally {
      setBusy(false)
    }
  }

  // ── CHECK view body — the standard PMCS intake form ─────────────────────────
  const checkBody = (
    <div className="divide-y divide-tertiary/8">
      {/* Vehicle readings — mileage + fuel level. Hidden for non-vehicle items. */}
      {isVehicle && (
        <TextInput
          value={mileage}
          onChange={(v) => setMileage(v.replace(/[^\d]/g, ''))}
          inputMode="numeric"
          placeholder="Mileage"
          currentValue={lastMileage != null ? `${lastMileage.toLocaleString()} mi` : undefined}
        />
      )}
      {isVehicle && <FuelMeter value={fuelLevel} onChange={setFuelLevel} />}

      {/* Who did it — operator + mechanic each a cluster member OR an off-roster
          (motor-pool / external) party via the shared PartyPicker. Both ride in the
          encrypted payload as a display name only. */}
      <PartyPicker
        members={members}
        value={operator}
        onChange={setOperator}
        placeholder="Operator"
        externalPlaceholder="Off-roster operator…"
      />
      <PartyPicker
        members={members}
        value={mechanic}
        onChange={setMechanic}
        placeholder="Mechanic (optional)"
        title="Mechanic"
        externalPlaceholder="Off-roster mechanic…"
      />

      {/* Inline add — report a new fault (TextInput + circular Plus). */}
      <div className="flex items-center gap-2 px-4 py-3">
        <div className="flex-1 min-w-0">
          <TextInput value={desc} onChange={setDesc} placeholder="Report a fault" />
        </div>
        <button
          type="button"
          onClick={addFault}
          disabled={!desc.trim()}
          className="shrink-0 w-9 h-9 rounded-full bg-themeblue3 text-white flex items-center justify-center disabled:opacity-30 active:scale-95 transition-all"
        >
          <Plus size={18} />
        </button>
      </div>

      {/* New faults found on THIS check (commit on Record; removable until then).
          No icon chip — just the text + a remove X. */}
      {newFaults.map((f) => (
        <div key={f.id} className="flex items-center gap-3 px-4 py-3">
          <p className="flex-1 min-w-0 text-sm font-medium text-themered truncate">{f.description}</p>
          <button
            type="button"
            onClick={() => removeNewFault(f.id)}
            className="shrink-0 w-8 h-8 rounded-full bg-tertiary/8 flex items-center justify-center active:scale-95 transition-all"
            aria-label="Remove fault"
          >
            <X size={14} className="text-tertiary" />
          </button>
        </div>
      ))}

      {/* Current (open) faults from prior checks, listed BELOW the report input. No
          icon chip; the close (X) corrects one — it asks to confirm first, then
          stages it (green + struck). A corrected row's X reverts the staged fix. */}
      {openFaults.map((f) => {
        const marked = markedCorrect.has(f.id)
        return (
          <div key={f.id} className="flex items-center gap-3 px-4 py-3">
            <p className={`flex-1 min-w-0 text-sm font-medium truncate ${marked ? 'text-themegreen line-through' : 'text-themered'}`}>{f.description}</p>
            <button
              type="button"
              onClick={() => (marked ? toggleCorrect(f.id) : setConfirmCorrectId(f.id))}
              className="shrink-0 w-8 h-8 rounded-full bg-tertiary/8 flex items-center justify-center active:scale-95 transition-all"
              aria-label={marked ? 'Undo correction' : 'Correct fault'}
            >
              <X size={14} className={marked ? 'text-themegreen' : 'text-tertiary'} />
            </button>
          </div>
        )
      })}

      {/* Attach a 5988E worksheet — the TRIGGER lives in the footer (Scan is a
          footer action) and opens the DocScanner (capture → crop → enhance →
          multi-page PDF); here we only render the picked-file chip (so it stays
          visible/removable). Encrypted client-side into the attachment bucket on
          submit; the key rides in the encrypted PMCS payload. */}
      {docFile && (
        <AttachedDocRow name={docFile.name} onRemove={() => setDocFile(null)} busy={busy} />
      )}
      {docError && <p className="px-4 pb-2 text-[9pt] font-medium text-themered">{docError}</p>}
    </div>
  )

  const previewParts = previewEvent ? auditRow(previewEvent) : null

  // The history → record drill-down screen, shared with the timeline via the
  // headless hook. Closing (back, or after delete) pops to history.
  const recordView = useRecordPreview({
    event: previewEvent,
    onClose: () => { navRef.current?.pop(); setPreviewEvent(null) },
    label: previewParts?.label ?? '',
    detail: previewParts?.detail,
    Icon: previewParts?.Icon ?? FileText,
    tint: previewParts?.tint ?? 'bg-themeblue3/10 text-themeblue2',
    attachInBody: true,
  })

  // Three morph screens (check ⇄ history → record) — one card whose body morphs
  // instead of toggling a `view` flag + z-stacking a nested RecordPreview. The
  // stack owns the back chevron; DocScanner stays a nested overlay launched on top
  // (its own self-contained capture flow), and the delete ConfirmDialog stays a
  // z-stacked INTERRUPT inside the record screen.
  const screens = {
    check: {
      title: 'PMCS',
      headerActions: !busy && canSubmit ? (
        <PillButton icon={Check} iconSize={18} accent="success" onClick={handleRecord} label="Record PMCS" />
      ) : undefined,
      footer: (_: unknown, nav: StackNav) => (
        <FooterPill>
          <ActionButton
            icon={docFile ? FileText : Paperclip}
            label={docFile ? 'Replace 5988E' : 'Scan 5988E'}
            variant="default"
            onClick={() => setScannerOpen(true)}
          />
          <ActionButton
            icon={History}
            label={pmcsEvents.length > 0 ? `History · ${pmcsEvents.length}` : 'History'}
            variant="default"
            onClick={() => nav.push('history')}
          />
        </FooterPill>
      ),
      render: () => (
        <>
          {checkBody}
          {/* Nested capture overlay — auto-stacks above this card via context. */}
          <DocScanner
            isOpen={scannerOpen}
            onClose={() => setScannerOpen(false)}
            onComplete={(f) => { setDocFile(f); setDocError(null) }}
            formLabel="5988E"
          />
          {/* Correct-a-fault confirm — staged (commits with the check), z-stacked
              INTERRUPT like the record-screen delete. */}
          <ConfirmDialog
            visible={!!confirmCorrectId}
            title="Mark this fault corrected?"
            subtitle={openFaults.find((f) => f.id === confirmCorrectId)?.description}
            confirmLabel="Correct"
            variant="success"
            onConfirm={() => { if (confirmCorrectId) toggleCorrect(confirmCorrectId); setConfirmCorrectId(null) }}
            onCancel={() => setConfirmCorrectId(null)}
          />
        </>
      ),
    },
    history: {
      title: 'PMCS history',
      render: (_: unknown, nav: StackNav) => (
        <AuditHistoryList
          events={pmcsEvents}
          loading={loading}
          emptyText="No PMCS history yet"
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
      zIndex={zIndex}
      navRef={navRef}
      cardHost={cardHost}
      initial={{ key: 'check' }}
      screens={screens}
      maxWidth={360}
      previewMaxHeight="90dvh"
      loading={loading || busy || recordView.saving}
    />
  )
}
