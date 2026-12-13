import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Pencil, Trash2, X, Check, FileText, Paperclip, AlertTriangle, Wrench, type LucideIcon } from 'lucide-react'
import type { AuditEvent } from '../../lib/auditTypes'
import { usePropertyStore } from '../../stores/usePropertyStore'
import { useAuthStore } from '../../stores/useAuthStore'
import { useRosterParties } from '../../Hooks/useRosterParties'
import { downloadDecryptedAttachment } from '../../lib/signal'
import { pmcsOpened, pmcsCorrected } from '../../lib/pmcsFold'
import { docOf } from '../Timeline/auditPresent'
import type { PmcsDoc } from '../../lib/propertyService'
import { createPortal } from 'react-dom'
import { PaneStack } from '@/Components/primitives/PaneStack'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { FooterPill } from '@/Components/primitives/FooterPill'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { ActionRow } from '@/Components/primitives/ActionRow'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { OverlayHeaderMenu } from '@/Components/primitives/OverlayHeaderMenu'
import { TextInput, DatePickerInput } from '@/Components/primitives/FormInputs'
import { PartyPicker, partyLabel, type Party } from './PartyPicker'
import { FuelMeter } from '@/Components/DomainInputs'
import { DocScanner } from './DocScanner'
import { uploadRecordDoc, DOC_UPLOAD_ERROR } from '../../lib/recordDoc'
import { SectionHeader } from '@/Components/primitives/Section'
import { AttachedDocRow } from '@/Components/primitives/AttachedDocRow'
import { formatDtg } from '../../Utilities/propertyDates'
import { createLogger } from '../../Utilities/Logger'

const logger = createLogger('RecordPreview')

interface RecordPreviewCoreProps {
  event: AuditEvent | null
  onClose: () => void
  label: string
  detail?: string
  Icon: LucideIcon
  tint: string
  initialAction?: 'view' | 'edit' | 'delete'
  attachInBody?: boolean
}

interface RecordPreviewProps extends RecordPreviewCoreProps {
  containerRef?: React.RefObject<HTMLElement | null>
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '')

export function useRecordPreview({ event, onClose, label, detail, Icon, tint, initialAction = 'view', attachInBody }: RecordPreviewCoreProps) {
  const [mode, setMode] = useState<'view' | 'edit'>('view')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [editText, setEditText] = useState('')
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [scannerOpen, setScannerOpen] = useState(false)

  const [mileage, setMileage] = useState('')
  const [fuelLevel, setFuelLevel] = useState<number | null>(null)
  const [operator, setOperator] = useState<Party | null>(null)
  const [mechanic, setMechanic] = useState<Party | null>(null)
  const [expDate, setExpDate] = useState('')
  const [odoOut, setOdoOut] = useState('')
  const [tc, setTc] = useState<Party | null>(null)
  const [returnDate, setReturnDate] = useState('')
  const [odoIn, setOdoIn] = useState('')
  const [note, setNote] = useState('')
  const [docRemoved, setDocRemoved] = useState(false)
  const [newDocFile, setNewDocFile] = useState<File | null>(null)
  const [docError, setDocError] = useState<string | null>(null)

  const editPmcsEntry = usePropertyStore((s) => s.editPmcsEntry)
  const deletePmcsEntry = usePropertyStore((s) => s.deletePmcsEntry)
  const userId = useAuthStore((s) => s.user?.id)

  const isOpen = !!event
  const editable = event?.eventType === 'fault.opened' || event?.eventType === 'fault.corrected'
  const doc = docOf(event)

  const formKind: 'pmcs' | 'dispatch-open' | 'dispatch-close' | null =
    event?.eventType === 'pmcs.clear' ? 'pmcs'
      : event?.eventType === 'dispatch.opened' ? 'dispatch-open'
        : event?.eventType === 'dispatch.closed' ? 'dispatch-close'
          : null
  const isVehicle = event?.subjectType === 'location'

  const members = useRosterParties()
  const membersRef = useRef(members)
  membersRef.current = members

  useEffect(() => {
    if (!event) return
    const p = event.payload ?? {}
    const et = event.eventType
    const isForm = et === 'pmcs.clear' || et === 'dispatch.opened' || et === 'dispatch.closed'
    const canEditText = et === 'fault.opened' || et === 'fault.corrected'
    const party = (name: string): Party | null => {
      if (!name) return null
      const m = membersRef.current.find((x) => x.displayName === name)
      return m ? { kind: 'member', id: m.id, displayName: m.displayName } : { kind: 'external', name }
    }
    setMode(initialAction === 'edit' && (isForm || canEditText) ? 'edit' : 'view')
    setConfirmOpen(initialAction === 'delete')
    setBusy(false)
    setEditText(event.eventType === 'fault.opened' ? str(p.description) : str(p.note))
    setMileage(typeof p.mileage === 'number' ? String(p.mileage) : '')
    setFuelLevel(typeof p.fuelLevel === 'number' ? p.fuelLevel : null)
    setOperator(party(str(p.operator)))
    setMechanic(party(str(p.mechanic)))
    setExpDate(str(p.exp_date))
    setOdoOut(typeof p.odo_out === 'number' ? String(p.odo_out) : '')
    setTc(party(str(p.tc)))
    setReturnDate(str(p.returned_at))
    setOdoIn(typeof p.odo_in === 'number' ? String(p.odo_in) : '')
    setNote(str(p.note))
    setNewDocFile(null)
    setDocRemoved(false)
    setDocError(null)
    setScannerOpen(false)
  }, [event, initialAction])

  const saveEdit = async () => {
    if (!event || busy) return
    const text = editText.trim()
    if (event.eventType === 'fault.opened' && !text) { setMode('view'); return }
    setBusy(true)
    const payload = event.eventType === 'fault.opened'
      ? { description: text }
      : { corrects: event.payload?.corrects, note: text }
    await editPmcsEntry(event.id, payload)
    setBusy(false)
    onClose()
  }

  const canSave =
    formKind === 'pmcs' ? (!isVehicle || (mileage.trim() !== '' && fuelLevel != null))
      : formKind === 'dispatch-open' ? expDate.trim() !== ''
        : formKind === 'dispatch-close' ? (returnDate.trim() !== '' || str(event?.payload?.returned_at) !== '')
          : false

  const saveForm = async () => {
    if (!event || busy || !canSave) return
    setBusy(true)
    setSaving(true)
    setDocError(null)
    try {

    let resolvedDoc: PmcsDoc | undefined
    if (newDocFile) {
      const uploaded = await uploadRecordDoc(userId, newDocFile)
      if (!uploaded) { setDocError(DOC_UPLOAD_ERROR); setBusy(false); return }
      resolvedDoc = uploaded
    } else if (doc && !docRemoved) {
      resolvedDoc = doc
    }

    const orig = event.payload ?? {}
    const payload: Record<string, unknown> = {}
    const operatorName = partyLabel(operator).trim()
    const mechanicName = partyLabel(mechanic).trim()
    const tcName = partyLabel(tc).trim()
    if (formKind === 'pmcs') {
      const miles = parseInt(mileage, 10)
      if (isVehicle && Number.isFinite(miles)) payload.mileage = miles
      if (isVehicle && fuelLevel != null) payload.fuelLevel = fuelLevel
      if (operatorName) payload.operator = operatorName
      if (mechanicName) payload.mechanic = mechanicName
      if (resolvedDoc) payload.doc = resolvedDoc
      if (Array.isArray(orig.faultsOpened) && orig.faultsOpened.length) payload.faultsOpened = orig.faultsOpened
      if (Array.isArray(orig.faultsCorrected) && orig.faultsCorrected.length) payload.faultsCorrected = orig.faultsCorrected
    } else if (formKind === 'dispatch-open') {
      payload.exp_date = expDate
      const miles = parseInt(odoOut, 10)
      if (Number.isFinite(miles)) payload.odo_out = miles
      if (operatorName) payload.operator = operatorName
      if (tcName) payload.tc = tcName
      if (note.trim()) payload.note = note.trim()
      if (resolvedDoc) payload.doc = resolvedDoc
    } else if (formKind === 'dispatch-close') {
      if (typeof orig.dispatches === 'string') payload.dispatches = orig.dispatches
      payload.returned_at = returnDate || str(orig.returned_at)
      const miles = parseInt(odoIn, 10)
      if (Number.isFinite(miles)) payload.odo_in = miles
      if (note.trim()) payload.note = note.trim()
      if (resolvedDoc) payload.doc = resolvedDoc
    }

    await editPmcsEntry(event.id, payload)
    setBusy(false)
    onClose()
    } finally {
      setSaving(false)
    }
  }

  const confirmDelete = async () => {
    if (!event || busy) return
    setBusy(true)
    await deletePmcsEntry(event.id)
    setBusy(false)
    onClose()
  }

  const openDoc = async () => {
    if (!doc || busy) return
    setBusy(true)
    const res = await downloadDecryptedAttachment(doc.path, doc.key, doc.store)
    setBusy(false)
    if (!res.ok) { logger.warn('document download failed:', res.error); return }
    const blob = doc.mime ? new Blob([res.data], { type: doc.mime }) : res.data
    const url = URL.createObjectURL(blob)
    window.open(url, '_blank')
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  const docName = newDocFile?.name ?? (doc && !docRemoved ? (doc.name || 'Document') : null)
  const docViewable = !newDocFile && !!doc && !docRemoved
  const removeDoc = () => { if (newDocFile) setNewDocFile(null); else setDocRemoved(true) }
  const docFormLabel = formKind === 'pmcs' ? '5988E' : formKind === 'dispatch-close' ? 'return form' : 'dispatch form'

  const formBody = formKind ? (
    <>
      <div className="divide-y divide-tertiary/8">
        {formKind === 'pmcs' && (
          <>
            {isVehicle && (
              <TextInput value={mileage} onChange={(v) => setMileage(v.replace(/[^\d]/g, ''))} inputMode="numeric" placeholder="Mileage" />
            )}
            {isVehicle && <FuelMeter value={fuelLevel} onChange={setFuelLevel} />}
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
          </>
        )}
        {formKind === 'dispatch-open' && (
          <>
            <DatePickerInput value={expDate} onChange={setExpDate} placeholder="Dispatch expires" />
            <TextInput value={odoOut} onChange={(v) => setOdoOut(v.replace(/[^\d]/g, ''))} inputMode="numeric" placeholder="Odometer out" />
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
          </>
        )}
        {formKind === 'dispatch-close' && (
          <>
            <DatePickerInput value={returnDate} onChange={setReturnDate} placeholder="Return date" />
            <TextInput value={odoIn} onChange={(v) => setOdoIn(v.replace(/[^\d]/g, ''))} inputMode="numeric" placeholder="Odometer in" />
          </>
        )}
        {docName && (
          <AttachedDocRow
            name={docName}
            onOpen={docViewable ? openDoc : undefined}
            onReplace={attachInBody ? () => setScannerOpen(true) : undefined}
            onRemove={removeDoc}
            removeLabel={`Remove ${docFormLabel}`}
            busy={busy}
          />
        )}
        {attachInBody && !docName && (
          <ActionRow
            icon={Paperclip}
            label={`Scan ${docFormLabel}`}
            onClick={() => setScannerOpen(true)}
            tone={busy ? 'disabled' : 'success'}
            divider
          />
        )}
      </div>
      {docError && <p className="px-4 pt-1 pb-2 text-[9pt] font-medium text-themered">{docError}</p>}
      <DocScanner
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onComplete={(f) => { setNewDocFile(f); setDocError(null) }}
        formLabel={docFormLabel}
      />
    </>
  ) : null

  let body: ReactNode
  if (formKind && mode === 'edit') {
    body = formBody
  } else if (formKind) {
    body = event ? (
      <div className="pb-3">
        <RecordReviewBody event={event} />
      </div>
    ) : null
  } else if (mode === 'edit') {
    body = (
      <div className="flex items-center gap-2 px-3 py-3">
        <div className="flex-1 min-w-0">
          <TextInput value={editText} onChange={setEditText} placeholder="Entry text" />
        </div>
        <button
          type="button"
          onClick={() => setMode('view')}
          className="shrink-0 w-8 h-8 rounded-full bg-tertiary/8 flex items-center justify-center active:scale-95 transition-all"
          aria-label="Cancel"
        >
          <X size={14} className="text-tertiary" />
        </button>
        <button
          type="button"
          onClick={saveEdit}
          disabled={busy}
          className="shrink-0 w-8 h-8 rounded-full bg-themegreen/15 flex items-center justify-center active:scale-95 transition-all disabled:opacity-40"
          aria-label="Save"
        >
          <Check size={14} className="text-themegreen" />
        </button>
      </div>
    )
  } else {
    body = (
      <div className="pb-3">
        {event && <RecordSummaryCard Icon={Icon} tint={tint} label={label} detail={detail} occurredAt={event.occurredAt} />}
        {doc && (
          <div className="px-4 pt-1">
            <button
              type="button"
              onClick={openDoc}
              disabled={busy}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-themeblue3/8 text-themeblue2 active:scale-[0.98] transition-all disabled:opacity-40"
            >
              <FileText size={15} className="shrink-0" />
              <span className="flex-1 min-w-0 text-left text-sm font-medium truncate">
                {doc.name || 'View document'}
              </span>
            </button>
          </div>
        )}
      </div>
    )
  }

  const footer = formKind && mode === 'edit' ? (
    <FooterPill>
      {!attachInBody && (
        <ActionButton
          icon={docName ? FileText : Paperclip}
          label={docName ? `Replace ${docFormLabel}` : `Scan ${docFormLabel}`}
          variant="default"
          onClick={() => setScannerOpen(true)}
        />
      )}
      <ActionButton icon={Trash2} label="Delete" variant="danger" onClick={() => setConfirmOpen(true)} />
    </FooterPill>
  ) : formKind ? (
    <FooterPill>
      <ActionButton icon={Pencil} label="Edit" variant="default" onClick={() => setMode('edit')} />
      <ActionButton icon={Trash2} label="Delete" variant="danger" onClick={() => setConfirmOpen(true)} />
    </FooterPill>
  ) : mode === 'view' ? (
    <FooterPill>
      {editable && (
        <ActionButton icon={Pencil} label="Edit" variant="default" onClick={() => setMode('edit')} />
      )}
      <ActionButton icon={Trash2} label="Delete" variant="danger" onClick={() => setConfirmOpen(true)} />
    </FooterPill>
  ) : undefined

  const headerAction = formKind && mode === 'edit' && canSave && !busy ? (
    <PillButton icon={Check} iconSize={18} accent="success" onClick={saveForm} label="Save" />
  ) : undefined

  const confirm = (
    <ConfirmDialog
      visible={confirmOpen}
      title="Delete this record?"
      subtitle="This can't be undone."
      confirmLabel="Delete"
      variant="danger"
      processing={busy}
      onConfirm={confirmDelete}
      onCancel={() => setConfirmOpen(false)}
    />
  )

  const title = !formKind || !event
    ? null
    : `${formKind === 'pmcs' ? 'PMCS' : formKind === 'dispatch-close' ? 'Return' : 'Dispatch'} ${formatDtg(event.occurredAt)}`

  return {
    isOpen, title, body, footer, headerAction, confirm, saving,
    mode,
    setMode,
    busy,
    canSave,
    canEdit: !!formKind || editable,
    save: formKind ? saveForm : saveEdit,
    requestDelete: () => setConfirmOpen(true),
  }
}

export type RecordView = ReturnType<typeof useRecordPreview>

export function recordScreen(
  record: RecordView,
  {
    fallbackTitle = '',
    extraActions,
    onClosed,
  }: {
    fallbackTitle?: string
    extraActions?: ReactNode
    onClosed?: () => void
  } = {},
) {
  return {
    title: record.title ?? fallbackTitle,
    onBack: (nav: { pop: () => void }) => {
      if (record.mode === 'edit') { record.setMode('view'); return }
      nav.pop(); onClosed?.()
    },
    headerActions: record.mode === 'edit' ? record.headerAction : (
      <>
        {extraActions}
        <OverlayHeaderMenu
          items={[
            ...(record.canEdit
              ? [{ key: 'edit', label: 'Edit', icon: Pencil, onAction: () => record.setMode('edit') }]
              : []),
            { key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onAction: record.requestDelete },
          ]}
        />
      </>
    ),
    render: () => (
      <>
        {record.body}
        {record.confirm}
      </>
    ),
  }
}

export function RecordPreview({ containerRef, ...props }: RecordPreviewProps) {
  const { isOpen, title, body, footer, headerAction, confirm, saving } = useRecordPreview(props)
  const card = (
    <PaneStack
      isOpen={isOpen}
      onClose={props.onClose}
      initial={{ key: 'record' }}
      width={320}
      loading={saving}
      screens={{
        record: {
          title: title ?? '',
          footer,
          headerActions: headerAction,
          render: () => (
            <>
              {body}
              {confirm}
            </>
          ),
        },
      }}
    />
  )
  const host = containerRef?.current
  return host ? createPortal(card, host) : card
}

export function RecordSummaryCard({ Icon, tint, label, detail, occurredAt }: {
  Icon: LucideIcon
  tint: string
  label: string
  detail?: string
  occurredAt: string
}) {
  const meta = [detail, formatDtg(occurredAt)].filter(Boolean).join(' · ')
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${tint}`}>
        <Icon size={16} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-primary truncate">{label}</p>
        <p className="text-[9pt] text-tertiary mt-0.5 truncate">{meta}</p>
      </div>
    </div>
  )
}

function infoRows(event: AuditEvent): { label: string; value: string }[] {
  const p = event.payload ?? {}
  const rows: { label: string; value: string }[] = []
  const push = (label: string, value: string | null) => {
    if (value) rows.push({ label, value })
  }
  const num = (v: unknown, suffix = ''): string | null =>
    typeof v === 'number' ? `${v.toLocaleString()}${suffix}` : null
  const text = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)

  switch (event.eventType) {
    case 'pmcs.clear':
      push('Mileage', num(p.mileage, ' mi'))
      push('Fuel', num(p.fuelLevel, '%'))
      push('Operator', text(p.operator))
      push('Mechanic', text(p.mechanic))
      break
    case 'dispatch.opened':
      push('Status', 'On dispatch')
      push('Expires', typeof p.exp_date === 'string' && p.exp_date ? formatDtg(p.exp_date) : null)
      push('Odometer out', num(p.odo_out, ' mi'))
      push('Operator', text(p.operator))
      push('TC', text(p.tc))
      push('Note', text(p.note))
      break
    case 'dispatch.closed':
      push('Status', 'Returned')
      push('Returned', typeof p.returned_at === 'string' && p.returned_at ? formatDtg(p.returned_at) : null)
      push('Odometer in', num(p.odo_in, ' mi'))
      push('Note', text(p.note))
      break
  }
  return rows
}

export function RecordReviewBody({ event }: { event: AuditEvent }) {
  const [busy, setBusy] = useState(false)
  const doc = docOf(event)
  const isDispatch = event.eventType.startsWith('dispatch')
  const rows = useMemo(() => infoRows(event), [event])
  const faultsOpened = useMemo(() => (event.eventType === 'pmcs.clear' ? pmcsOpened(event) : []), [event])
  const faultsCorrected = useMemo(() => (event.eventType === 'pmcs.clear' ? pmcsCorrected(event) : []), [event])

  const openDoc = async () => {
    if (!doc || busy) return
    setBusy(true)
    const res = await downloadDecryptedAttachment(doc.path, doc.key, doc.store)
    setBusy(false)
    if (!res.ok) { logger.warn('document download failed:', res.error); return }
    const blob = doc.mime ? new Blob([res.data], { type: doc.mime }) : res.data
    const url = URL.createObjectURL(blob)
    window.open(url, '_blank')
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  return (
    <>
      {(rows.length > 0 || faultsOpened.length > 0 || faultsCorrected.length > 0) && (
        <div>
          <div className="px-4 pt-3">
            <SectionHeader>{isDispatch ? 'Dispatch information' : 'PMCS information'}</SectionHeader>
          </div>
          <div className="divide-y divide-primary/5">
            {rows.map((r) => (
              <div key={r.label} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span className="text-[10pt] text-tertiary shrink-0">{r.label}</span>
                <span className="text-[10pt] text-primary text-right min-w-0 truncate">{r.value}</span>
              </div>
            ))}
            {faultsCorrected.map((f) => (
              <div key={`c-${f.id}`} className="flex items-center gap-2.5 px-4 py-2.5">
                <Wrench size={14} className="text-themeblue2 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[10pt] text-primary">{f.description}</span>
                  <span className="block text-[9pt] text-tertiary">Corrected{f.note ? ` · ${f.note}` : ''}</span>
                </span>
              </div>
            ))}
            {faultsOpened.map((f) => (
              <div key={`o-${f.id}`} className="flex items-center gap-2.5 px-4 py-2.5">
                <AlertTriangle size={14} className="text-themered shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[10pt] text-primary">{f.description}</span>
                  <span className="block text-[9pt] text-themered">New fault</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {doc && (
        <div className="px-4 pt-3">
          <button
            type="button"
            onClick={openDoc}
            disabled={busy}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-themeblue3/8 text-themeblue2 active:scale-[0.98] transition-all disabled:opacity-40"
          >
            <FileText size={15} className="shrink-0" />
            <span className="flex-1 min-w-0 text-left text-sm font-medium truncate">
              {doc.name || (isDispatch ? 'Open dispatch form' : 'Open 5988E')}
            </span>
          </button>
        </div>
      )}
    </>
  )
}
