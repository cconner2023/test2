import { useCallback, useMemo } from 'react'
import { useNavigationStore } from '../../stores/useNavigationStore'
import { useTrainingCompletions } from '../../Hooks/useTrainingCompletions'
import { deleteCompletion, updateAssignment } from '../../lib/trainingService'
import {
  recordItemLabel,
  collectWeekRecords,
  type TaskRecord,
} from '../Settings/Supervisor/supervisorHelpers'
import type { ClinicMedic, StepResult } from '../../Types/SupervisorTestTypes'
import type { PaneScreen } from './trainingScreens'
import type { SupervisorScope } from './useSupervisorScope'

export interface SupervisorActionDeps {
  scope: SupervisorScope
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
}

export function useSupervisorActions(deps: SupervisorActionDeps): SupervisorActions {
  const {
    scope,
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
    scopeMedics,
    activity,
    completionsForSoldier,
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

  return {
    openWeek,
    weekRecords,
    weekSuperseded,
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
  }
}
