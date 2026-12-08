import { useCallback, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { PaneSurface } from '@/Components/primitives/PaneCard'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { PdfPreviewBody, PdfSaveAction } from '@/Components/primitives/PdfPreview'
import { useSendFileToChat } from './Messages/ChatSendPicker'
import { usePatientIdDraft, type PatientIdForm } from '../Hooks/usePatientIdDraft'
import type { PdfPreviewData } from '../Hooks/usePdfExport'
import type { PatientIdentification, SF600Stamp } from '../Utilities/SF600Export'
import type { DD689Extras } from '../Utilities/DD689Export'

export interface NoteExportFlowArgs {
  onSF600: (patient: PatientIdentification, stamp: SF600Stamp) => void
  onDD689: (patient: PatientIdentification, extras: DD689Extras) => void
  sf600Preview: PdfPreviewData | null
  dd689Preview: PdfPreviewData | null
  generating: boolean
  downloadSF600: () => void
  downloadDD689: () => void
  clearSF600Preview: () => void
  clearDD689Preview: () => void
  buildRedactedDD689: () => Promise<PdfPreviewData | null>
}

export type NoteExportFlow = ReturnType<typeof useNoteExportFlow>

/** Patient ID → PDF drill-down shared by every note surface. */
export function useNoteExportFlow(a: NoteExportFlowArgs) {
  const [gate, setGate] = useState<PatientIdForm | null>(null)
  const [redacting, setRedacting] = useState(false)
  const buildId = useRef(0)
  const pdfPreview = a.sf600Preview ?? a.dd689Preview ?? null
  const screen: 'patient' | 'pdf' | null = a.generating || pdfPreview ? 'pdf' : gate ? 'patient' : null
  const patientForm = usePatientIdDraft(gate !== null, gate ?? undefined)

  const clearPdf = useCallback(() => {
    buildId.current += 1
    setRedacting(false)
    a.clearSF600Preview()
    a.clearDD689Preview()
  }, [a])

  const { sendFile, picker } = useSendFileToChat({ zIndex: 1300, onSent: clearPdf })
  const isDD689Pdf = !a.sf600Preview && !!a.dd689Preview
  const shownPdf = redacting ? null : pdfPreview

  const sendInApp = useCallback(async () => {
    const id = ++buildId.current
    setRedacting(true)
    try {
      const out = await a.buildRedactedDD689()
      if (!out || buildId.current !== id) return
      sendFile(new File([new Uint8Array(out.bytes)], out.filename, { type: 'application/pdf' }), 'DD689')
    } finally {
      if (buildId.current === id) setRedacting(false)
    }
  }, [a, sendFile])

  const reset = () => { setGate(null); clearPdf() }
  const back = () => {
    if (screen === 'pdf') clearPdf()
    else setGate(null)
  }
  const confirm = () => {
    patientForm.submit((patient, extras, stamp) => gate === 'dd689' ? a.onDD689(patient, extras) : a.onSF600(patient, stamp))
    setGate(null)
  }
  const savePdf = () => {
    if (a.sf600Preview) a.downloadSF600(); else a.downloadDD689()
    clearPdf()
  }

  const title = screen !== 'pdf' ? 'Patient Identification' : pdfPreview?.filename ?? 'PDF'
  const actions = screen === 'pdf'
    ? (!redacting && pdfPreview
        ? <PdfSaveAction
            preview={pdfPreview}
            onSave={savePdf}
            {...(isDD689Pdf ? { onSendInApp: () => void sendInApp() } : {})}
          />
        : undefined)
    : screen === 'patient'
      ? <PillButton icon={Check} iconSize={18} accent="success" onClick={confirm} label={patientForm.isDD689 ? 'Create DD689' : 'Create SF600'} />
      : undefined
  const body = screen === 'patient'
    ? patientForm.body
    : screen === 'pdf' && shownPdf
      ? <PdfPreviewBody preview={shownPdf} />
      : null

  return {
    screen,
    title,
    actions,
    body,
    loading: screen === 'pdf' && !shownPdf,
    start: setGate as (form: PatientIdForm) => void,
    back,
    reset,
    picker,
  }
}

/** Standalone host for the flow: PaneCard on desktop, fit Sheet on mobile. */
export function NoteExportPane({ flow, desktopZIndex }: { flow: NoteExportFlow; desktopZIndex?: number }) {
  return (
    <>
      <PaneSurface
        isOpen={flow.screen !== null}
        onClose={flow.reset}
        title={flow.title}
        onBack={flow.screen === 'pdf' ? flow.back : undefined}
        actions={flow.actions}
        loading={flow.loading}
        width={480}
        maxHeight={90}
        desktopZIndex={desktopZIndex}
      >
        {flow.body}
      </PaneSurface>
      {flow.picker}
    </>
  )
}
