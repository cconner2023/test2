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
import { useRowDensity, INSET } from '@/Components/primitives/rowDensity'
import { createLogger } from '../../Utilities/Logger'
import { getErrorMessage } from '../../Utilities/errorUtils'

const logger = createLogger('PmcsSheet')


interface PmcsSheetProps {
  isOpen: boolean
  onClose: () => void
  subjectType?: 'item' | 'location'
  subjectId: string
  clinicId: string
  zIndex?: number
  cardHost?: CardMorphHost
}

export function PmcsSheet({ isOpen, onClose, subjectType = 'item', subjectId, clinicId, zIndex, cardHost }: PmcsSheetProps) {
  const [desc, setDesc] = useState('')
  const [busy, setBusy] = useState(false)
  const [previewEvent, setPreviewEvent] = useState<AuditEvent | null>(null)
  const navRef = useRef<StackNav | null>(null)
  const [mileage, setMileage] = useState('')
  const [fuelLevel, setFuelLevel] = useState<number | null>(null)
  const [operator, setOperator] = useState<Party | null>(null)
  const [mechanic, setMechanic] = useState<Party | null>(null)
  const [docFile, setDocFile] = useState<File | null>(null)
  const [docError, setDocError] = useState<string | null>(null)
  const [scannerOpen, setScannerOpen] = useState(false)
  const [newFaults, setNewFaults] = useState<{ id: string; description: string }[]>([])
  const [markedCorrect, setMarkedCorrect] = useState<Set<string>>(new Set())
  const [confirmCorrectId, setConfirmCorrectId] = useState<string | null>(null)

  const userId = useAuthStore((s) => s.user?.id)
  const members = useRosterParties()
  const { isMobile } = useRowDensity()
  const rowPad = isMobile ? 'py-3' : 'py-2.5'

  const isVehicle = subjectType === 'location'

  const recordPmcs = usePropertyStore((s) => s.recordPmcs)
  const { events, loading } = useSubjectAudit(subjectId, clinicId, { enabled: isOpen, filter: PMCS_EVENT_TYPES })

  useEffect(() => {
    if (!isOpen) {
      setPreviewEvent(null); setDesc('')
      setMileage(''); setFuelLevel(null); setOperator(null); setMechanic(null)
      setDocFile(null); setDocError(null); setScannerOpen(false)
      setNewFaults([]); setMarkedCorrect(new Set()); setConfirmCorrectId(null)
    }
  }, [isOpen])

  const openFaults = foldOpenFaults(events)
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

  const lastMileage = (() => {
    for (const e of events) {
      if (e.eventType === 'pmcs.clear' && typeof e.payload?.mileage === 'number') return e.payload.mileage
    }
    return null
  })()

  const canSubmit = !isVehicle || (mileage.trim() !== '' && fuelLevel != null)

  const handleRecord = async () => {
    if (!canSubmit || busy) return
    setBusy(true)
    setDocError(null)
    try {
      let doc: PmcsDoc | undefined
      if (docFile) {
        const uploaded = await uploadRecordDoc(userId, docFile)
        if (!uploaded) { setDocError(DOC_UPLOAD_ERROR); return }
        doc = uploaded
      }

      const miles = parseInt(mileage, 10)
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

  const checkBody = (
    <div className="divide-y divide-tertiary/8">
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

      <div className={`flex items-center gap-2 pr-(--inset-r) ${rowPad}`}>
        <div className="flex-1 min-w-0">
          <TextInput value={desc} onChange={setDesc} placeholder="Report a fault" />
        </div>
        {desc.trim() && (
          <button
            type="button"
            onClick={addFault}
            className="shrink-0 w-9 h-9 rounded-full bg-themeblue3 text-white flex items-center justify-center active:scale-95 transition-all"
          >
            <Plus size={18} />
          </button>
        )}
      </div>

      {newFaults.map((f) => (
        <div key={f.id} className={`flex items-center gap-3 ${INSET} ${rowPad}`}>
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

      {openFaults.map((f) => {
        const marked = markedCorrect.has(f.id)
        return (
          <div key={f.id} className={`flex items-center gap-3 ${INSET} ${rowPad}`}>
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

      {docFile && (
        <AttachedDocRow name={docFile.name} onRemove={() => setDocFile(null)} busy={busy} />
      )}
      {docError && <p className={`${INSET} pb-2 text-[9pt] font-medium text-themered`}>{docError}</p>}
    </div>
  )

  const previewParts = previewEvent ? auditRow(previewEvent) : null

  const recordView = useRecordPreview({
    event: previewEvent,
    onClose: () => { navRef.current?.pop(); setPreviewEvent(null) },
    label: previewParts?.label ?? '',
    detail: previewParts?.detail,
    Icon: previewParts?.Icon ?? FileText,
    tint: previewParts?.tint ?? 'bg-themeblue3/10 text-themeblue2',
    attachInBody: true,
  })

  const screens = {
    check: {
      title: 'PMCS',
      flush: true,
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
          <DocScanner
            isOpen={scannerOpen}
            onClose={() => setScannerOpen(false)}
            onComplete={(f) => { setDocFile(f); setDocError(null) }}
            formLabel="5988E"
          />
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
      flush: true,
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
