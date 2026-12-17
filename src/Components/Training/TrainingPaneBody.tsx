import type { ReactNode } from 'react'
import { INSET } from '@/Components/primitives/rowDensity'
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import { TaskRecords } from '../Settings/Supervisor/TaskRecords'
import { RecordDetail } from '../Settings/Supervisor/RecordDetail'
import { EvaluationStep } from '../Settings/Supervisor/EvaluationStep'
import { AlgorithmEvaluateFlow } from '../Settings/Supervisor/AlgorithmEvaluateFlow'
import { isEvaluableTaskId } from '../../Utilities/algorithmCompetency'
import type { TaskRecord } from '../Settings/Supervisor/supervisorHelpers'
import type { PaneScreen } from './trainingScreens'
import type { TreeSelection } from './trainingSubject'
import type { SupervisorScope } from './useSupervisorScope'
import type { SupervisorActions } from './useSupervisorActions'

export interface TrainingPaneBodyProps {
  pane: PaneScreen
  subject: TreeSelection
  scope: SupervisorScope
  actions: SupervisorActions
  paneError: string | null
  listError: string | null
  historyRecords: TaskRecord[]
  historySingle: boolean
  onOpenRowMenu: (record: TaskRecord, rect: DOMRect) => void
  onHeaderActions: (node: ReactNode) => void
}

export function TrainingPaneBody({
  pane,
  subject,
  scope,
  actions,
  paneError,
  listError,
  historyRecords,
  historySingle,
  onOpenRowMenu,
  onHeaderActions,
}: TrainingPaneBodyProps) {
  const errorBanner = paneError ? (
    <ErrorDisplay
      className="ml-(--inset-l) mr-(--inset-r) mt-4"
      title={paneError}
      message="Nothing was recorded. The grades below are still here — submit again."
    />
  ) : null

  if (pane.kind === 'week') {
    return (
      <div className="pb-4">
        {actions.weekSuperseded > 0 && (
          <p className={`${INSET} mt-4 text-[9pt] text-tertiary leading-snug`}>
            {actions.weekSuperseded} earlier {actions.weekSuperseded === 1 ? 'entry' : 'entries'} from this week
            {actions.weekSuperseded === 1 ? ' was' : ' were'} recorded again later — the graph still
            counts the work, but the record now sits under the newer date.
          </p>
        )}
        <TaskRecords
          records={actions.weekRecords}
          onOpen={actions.handleOpenRecord}
          onOpenMenu={onOpenRowMenu}
          error={listError}
          hideSoldier={subject.type === 'soldier'}
          emptyLabel="Every record from this week has since been re-recorded — nothing stands here now."
        />
      </div>
    )
  }

  if (pane.kind === 'history') {
    return (
      <TaskRecords
        records={historyRecords}
        onOpen={actions.handleOpenRecord}
        onOpenMenu={onOpenRowMenu}
        error={listError}
        hideSoldier={historySingle}
        emptyLabel="No record yet."
      />
    )
  }

  if (pane.kind === 'record') {
    const c = pane.record.completion
    const reWalkable = c.completionType === 'test' && isEvaluableTaskId(c.trainingItemId)
    const pendingAssignment = c.completionType === 'assignment' && !c.completedAt
    return (
      <>
        {errorBanner}
        <RecordDetail
          key={pane.record.completion.id}
          record={pane.record}
          resolveName={scope.resolveName}
          onReEvaluate={reWalkable ? actions.handleReEvaluateRecord : undefined}
          onSaveAssignment={pendingAssignment ? actions.handleSaveAssignment : undefined}
          onDelete={actions.handleDeleteRecord}
          onHeaderActions={onHeaderActions}
        />
      </>
    )
  }

  if (pane.kind === 'evaluate-task') {
    return (
      <>
        {errorBanner}
        <EvaluationStep
          taskNumber={pane.taskNumber}
          onSubmit={actions.handleSubmitEvaluation}
          onHeaderActions={onHeaderActions}
        />
      </>
    )
  }

  return (
    <>
      {errorBanner}
      <AlgorithmEvaluateFlow
        algorithmId={pane.algorithmId}
        onSubmitUnit={actions.handleSubmitAlgorithmUnit}
        onComplete={actions.handleAlgorithmEvalComplete}
        onHeaderActions={onHeaderActions}
      />
    </>
  )
}
