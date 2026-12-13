import { EmptyState } from '../primitives/EmptyState'
import { TrainingView } from '../Settings/Supervisor/TrainingView'
import { AlgorithmsView } from '../Settings/Supervisor/AlgorithmsView'
import { CoverageTasksView, type CoverageSelection } from '../Settings/Supervisor/CoverageTasksView'
import type { TaskRecord } from '../Settings/Supervisor/supervisorHelpers'
import type { CenterScreen, SupervisorStop } from './trainingScreens'
import type { TreeSelection } from './trainingSubject'
import type { SupervisorScope } from './useSupervisorScope'
import type { SupervisorActions } from './useSupervisorActions'

export interface TrainingStopListProps {
  stop: SupervisorStop
  subject: TreeSelection
  scope: SupervisorScope
  onSelectCategory: (areaName: string) => void
  onSelectAlgoCategory: (category: string) => void
}

export function TrainingStopList({
  stop,
  subject,
  scope,
  onSelectCategory,
  onSelectAlgoCategory,
}: TrainingStopListProps) {
  if (stop === 'trn') {
    if (scope.isChildScope) {
      if (scope.childTrainingGap === 'soldier-missing') {
        return (
          <EmptyState
            variant="gate"
            className="py-12"
            title="No soldier data"
            subtitle={`The cluster sent training detail. It holds no data for ${scope.subjectLabel}.`}
          />
        )
      }
      if (!scope.childTraining) {
        return (
          <EmptyState
            variant="gate"
            className="py-12"
            title="No training detail"
            subtitle={subject.type === 'child-soldier'
              ? 'The cluster has not published training detail yet.'
              : `${scope.subjectLabel} has not published training detail yet.`}
          />
        )
      }
      return (
        <TrainingView rows={scope.childTraining.rows} />
      )
    }
    return (
      <TrainingView
        rows={scope.categoryRows}
        onSelectCategory={onSelectCategory}
      />
    )
  }

  if (scope.isChildScope) {
    if (subject.type === 'child-soldier') {
      return (
        <EmptyState
          variant="gate"
          className="py-12"
          title="No algorithm data"
          subtitle={`The cluster sends no algorithm reads for ${scope.subjectLabel}.`}
        />
      )
    }
    return (
      <EmptyState
        variant="gate"
        className="py-12"
        title="Readiness only"
        subtitle={`${scope.subjectLabel} publishes training readiness only.`}
      />
    )
  }

  return (
    <AlgorithmsView
      weeks={[]}
      categories={scope.encounterCatalog}
      onSelectCategory={onSelectAlgoCategory}
    />
  )
}

export interface TrainingDrillBodyProps {
  centerStack: CenterScreen[]
  center: CenterScreen
  subject: TreeSelection
  scope: SupervisorScope
  actions: SupervisorActions
  listError: string | null
  onSelectDrill: (selection: CoverageSelection) => void
  onOpenDrillRowMenu: (record: TaskRecord, rect: DOMRect) => void
}

export function TrainingDrillBody({
  centerStack,
  center,
  subject,
  scope,
  actions,
  listError,
  onSelectDrill,
  onOpenDrillRowMenu,
}: TrainingDrillBodyProps) {
  const areaScreen = centerStack.find(s => s.kind === 'area')
  const drillScreen = center.kind === 'drill' ? center : null

  if (areaScreen || drillScreen) {
    const areaTasks = areaScreen?.kind === 'area' ? scope.testableTaskMap.get(areaScreen.areaName) ?? [] : []
    return (
      <CoverageTasksView
        selection={drillScreen?.selection ?? null}
        onSelect={onSelectDrill}
        tasks={areaTasks}
        medics={scope.scopeMedics}
        testsForSoldier={scope.testsForSoldier}
        runCountsForSoldier={scope.runCountsForSoldier}
        onEvaluate={actions.handleEvaluateTask}
        onEvaluateAlgorithm={actions.handleEvaluateAlgorithm}
        onScheduleAlgorithm={actions.handleScheduleAlgorithm}
        onAssign={actions.handleAssign}
        completionsForSoldier={scope.completionsForSoldier}
        onOpenRecord={actions.handleOpenRecord}
        onOpenRecordMenu={onOpenDrillRowMenu}
        recordError={listError}
        preSelectedSoldier={subject.type === 'soldier' ? scope.scopeMedics[0] : undefined}
      />
    )
  }

  if (center.kind === 'algo-category') {
    return (
      <AlgorithmsView
        weeks={[]}
        categories={scope.encounterCatalog}
        category={center.category}
      />
    )
  }

  return null
}
