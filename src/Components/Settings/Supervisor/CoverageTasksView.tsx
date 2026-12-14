import { useEffect, useMemo, useState, useCallback } from 'react'
import { CalendarPlus, ChevronRight, ClipboardCheck, Lock } from 'lucide-react'
import { isIctlTaskTestable } from '../../../Utilities/ictlEvaluation'
import { ictlAdtmcAlgorithms } from '../../../Utilities/ictlAdtmc'
import { getAlgorithmStpTasks } from '../../../Utilities/algorithmStp'
import { isEvaluableTaskId } from '../../../Utilities/algorithmCompetency'
import {
  formatMedicName,
  getLatestTestByTask,
  buildAlgorithmCompetency,
  resolveIctlStatus,
  collectTaskRecords,
  algorithmRecordIds,
  isTrainingExempt,
  type TaskRecord,
} from './supervisorHelpers'
import { TaskRecords } from './TaskRecords'
import { FillBar } from '@/Components/primitives/FillBar'
import { TreeRow } from '@/Components/primitives/TreeRow'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import type { FlatTask } from './supervisorHelpers'
import type { ClinicMedic } from '../../../Types/SupervisorTestTypes'
import type { TrainingCompletionUI } from '../../../lib/trainingService'
import { ListGroupLabel } from '@/Components/primitives/Section'
import { AlgorithmComponentChart } from './AlgorithmComponentChart'
import { liftSnapshot, type LiftSnapshot } from '../../liftPress'

export type CoverageSelection =
  | { kind: 'ictl'; task: FlatTask }
  | { kind: 'algorithm'; algorithmId: string; algorithmName: string }

type CompetencyStatus = 'GO' | 'NO_GO' | 'UNTESTED'

const statusConfig: Partial<Record<CompetencyStatus, { label: string; className: string }>> = {
  GO: { label: 'GO', className: 'bg-themegreen/10 text-themegreen' },
  NO_GO: { label: 'NO GO', className: 'bg-themeredred/10 text-themeredred' },
}

interface CoverageTasksViewProps {
  tasks: FlatTask[]
  medics: ClinicMedic[]
  testsForSoldier: (userId: string) => TrainingCompletionUI[]
  runCountsForSoldier: (userId: string) => Map<string, number>
  onEvaluate?: (soldier: ClinicMedic, taskId: string, taskTitle: string) => void
  onEvaluateAlgorithm?: (soldier: ClinicMedic, algorithmId: string, algorithmName: string) => void
  onScheduleAlgorithm?: (soldier: ClinicMedic, algorithmId: string, algorithmName: string) => void
  onAssign: (soldier: ClinicMedic, taskId: string, taskTitle: string) => void
  preSelectedSoldier?: ClinicMedic
  onOpenIctl?: (stat: { title: string; label: string; percent: number; value: string } | null) => void
  selection?: CoverageSelection | null
  onSelect?: (selection: CoverageSelection) => void
  completionsForSoldier?: (userId: string) => TrainingCompletionUI[]
  onOpenRecord?: (record: TaskRecord) => void
  onOpenRecordMenu?: (record: TaskRecord, anchor: DOMRect) => void
  recordError?: string | null
}

export function CoverageTasksView({
  tasks,
  medics,
  testsForSoldier,
  runCountsForSoldier,
  onEvaluate,
  onEvaluateAlgorithm,
  onScheduleAlgorithm,
  onAssign,
  preSelectedSoldier,
  onOpenIctl,
  selection = null,
  onSelect,
  completionsForSoldier,
  onOpenRecord,
  onOpenRecordMenu,
  recordError,
}: CoverageTasksViewProps) {
  const [sheet, setSheet] = useState<({ soldier: ClinicMedic; task: FlatTask } & LiftSnapshot) | null>(null)
  const [algoSheet, setAlgoSheet] = useState<({ soldier: ClinicMedic } & LiftSnapshot) | null>(null)

  const openSheet = useCallback((soldier: ClinicMedic, task: FlatTask, el: HTMLElement) => {
    setSheet({ soldier, task, ...liftSnapshot(el) })
  }, [])

  const closeSheet = useCallback(() => setSheet(null), [])

  const sheetOptions = useMemo<ContextMenuItem[]>(() => {
    if (!sheet) return []
    const { soldier, task } = sheet
    return [
      ...(onEvaluate ? [{
        key: 'evaluate',
        label: 'Evaluate',
        icon: ClipboardCheck,
        onAction: () => onEvaluate(soldier, task.taskId, task.title),
      }] : []),
      {
        key: 'schedule',
        label: 'Schedule Training',
        icon: CalendarPlus,
        onAction: () => onAssign(soldier, task.taskId, task.title),
      },
    ]
  }, [sheet, onEvaluate, onAssign])

  const algoSheetOptions = useMemo<ContextMenuItem[]>(() => {
    if (!algoSheet || selection?.kind !== 'algorithm') return []
    const { algorithmId, algorithmName } = selection
    const { soldier } = algoSheet
    return [
      ...(onEvaluateAlgorithm ? [{
        key: 'evaluate',
        label: 'Evaluate',
        icon: ClipboardCheck,
        onAction: () => onEvaluateAlgorithm(soldier, algorithmId, algorithmName),
      }] : []),
      ...(onScheduleAlgorithm ? [{
        key: 'schedule',
        label: 'Schedule Training',
        icon: CalendarPlus,
        onAction: () => onScheduleAlgorithm(soldier, algorithmId, algorithmName),
      }] : []),
    ]
  }, [algoSheet, selection, onEvaluateAlgorithm, onScheduleAlgorithm])

  const medicState = useMemo(() => {
    return medics.map(m => {
      const own = testsForSoldier(m.id)
      const algorithms = buildAlgorithmCompetency(own, runCountsForSoldier(m.id))
      return {
        medic: m,
        exempt: isTrainingExempt(m),
        latestByTask: getLatestTestByTask(own),
        algorithmById: new Map(algorithms.map(a => [a.id, a])),
        trainedAlgorithmIds: new Set(
          algorithms.filter(a => a.status === 'trained').map(a => a.id),
        ),
      }
    })
  }, [medics, testsForSoldier, runCountsForSoldier])

  const statusFor = useCallback(
    (state: (typeof medicState)[number], taskId: string) =>
      resolveIctlStatus(taskId, state.latestByTask, state.trainedAlgorithmIds),
    [],
  )

  const taskCoverage = useMemo(() => {
    const rated = medicState.filter(s => !s.exempt)
    const coverage = new Map<string, { passed: number; total: number }>()
    for (const task of tasks) {
      let passed = 0
      for (const state of rated) {
        if (statusFor(state, task.taskId).status === 'GO') passed++
      }
      coverage.set(task.taskId, { passed, total: rated.length })
    }
    return coverage
  }, [tasks, medicState, statusFor])

  const soldierStatuses = useMemo(() => {
    if (selection?.kind !== 'ictl') return []
    const taskId = selection.task.taskId
    return medicState
      .map(state => ({ soldier: state.medic, exempt: state.exempt, ...statusFor(state, taskId) }))
      .sort((a, b) => {
        if (a.exempt !== b.exempt) return a.exempt ? 1 : -1
        const order: Record<CompetencyStatus, number> = { NO_GO: 0, UNTESTED: 1, GO: 2 }
        return order[a.status] - order[b.status]
      })
  }, [selection, medicState, statusFor])

  const algorithmStatuses = useMemo(() => {
    if (selection?.kind !== 'algorithm') return []
    const order: Record<string, number> = { untrained: 0, partial: 1, trained: 2 }
    return medicState
      .map(state => ({ soldier: state.medic, exempt: state.exempt, comp: state.algorithmById.get(selection.algorithmId) }))
      .sort((a, b) => {
        if (a.exempt !== b.exempt) return a.exempt ? 1 : -1
        return order[a.comp?.status ?? 'untrained'] - order[b.comp?.status ?? 'untrained']
      })
  }, [selection, medicState])

  const soldierComponents = useMemo(() => {
    if (!preSelectedSoldier || selection?.kind !== 'algorithm') return []
    const state = medicState.find(s => s.medic.id === preSelectedSoldier.id)
    return state?.algorithmById.get(selection.algorithmId)?.components ?? []
  }, [preSelectedSoldier, selection, medicState])

  const prereqGroups = useMemo(() => {
    const algos: { id: string; name: string }[] =
      selection?.kind === 'ictl' ? ictlAdtmcAlgorithms(selection.task.taskId)
      : selection?.kind === 'algorithm' ? [{ id: selection.algorithmId, name: selection.algorithmName }]
      : []
    return algos.map(algo => {
      const seen = new Map<string, { taskId: string; title: string }>()
      for (const node of getAlgorithmStpTasks(algo.id)) {
        if (!node.icon || seen.has(node.icon)) continue
        seen.set(node.icon, { taskId: node.icon, title: node.text ?? '' })
      }
      return {
        id: algo.id,
        name: algo.name,
        trainedCount: medicState.filter(s => s.trainedAlgorithmIds.has(algo.id)).length,
        tasks: [...seen.values()].map(t => ({
          ...t,
          evaluable: isEvaluableTaskId(t.taskId),
          passed: medicState.filter(s => s.latestByTask.get(t.taskId)?.result === 'GO').length,
        })),
      }
    })
  }, [selection, medicState])

  const openId =
    selection?.kind === 'ictl' ? selection.task.taskId
    : selection?.kind === 'algorithm' ? selection.algorithmId
    : null
  const openTitle =
    selection?.kind === 'ictl' ? selection.task.title
    : selection?.kind === 'algorithm' ? selection.algorithmName
    : ''
  const openPassed = useMemo(() => {
    if (selection?.kind === 'algorithm') {
      const algorithmId = selection.algorithmId
      return medicState.filter(s => s.trainedAlgorithmIds.has(algorithmId)).length
    }
    if (selection?.kind !== 'ictl') return -1
    const taskId = selection.task.taskId
    return taskCoverage.get(taskId)?.passed
      ?? medicState.filter(s => s.latestByTask.get(taskId)?.result === 'GO').length
  }, [selection, taskCoverage, medicState])
  const openTotal = openId ? medics.length : -1

  useEffect(() => {
    if (!openId || openPassed < 0) {
      onOpenIctl?.(null)
      return
    }
    onOpenIctl?.({
      title: openTitle,
      label: openId,
      percent: openTotal > 0 ? Math.round((openPassed / openTotal) * 100) : 0,
      value: `${openPassed}/${openTotal}`,
    })
    return () => onOpenIctl?.(null)
  }, [openId, openTitle, openPassed, openTotal, onOpenIctl])

  const records = useMemo<TaskRecord[]>(() => {
    if (!completionsForSoldier || !selection) return []
    const itemIds = selection.kind === 'ictl'
      ? new Set([selection.task.taskId])
      : algorithmRecordIds(selection.algorithmId)
    return collectTaskRecords(medics, itemIds, completionsForSoldier)
  }, [completionsForSoldier, selection, medics])

  const renderRecords = () => {
    if (!onOpenRecord || !completionsForSoldier) return null
    return (
      <TaskRecords
        records={records}
        onOpen={onOpenRecord}
        onOpenMenu={onOpenRecordMenu}
        error={recordError}
        hideSoldier={!!preSelectedSoldier}
        emptyLabel="No record yet."
      />
    )
  }

  const renderPrerequisites = () => {
    if (prereqGroups.length === 0) return null
    const onAlgorithm = selection?.kind === 'algorithm'
    const single = !!preSelectedSoldier
    return (
      <div className="pb-4">
        <ListGroupLabel>{onAlgorithm ? 'Prerequisite Tasks' : 'Algorithms'}</ListGroupLabel>
        <div>
          {prereqGroups.map((group, gi) => (
            <div key={group.id}>
              {!onAlgorithm && (
                <button
                  onClick={() => onSelect?.({
                    kind: 'algorithm',
                    algorithmId: group.id,
                    algorithmName: group.name,
                  })}
                  className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-all
                    hover:bg-themeblue2/5 active:scale-95
                    ${gi > 0 ? 'border-t border-tertiary/8' : ''}`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[10pt] text-primary truncate">{group.name}</p>
                    <p className="text-[9pt] text-tertiary font-mono whitespace-nowrap">
                      {group.id}
                    </p>
                  </div>
                  <span className={`text-[9pt] tabular-nums shrink-0 ${
                    single && group.trainedCount > 0 ? 'text-themegreen' : 'text-tertiary'
                  }`}>
                    {single
                      ? (group.trainedCount > 0 ? 'Trained' : 'Not trained')
                      : `${group.trainedCount}/${medics.length}`}
                  </span>
                  <ChevronRight size={16} className="text-tertiary shrink-0" />
                </button>
              )}

              {onAlgorithm && group.tasks.map((prereq, ti) => {
                const Row = prereq.evaluable ? 'button' : 'div'
                return (
                <Row
                  key={prereq.taskId}
                  onClick={prereq.evaluable ? () => onSelect?.({
                    kind: 'ictl',
                    task: {
                      taskId: prereq.taskId,
                      title: prereq.title,
                      levelIdx: 0,
                      levelName: '',
                      areaName: group.id,
                    },
                  }) : undefined}
                  className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-all
                    ${prereq.evaluable
                      ? 'hover:bg-themeblue2/5 active:scale-95'
                      : ''}
                    ${ti === 0 ? '' : 'border-t border-tertiary/8'}`}
                >
                  <div className="min-w-0 flex-1">
                    <p className={`text-[10pt] truncate ${prereq.evaluable ? 'text-primary' : 'text-tertiary'}`}>
                      {prereq.title}
                    </p>
                    <div className="flex items-center gap-2">
                      <p className="text-[9pt] text-tertiary font-mono whitespace-nowrap">
                        {prereq.taskId}
                      </p>
                      {!prereq.evaluable && (
                        <p className="text-[9pt] text-tertiary flex items-center gap-1">
                          <Lock size={9} /> Not testable
                        </p>
                      )}
                    </div>
                  </div>
                  {prereq.evaluable && (
                    <>
                      <span className={`text-[9pt] tabular-nums shrink-0 ${
                        single && prereq.passed > 0 ? 'text-themegreen' : 'text-tertiary'
                      }`}>
                        {single
                          ? (prereq.passed > 0 ? 'GO' : '—')
                          : `${prereq.passed}/${medics.length}`}
                      </span>
                      <ChevronRight size={16} className="text-tertiary shrink-0" />
                    </>
                  )}
                </Row>
                )
              })}
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (selection?.kind === 'ictl') {
    const { task } = selection
    const testable = isEvaluableTaskId(task.taskId)

    return (
      <div>
        {!preSelectedSoldier && soldierStatuses.length > 0 && (
          <div>
            {soldierStatuses.map(({ soldier, status, exempt }) => {
              const cfg = exempt ? null : statusConfig[status]
              const ratable = testable && !exempt
              const Row = ratable ? 'button' : 'div'
              return (
                <Row
                  key={soldier.id}
                  onClick={ratable ? (e: React.MouseEvent<HTMLElement>) => openSheet(soldier, task, e.currentTarget) : undefined}
                  className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-all
                    ${ratable ? 'hover:bg-themeblue2/5 active:scale-95' : ''}`}
                >
                  <span className="text-sm text-primary min-w-0 truncate flex-1">
                    {formatMedicName(soldier)}
                  </span>
                  {cfg && (
                    <span className={`text-[9pt] font-semibold px-2 py-0.5 rounded-full ${cfg.className}`}>
                      {cfg.label}
                    </span>
                  )}
                  {exempt && (
                    <span className="text-[9pt] text-tertiary shrink-0">Not rated</span>
                  )}
                  {ratable && (
                    <ChevronRight size={16} className="text-tertiary shrink-0" />
                  )}
                </Row>
              )
            })}
          </div>
        )}

        {renderRecords()}

        {renderPrerequisites()}

        {sheet && (
          <AnchoredMenu
            isOpen
            anchorRect={sheet.rect}
            row={<div dangerouslySetInnerHTML={{ __html: sheet.html }} />}
            layout="list"
            items={sheetOptions}
            onClose={closeSheet}
          />
        )}
      </div>
    )
  }

  if (selection?.kind === 'algorithm') {
    const actionable = !!onEvaluateAlgorithm || !!onScheduleAlgorithm
    const showChart = !!preSelectedSoldier && soldierComponents.length > 0

    return (
      <div>
        {showChart && <AlgorithmComponentChart components={soldierComponents} />}

        {!preSelectedSoldier && algorithmStatuses.length > 0 && (
          <div>
            {algorithmStatuses.map(({ soldier, comp, exempt }) => {
              const Row = actionable ? 'button' : 'div'
              return (
              <Row
                key={soldier.id}
                onClick={actionable ? (e: React.MouseEvent<HTMLElement>) => setAlgoSheet({ soldier, ...liftSnapshot(e.currentTarget) }) : undefined}
                className={`w-full flex items-center gap-3 px-4 py-3 text-left border-t border-tertiary/8 first:border-t-0
                  ${actionable ? 'transition-all hover:bg-themeblue2/5 active:scale-95' : ''}`}
              >
                <span className="text-sm text-primary min-w-0 truncate flex-1">
                  {formatMedicName(soldier)}
                </span>
                <span className="flex items-center gap-2 shrink-0 text-[9pt] tabular-nums">
                  {exempt && <span className="text-tertiary">Not rated</span>}
                  {!exempt && !showChart && comp?.components.map(c => (
                    <span
                      key={c.kind}
                      className={c.met ? 'text-themegreen' : 'text-tertiary'}
                      title={c.label}
                    >
                      {c.label} {c.validated}/{c.total}
                    </span>
                  ))}
                </span>
                {actionable && <ChevronRight size={16} className="text-tertiary shrink-0" />}
              </Row>
              )
            })}
          </div>
        )}

        {renderRecords()}

        {renderPrerequisites()}

        {algoSheet && (
          <AnchoredMenu
            isOpen
            anchorRect={algoSheet.rect}
            row={<div dangerouslySetInnerHTML={{ __html: algoSheet.html }} />}
            layout="list"
            items={algoSheetOptions}
            onClose={() => setAlgoSheet(null)}
          />
        )}
      </div>
    )
  }

  if (preSelectedSoldier) {
    return (
      <div>
        {tasks.map(task => {
          const testable = isIctlTaskTestable(task.taskId)
          return (
            <TreeRow
              key={task.taskId}
              title={task.title}
              sub={[task.taskId, !testable && 'Not testable']}
              onTap={testable ? () => onSelect?.({ kind: 'ictl', task }) : undefined}
            />
          )
        })}
      </div>
    )
  }

  return (
    <div>
      {tasks.map((task) => {
        const testable = isIctlTaskTestable(task.taskId)
        const cov = taskCoverage.get(task.taskId)
        return (
          <TreeRow
            key={task.taskId}
            title={task.title}
            sub={[task.taskId, !testable && 'Not testable']}
            onTap={testable ? () => onSelect?.({ kind: 'ictl', task }) : undefined}
            trailing={testable && cov
              ? (
                <FillBar
                  percent={cov.total > 0 ? Math.round((cov.passed / cov.total) * 100) : 0}
                  value={`${cov.passed} / ${cov.total}`}
                  valueWidth="w-14"
                  className="w-28 shrink-0"
                />
              )
              : undefined}
          />
        )
      })}
    </div>
  )
}
