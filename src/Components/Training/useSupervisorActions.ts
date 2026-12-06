import { useCallback, useMemo } from 'react'
import { useNavigationStore } from '../../stores/useNavigationStore'
import { useTrainingCompletions } from '../../Hooks/useTrainingCompletions'
import { deleteCompletion, updateAssignment } from '../../lib/trainingService'
import {
  adminAddCertification,
  adminDeleteCertification,
  updateCertification,
  verifyCertification,
  unverifyCertification,
} from '../../lib/certificationService'
import { removeCertDocument } from '../../lib/certDocumentService'
import {
  buildCertificationExportRows,
  certificationCsvFilename,
  shareCertificationCsv,
} from '../../lib/certificationCsv'
import { getExpirationStatus, type CertFormData } from '../Certifications/certHelpers'
import {
  formatMedicName,
  recordItemLabel,
  collectWeekRecords,
  type CertHolder,
  type TaskRecord,
} from '../Settings/Supervisor/supervisorHelpers'
import { toLocalISOString } from '../../Utilities/dates'
import type { ClinicMedic, StepResult } from '../../Types/SupervisorTestTypes'
import type { TreeSelection } from './trainingSubject'
import type { PaneScreen } from './trainingScreens'
import type { SupervisorScope } from './useSupervisorScope'

function certInput(form: CertFormData) {
  return {
    title: form.title.trim(),
    cert_number: form.cert_number.trim() || null,
    issue_date: form.issue_date || null,
    exp_date: form.exp_date || null,
    is_primary: form.is_primary,
  }
}

export interface SupervisorActionDeps {
  scope: SupervisorScope
  subject: TreeSelection
  pane: PaneScreen | null
  paneStack: PaneScreen[]
  openPane: (screen: PaneScreen) => void
  pushPane: (screen: PaneScreen) => void
  popPane: () => void
  closePane: () => void
  setPaneError: (message: string | null) => void
  setListError: (message: string | null) => void
  onHandOff: () => void
}

export interface SupervisorActions {
  openWeek: number | null
  weekRecords: TaskRecord[]
  weekSuperseded: number
  openCert: CertHolder | null
  handleEvaluateTask: (soldier: ClinicMedic, taskId: string, taskTitle: string) => void
  handleEvaluateAlgorithm: (soldier: ClinicMedic, algorithmId: string, algorithmName: string) => void
  handleSubmitEvaluation: (stepResults: StepResult[], notes: string) => Promise<void>
  handleSubmitAlgorithmUnit: (trainingItemId: string, stepResults: StepResult[], notes: string) => Promise<boolean>
  handleAlgorithmEvalComplete: () => void
  handleAssign: (soldier: ClinicMedic, taskId: string, taskTitle: string) => void
  handleScheduleAlgorithm: (soldier: ClinicMedic, algorithmId: string, algorithmName: string) => void
  handleOpenRecord: (record: TaskRecord) => void
  handleSelectWeek: (start: number) => void
  handleOpenWeekRecord: (record: TaskRecord) => void
  handleReEvaluateRecord: (record: TaskRecord) => void
  handleSaveAssignment: (record: TaskRecord, dueDate: string, notes: string) => Promise<void>
  deleteRecord: (record: TaskRecord, fromTerminal: boolean) => Promise<void>
  handleDeleteRecord: (record: TaskRecord) => void
  handleOpenCert: (holder: CertHolder) => void
  handleAddCert: () => void
  handleCreateCert: (form: CertFormData) => Promise<void>
  handleSaveCert: (holder: CertHolder, form: CertFormData) => Promise<void>
  handleVerifyCert: (holder: CertHolder, verified: boolean) => Promise<void>
  handleDeleteCert: (holder: CertHolder) => Promise<void>
  handleRemindCert: (holder: CertHolder) => void
  handleExportCerts: () => Promise<void>
}

export function useSupervisorActions(deps: SupervisorActionDeps): SupervisorActions {
  const {
    scope,
    subject,
    pane,
    paneStack,
    openPane,
    pushPane,
    popPane,
    closePane,
    setPaneError,
    setListError,
    onHandOff,
  } = deps
  const {
    currentUserId,
    certs,
    scopeMedics,
    scopeCerts,
    activity,
    completionsForSoldier,
    resolveName,
    exportStem,
    refreshData,
  } = scope

  const { submitTestEvaluation } = useTrainingCompletions()
  const requestNewCalendarEvent = useNavigationStore(s => s.requestNewCalendarEvent)

  const handleAssign = useCallback((soldier: ClinicMedic, taskId: string, taskTitle: string) => {
    requestNewCalendarEvent({
      title: `Training: ${taskTitle}`,
      category: 'training',
      assignedTo: [soldier.id],
      trainingItemId: taskId,
    })
    onHandOff()
  }, [requestNewCalendarEvent, onHandOff])

  const handleEvaluateTask = useCallback((soldier: ClinicMedic, taskId: string, taskTitle: string) => {
    openPane({ kind: 'evaluate-task', soldier, taskNumber: taskId, taskTitle })
  }, [openPane])

  const handleEvaluateAlgorithm = useCallback((soldier: ClinicMedic, algorithmId: string, algorithmName: string) => {
    openPane({ kind: 'evaluate-algorithm', soldier, algorithmId, algorithmName })
  }, [openPane])

  const handleSubmitEvaluation = useCallback(async (stepResults: StepResult[], notes: string) => {
    if (pane?.kind !== 'evaluate-task') return
    const res = await submitTestEvaluation({
      medicUserId: pane.soldier.id,
      trainingItemId: pane.taskNumber,
      result: stepResults.some(s => s.result === 'NO_GO') ? 'NO_GO' : 'GO',
      stepResults,
      supervisorNotes: notes || undefined,
    })
    if (!res.success) {
      setPaneError(res.error)
      return
    }
    setPaneError(null)
    refreshData()
    closePane()
  }, [pane, submitTestEvaluation, refreshData, closePane])

  const handleSubmitAlgorithmUnit = useCallback(async (trainingItemId: string, stepResults: StepResult[], notes: string): Promise<boolean> => {
    if (pane?.kind !== 'evaluate-algorithm') return false
    const res = await submitTestEvaluation({
      medicUserId: pane.soldier.id,
      trainingItemId,
      result: stepResults.some(s => s.result === 'NO_GO') ? 'NO_GO' : 'GO',
      stepResults,
      supervisorNotes: notes || undefined,
    })
    setPaneError(res.success ? null : res.error)
    return res.success
  }, [pane, submitTestEvaluation])

  const handleAlgorithmEvalComplete = useCallback(() => {
    refreshData()
    closePane()
  }, [refreshData, closePane])

  const handleOpenRecord = useCallback((record: TaskRecord) => {
    openPane({ kind: 'record', record })
  }, [openPane])

  const handleSelectWeek = useCallback((start: number) => {
    openPane({ kind: 'week', start })
  }, [openPane])

  const handleOpenWeekRecord = useCallback((record: TaskRecord) => {
    pushPane({ kind: 'record', record })
  }, [pushPane])

  const openWeek = useMemo(() => {
    const step = paneStack.find(s => s.kind === 'week')
    return step?.kind === 'week' ? step.start : null
  }, [paneStack])

  const weekRecords = useMemo(
    () => (openWeek == null ? [] : collectWeekRecords(scopeMedics, completionsForSoldier, openWeek)),
    [openWeek, scopeMedics, completionsForSoldier],
  )

  const weekSuperseded = useMemo(() => {
    if (openWeek == null) return 0
    const week = activity.find(w => w.start === openWeek)
    if (!week) return 0
    const plotted = week.evaluated + week.ran
    const listed = weekRecords.filter(r => r.completion.completionType !== 'assignment').length
    return Math.max(0, plotted - listed)
  }, [openWeek, activity, weekRecords])

  const deleteRecord = useCallback(async (record: TaskRecord, fromTerminal: boolean) => {
    const fail = fromTerminal ? setPaneError : setListError
    if (!currentUserId) { fail('Not signed in — the record was not deleted.'); return }
    const res = await deleteCompletion(record.completion.id, currentUserId)
    if (!res.success) { fail(res.error); return }
    refreshData()
    if (fromTerminal) popPane()
  }, [currentUserId, refreshData, popPane])

  const handleDeleteRecord = useCallback(
    (record: TaskRecord) => { void deleteRecord(record, true) },
    [deleteRecord],
  )

  const handleSaveAssignment = useCallback(async (record: TaskRecord, dueDate: string, notes: string) => {
    if (!currentUserId) { setPaneError('Not signed in — the assignment was not changed.'); return }
    const res = await updateAssignment({
      medicUserId: record.completion.userId,
      trainingItemId: record.completion.trainingItemId,
      supervisorId: currentUserId,
      dueDate,
      supervisorNotes: notes || null,
    })
    if (!res.success) { setPaneError(res.error); return }
    refreshData()
    popPane()
  }, [currentUserId, refreshData, popPane])

  const handleReEvaluateRecord = useCallback((record: TaskRecord) => {
    const itemId = record.completion.trainingItemId
    pushPane({
      kind: 'evaluate-task',
      soldier: record.soldier,
      taskNumber: itemId,
      taskTitle: recordItemLabel(itemId),
    })
  }, [pushPane])

  const handleScheduleAlgorithm = useCallback((soldier: ClinicMedic, algorithmId: string, algorithmName: string) => {
    requestNewCalendarEvent({
      title: `Algorithm training — ${algorithmName}`,
      category: 'training',
      encounterAlgorithmId: algorithmId,
      assignedTo: [soldier.id],
    })
    onHandOff()
  }, [requestNewCalendarEvent, onHandOff])

  const openCert = useMemo<CertHolder | null>(() => {
    if (pane?.kind !== 'cert') return null
    const cert = certs.find(c => c.id === pane.certId)
    return cert
      ? { soldier: pane.soldier, cert, status: getExpirationStatus(cert.exp_date) }
      : null
  }, [pane, certs])

  const handleOpenCert = useCallback((holder: CertHolder) => {
    openPane({ kind: 'cert', certId: holder.cert.id, soldier: holder.soldier })
  }, [openPane])

  const handleAddCert = useCallback(() => {
    const soldier = subject.type === 'soldier' ? scopeMedics[0] : null
    if (!soldier) return
    openPane({ kind: 'cert-new', soldier })
  }, [subject, scopeMedics, openPane])

  const handleCreateCert = useCallback(async (form: CertFormData) => {
    if (pane?.kind !== 'cert-new') return
    const res = await adminAddCertification(pane.soldier.id, certInput(form))
    if (!res.success) { setPaneError(res.error); return }
    setPaneError(null)
    refreshData()
    closePane()
  }, [pane, refreshData, closePane])

  const handleSaveCert = useCallback(async (holder: CertHolder, form: CertFormData) => {
    const res = await updateCertification(holder.cert.id, certInput(form))
    if (!res.success) { setPaneError(res.error); return }
    setPaneError(null)
    refreshData()
  }, [refreshData])

  const handleVerifyCert = useCallback(async (holder: CertHolder, verified: boolean) => {
    if (verified && !currentUserId) {
      setPaneError('Not signed in — the certification was not verified.')
      return
    }
    const res = verified
      ? await verifyCertification(holder.cert.id, currentUserId as string)
      : await unverifyCertification(holder.cert.id)
    if (!res.success) { setPaneError(res.error); return }
    setPaneError(null)
    refreshData()
  }, [currentUserId, refreshData])

  const handleDeleteCert = useCallback(async (holder: CertHolder) => {
    const res = await adminDeleteCertification(
      holder.cert.id,
      holder.cert.user_id,
      holder.cert.is_primary,
    )
    if (!res.success) { setPaneError(res.error); return }
    void removeCertDocument(holder.cert.user_id, holder.cert.id)
    setPaneError(null)
    refreshData()
    popPane()
  }, [refreshData, popPane])

  const handleRemindCert = useCallback((holder: CertHolder) => {
    const { cert, soldier } = holder
    if (!cert.exp_date) return
    const exp = new Date(`${cert.exp_date}T09:00:00`)
    const lead = new Date(exp)
    lead.setDate(lead.getDate() - 30)
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    tomorrow.setHours(9, 0, 0, 0)
    const when = lead.getTime() > Date.now() ? lead : tomorrow
    const startISO = toLocalISOString(when)

    requestNewCalendarEvent({
      title: `Certification renewal — ${cert.title}`,
      category: 'appointment',
      startISO,
      assignedTo: [soldier.id],
      notes: `${formatMedicName(soldier)} · ${cert.title} expires ${cert.exp_date}.`,
    })
    onHandOff()
  }, [requestNewCalendarEvent, onHandOff])

  const handleExportCerts = useCallback(async () => {
    const rows = buildCertificationExportRows(scopeCerts, {
      resolveName,
      resolveVerifier: resolveName,
    })
    if (rows.length === 0) return
    try {
      await shareCertificationCsv(rows, certificationCsvFilename(exportStem))
    } catch {
    }
  }, [scopeCerts, resolveName, exportStem])

  return {
    openWeek,
    weekRecords,
    weekSuperseded,
    openCert,
    handleEvaluateTask,
    handleEvaluateAlgorithm,
    handleSubmitEvaluation,
    handleSubmitAlgorithmUnit,
    handleAlgorithmEvalComplete,
    handleAssign,
    handleScheduleAlgorithm,
    handleOpenRecord,
    handleSelectWeek,
    handleOpenWeekRecord,
    handleReEvaluateRecord,
    handleSaveAssignment,
    deleteRecord,
    handleDeleteRecord,
    handleOpenCert,
    handleAddCert,
    handleCreateCert,
    handleSaveCert,
    handleVerifyCert,
    handleDeleteCert,
    handleRemindCert,
    handleExportCerts,
  }
}
