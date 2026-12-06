import type { ReactNode } from 'react'
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import { TaskRecords } from '../Settings/Supervisor/TaskRecords'
import { RecordDetail } from '../Settings/Supervisor/RecordDetail'
import { CertDetail } from '../Settings/Supervisor/CertDetail'
import { CertCompose } from '../Settings/Supervisor/CertCompose'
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
  onOpenWeekRowMenu: (record: TaskRecord, rect: DOMRect) => void
  onHeaderActions: (node: ReactNode) => void
}

export function TrainingPaneBody({
  pane,
  subject,
  scope,
  actions,
  paneError,
  listError,
  onOpenWeekRowMenu,
  onHeaderActions,
}: TrainingPaneBodyProps) {
  const isCertPane = pane.kind === 'cert' || pane.kind === 'cert-new'

  const errorBanner = paneError ? (
    <ErrorDisplay
      className="mx-4 mt-4"
      title={paneError}
      message={isCertPane
        ? 'Nothing was saved. The card is unchanged — try again when you are back on a connection.'
        : 'Nothing was recorded. The grades below are still here — submit again.'}
    />
  ) : null

  if (pane.kind === 'week') {
    return (
      <div className="pb-4">
        {actions.weekSuperseded > 0 && (
          <p className="px-4 mt-4 text-[9pt] text-tertiary leading-snug">
            {actions.weekSuperseded} earlier {actions.weekSuperseded === 1 ? 'entry' : 'entries'} from this week
            {actions.weekSuperseded === 1 ? ' was' : ' were'} recorded again later — the graph still
            counts the work, but the record now sits under the newer date.
          </p>
        )}
        <TaskRecords
          records={actions.weekRecords}
          onOpen={actions.handleOpenWeekRecord}
          onOpenMenu={onOpenWeekRowMenu}
          error={listError}
          hideSoldier={subject.type === 'soldier'}
          emptyLabel="Every record from this week has since been re-recorded — nothing stands here now."
        />
      </div>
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

  if (pane.kind === 'cert') {
    if (!actions.openCert) {
      return (
        <p className="px-4 py-12 text-sm text-tertiary text-center">
          This certification is no longer on file.
        </p>
      )
    }
    return (
      <>
        {errorBanner}
        <CertDetail
          key={actions.openCert.cert.id}
          holder={actions.openCert}
          resolveName={scope.resolveName}
          onSave={actions.handleSaveCert}
          onVerify={actions.handleVerifyCert}
          onRemind={actions.openCert.cert.exp_date ? actions.handleRemindCert : undefined}
          onDelete={actions.handleDeleteCert}
          onHeaderActions={onHeaderActions}
        />
      </>
    )
  }

  if (pane.kind === 'cert-new') {
    return (
      <>
        {errorBanner}
        <CertCompose onSave={actions.handleCreateCert} onHeaderActions={onHeaderActions} />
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
