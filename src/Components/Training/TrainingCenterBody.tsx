import { TrainingView } from '../Settings/Supervisor/TrainingView'
import { AlgorithmsView } from '../Settings/Supervisor/AlgorithmsView'
import { CertsView } from '../Settings/Supervisor/CertsView'
import { CoverageTasksView, type CoverageSelection } from '../Settings/Supervisor/CoverageTasksView'
import { collectCertHolders, type CertTitleRow, type TaskRecord } from '../Settings/Supervisor/supervisorHelpers'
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
  onSelectCertTitle: (row: CertTitleRow) => void
  onAddCert: () => void
}

export function TrainingStopList({
  stop,
  subject,
  scope,
  onSelectCategory,
  onSelectAlgoCategory,
  onSelectCertTitle,
  onAddCert,
}: TrainingStopListProps) {
  if (stop === 'trn') {
    if (scope.isChildScope) {
      if (!scope.childTraining) {
        return (
          <p className="text-sm text-tertiary text-center py-12">
            {scope.subjectLabel} has not published training detail yet.
          </p>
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
    return (
      <p className="text-sm text-tertiary text-center py-12">
        {scope.subjectLabel} publishes training readiness only.
      </p>
    )
  }

  if (stop === 'alg') {
    return (
      <AlgorithmsView
        weeks={[]}
        categories={scope.encounterCatalog}
        onSelectCategory={onSelectAlgoCategory}
      />
    )
  }

  return (
    <CertsView
      rows={scope.certRows}
      holders={[]}
      onSelectTitle={onSelectCertTitle}
      onAddCert={subject.type === 'soldier' ? onAddCert : undefined}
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

  if (center.kind === 'cert') {
    return (
      <CertsView
        rows={scope.certRows}
        holders={collectCertHolders(scope.scopeMedics, scope.scopeCerts, center.certKey)}
        title={center.title}
        onOpenCert={actions.handleOpenCert}
      />
    )
  }

  return null
}
