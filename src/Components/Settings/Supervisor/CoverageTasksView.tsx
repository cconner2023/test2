import { useEffect, useMemo, useRef, useState, useCallback, type ReactNode } from 'react'
import { ChevronDown, Users } from 'lucide-react'
import { isIctlTaskTestable } from '../../../Utilities/ictlEvaluation'
import { ictlAdtmcAlgorithms } from '../../../Utilities/ictlAdtmc'
import { getAlgorithmStpTasks } from '../../../Utilities/algorithmStp'
import { isEvaluableTaskId } from '../../../Utilities/algorithmCompetency'
import {
  formatMedicName,
  getLatestTestByTask,
  buildAlgorithmCompetency,
  resolveIctlStatus,
  isTrainingExempt,
} from './supervisorHelpers'
import { FillBar } from '@/Components/primitives/FillBar'
import { TreeRow } from '@/Components/primitives/TreeRow'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { INSET, useRowDensity } from '@/Components/primitives/rowDensity'
import type { ContextMenuItem, SearchLevelSpec } from '@/Components/primitives/ContextMenu'
import type { FlatTask } from './supervisorHelpers'
import type { ClinicMedic } from '../../../Types/SupervisorTestTypes'
import type { TrainingCompletionUI } from '../../../lib/trainingService'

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
  preSelectedSoldier?: ClinicMedic
  onSelectSoldier?: (soldierId: string | null) => void
  soldierActions?: ContextMenuItem[]
  onOpenIctl?: (stat: { title: string; label: string; percent: number; value: string } | null) => void
  selection?: CoverageSelection | null
  onSelect?: (selection: CoverageSelection) => void
}

function PickerRow({ label, value, sub, trailing, search, menu }: {
  label: string
  value?: string
  sub?: string
  trailing?: ReactNode
  search?: SearchLevelSpec
  menu?: ContextMenuItem[]
}) {
  const [open, setOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const { insetL, trailingInset } = useRowDensity()
  const tappable = !!search || !!menu?.length
  return (
    <div className="border-b border-primary/6 last:border-b-0">
      <button
        ref={triggerRef}
        type="button"
        disabled={!tappable}
        onClick={() => (search ? setOpen(true) : setMenuOpen(true))}
        aria-haspopup={search ? 'listbox' : 'menu'}
        aria-expanded={open || menuOpen}
        className={`w-full ${insetL} ${trailingInset} py-3 text-left text-base md:text-sm flex items-center gap-3 transition-colors ${tappable ? 'hover:bg-themeblue2/5' : ''}`}
      >
        <span className="min-w-0 flex-1">
          <span className={`block truncate ${value ? 'text-primary' : 'text-tertiary'}`}>{value ?? label}</span>
          {sub && <span className="block truncate text-[9pt] text-tertiary">{sub}</span>}
        </span>
        {trailing}
        {tappable && <ChevronDown size={16} className="shrink-0 text-tertiary" />}
      </button>
      {search && (
        <AnchoredMenu
          isOpen={open}
          anchorRect={null}
          anchorRef={triggerRef}
          layout="list"
          items={[]}
          rootSearch={menu ? { ...search, onPick: row => { search.onPick?.(row); setMenuOpen(true) } } : search}
          onClose={() => setOpen(false)}
        />
      )}
      {menu && (
        <AnchoredMenu
          isOpen={menuOpen && menu.length > 0}
          anchorRect={null}
          anchorRef={triggerRef}
          layout="list"
          header={value ?? label}
          items={menu}
          onClose={() => setMenuOpen(false)}
        />
      )}
    </div>
  )
}

const matches = (text: string, filter: string) => text.toLowerCase().includes(filter.trim().toLowerCase())

export function CoverageTasksView({
  tasks,
  medics,
  testsForSoldier,
  runCountsForSoldier,
  preSelectedSoldier,
  onSelectSoldier,
  soldierActions = [],
  onOpenIctl,
  selection = null,
  onSelect,
}: CoverageTasksViewProps) {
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

  const countedState = useMemo(
    () => medicState.filter(s => preSelectedSoldier ? s.medic.id === preSelectedSoldier.id : !s.exempt),
    [medicState, preSelectedSoldier],
  )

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
      .filter(state => !state.exempt)
      .map(state => ({ soldier: state.medic, ...statusFor(state, taskId) }))
      .sort((a, b) => {
        const order: Record<CompetencyStatus, number> = { NO_GO: 0, UNTESTED: 1, GO: 2 }
        return order[a.status] - order[b.status]
      })
  }, [selection, medicState, statusFor])

  const algorithmStatuses = useMemo(() => {
    if (selection?.kind !== 'algorithm') return []
    const order: Record<string, number> = { untrained: 0, partial: 1, trained: 2 }
    return medicState
      .filter(state => !state.exempt)
      .map(state => ({ soldier: state.medic, comp: state.algorithmById.get(selection.algorithmId) }))
      .sort((a, b) => {
        return order[a.comp?.status ?? 'untrained'] - order[b.comp?.status ?? 'untrained']
      })
  }, [selection, medicState])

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
        trainedCount: countedState.filter(s => s.trainedAlgorithmIds.has(algo.id)).length,
        tasks: [...seen.values()].map(t => ({
          ...t,
          evaluable: isEvaluableTaskId(t.taskId),
          passed: countedState.filter(s => s.latestByTask.get(t.taskId)?.result === 'GO').length,
        })),
      }
    })
  }, [selection, countedState])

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
      return countedState.filter(s => s.trainedAlgorithmIds.has(algorithmId)).length
    }
    if (selection?.kind !== 'ictl') return -1
    const taskId = selection.task.taskId
    return countedState.filter(s => statusFor(s, taskId).status === 'GO').length
  }, [selection, countedState, statusFor])
  const openTotal = openId ? countedState.length : -1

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

  const personnelRows = selection?.kind === 'algorithm'
    ? algorithmStatuses.map(({ soldier, comp }) => ({
        id: soldier.id,
        label: formatMedicName(soldier),
        sub: comp?.components.map(k => `${k.label} ${k.validated}/${k.total}`).join(' · '),
      }))
    : soldierStatuses.map(({ soldier, status }) => ({
        id: soldier.id,
        label: formatMedicName(soldier),
        sub: statusConfig[status]?.label ?? 'Untested',
      }))

  const renderPersonPicker = () => {
    if (personnelRows.length === 0 && !preSelectedSoldier) {
      return <p className={`${INSET} py-4 text-[10pt] text-tertiary`}>No rated personnel.</p>
    }
    const pickedId = preSelectedSoldier?.id ?? null
    const pickedStatus = soldierStatuses.find(s => s.soldier.id === pickedId)?.status
    const cfg = pickedStatus ? statusConfig[pickedStatus] : undefined
    const badge = cfg ? (
      <span className={`text-[9pt] font-semibold px-2 py-0.5 rounded-full shrink-0 ${cfg.className}`}>
        {cfg.label}
      </span>
    ) : pickedStatus ? (
      <span className="text-[9pt] text-tertiary shrink-0">Untested</span>
    ) : undefined
    return (
      <PickerRow
        label="Personnel"
        value={preSelectedSoldier ? formatMedicName(preSelectedSoldier) : undefined}
        sub={selection?.kind === 'algorithm' ? personnelRows.find(r => r.id === pickedId)?.sub : undefined}
        trailing={badge}
        menu={soldierActions}
        search={onSelectSoldier && {
          title: 'Personnel',
          placeholder: 'Search personnel',
          emptyText: 'No rated soldier matches',
          rowVariant: 'personnel',
          rows: f => personnelRows
            .filter(r => matches(r.label, f))
            .map(r => ({ ...r, selected: r.id === pickedId })),
          onPick: row => onSelectSoldier(row.id),
          actions: () => pickedId
            ? [{ key: 'all', label: 'All personnel', icon: Users, onAction: () => onSelectSoldier(null) }]
            : [],
        }}
      />
    )
  }

  const renderPrerequisitePicker = () => {
    if (!onSelect) return null
    const single = !!preSelectedSoldier
    const onAlgorithm = selection?.kind === 'algorithm'
    const rows: { id: string; label: string; sub: string; target: CoverageSelection }[] = onAlgorithm
      ? prereqGroups.flatMap(group => group.tasks.filter(p => p.evaluable).map(p => ({
          id: p.taskId,
          label: p.title,
          sub: `${p.taskId} · ${single ? (p.passed > 0 ? 'GO' : 'No GO on record') : `${p.passed}/${countedState.length}`}`,
          target: {
            kind: 'ictl' as const,
            task: { taskId: p.taskId, title: p.title, levelIdx: 0, levelName: '', areaName: group.id },
          },
        })))
      : prereqGroups.map(group => ({
          id: group.id,
          label: group.name,
          sub: `${group.id} · ${single ? (group.trainedCount > 0 ? 'Trained' : 'Not trained') : `${group.trainedCount}/${countedState.length}`}`,
          target: { kind: 'algorithm' as const, algorithmId: group.id, algorithmName: group.name },
        }))
    if (rows.length === 0) return null
    const label = onAlgorithm ? 'Prerequisite tasks' : 'Algorithms'
    return (
      <PickerRow
        label={label}
        trailing={<span className="text-[9pt] text-tertiary tabular-nums shrink-0">{rows.length}</span>}
        search={{
          title: label,
          placeholder: onAlgorithm ? 'Search tasks' : 'Search algorithms',
          emptyText: onAlgorithm ? 'No task matches' : 'No algorithm matches',
          rows: f => rows
            .filter(r => matches(`${r.label} ${r.id}`, f))
            .map(({ id, label: name, sub }) => ({ id, label: name, sub })),
          onPick: row => {
            const hit = rows.find(r => r.id === row.id)
            if (hit) onSelect(hit.target)
          },
        }}
      />
    )
  }

  if (selection) {
    return (
      <div>
        {renderPrerequisitePicker()}
        {renderPersonPicker()}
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
