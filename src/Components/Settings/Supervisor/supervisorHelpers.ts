import type { ClinicMedic } from '../../../Types/SupervisorTestTypes'
import type { TaskRow } from '@/lib/stpTasks'
import { getTaskData, isTaskTestable } from '../../../Data/TrainingData'
import { ictlAreas, isIctlTaskTestable, skillLevelForRank, ICTL_LEVEL_NAME } from '../../../Utilities/ictlEvaluation'
import { ictlTaskSkillLevel } from '../../../Data/ICTL'
import { ictlAdtmcAlgorithms, ictlAdtmcCategories, hasAdtmcCriteria } from '../../../Utilities/ictlAdtmc'
import type { TrainingCompletionUI } from '../../../lib/trainingService'
import {
  listAllAlgorithms,
  buildAlgorithmCategoryMap,
  ALGO_RUN_TARGET,
} from '../../../Utilities/algorithmStp'
import type { AuditEvent } from '../../../lib/auditTypes'
import {
  ALGO_SYNTH_DIMS,
  algoDimKey,
  algoDimLabel,
  parseAlgoDimKey,
  getEvaluableTaskData,
  synthesizeAlgoTaskData,
  type AlgoSynthDim,
} from '../../../Utilities/algorithmCompetency'

export interface EncounterAlgorithmRollup {
  id: string
  name: string
  count: number
  today: number
}

export interface EncounterCategoryRollup {
  category: string
  count: number
  today: number
  algorithms: EncounterAlgorithmRollup[]
}

export interface EncounterRollup {
  categories: EncounterCategoryRollup[]
  total: number
  totalToday: number
}

function startOfLocalDay(): number {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export function rollupEncounterReads(
  events: AuditEvent[],
  soldierIds: Set<string> | null,
): EncounterRollup {
  const catMap = buildAlgorithmCategoryMap()
  const nameMap = new Map(listAllAlgorithms().map(a => [a.id, a.name]))
  const dayStart = startOfLocalDay()
  const byCat = new Map<string, EncounterCategoryRollup>()
  const byAlgo = new Map<string, EncounterAlgorithmRollup>()
  let total = 0
  let totalToday = 0

  for (const e of events) {
    if (e.eventType !== 'read.recorded') continue
    if (soldierIds && !soldierIds.has(e.subjectId)) continue
    const item = e.payload?.training_item_id as string | undefined
    if (!item) continue
    const category = catMap.get(item)
    if (!category) continue
    const isToday = new Date(e.occurredAt).getTime() >= dayStart
    const row = byCat.get(category) ?? { category, count: 0, today: 0, algorithms: [] }
    row.count += 1
    if (isToday) row.today += 1
    byCat.set(category, row)

    const algoKey = `${category}\u0000${item}`
    const algo = byAlgo.get(algoKey)
      ?? { id: item, name: nameMap.get(item) ?? item, count: 0, today: 0 }
    algo.count += 1
    if (isToday) algo.today += 1
    if (!byAlgo.has(algoKey)) {
      byAlgo.set(algoKey, algo)
      row.algorithms.push(algo)
    }

    total += 1
    if (isToday) totalToday += 1
  }

  const categories = [...byCat.values()].sort(
    (a, b) => b.count - a.count || a.category.localeCompare(b.category),
  )
  for (const c of categories) {
    c.algorithms.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  }
  return { categories, total, totalToday }
}

export function rollupEncounterActivity(
  events: AuditEvent[],
  soldierIds: Set<string> | null,
  weeks = 12,
): TrainingActivityWeek[] {
  const catMap = buildAlgorithmCategoryMap()
  const thisWeek = startOfLocalWeek(Date.now())
  const buckets: TrainingActivityWeek[] = []
  const byStart = new Map<number, TrainingActivityWeek>()

  for (let i = weeks - 1; i >= 0; i--) {
    const d = new Date(thisWeek)
    d.setDate(d.getDate() - i * 7)
    const bucket: TrainingActivityWeek = { start: d.getTime(), evaluated: 0, ran: 0 }
    buckets.push(bucket)
    byStart.set(bucket.start, bucket)
  }

  for (const e of events) {
    if (e.eventType !== 'read.recorded') continue
    if (soldierIds && !soldierIds.has(e.subjectId)) continue
    const item = e.payload?.training_item_id as string | undefined
    if (!item || !catMap.has(item)) continue
    const bucket = byStart.get(startOfLocalWeek(new Date(e.occurredAt).getTime()))
    if (bucket) bucket.ran++
  }

  return buckets
}

export interface TrainingActivityWeek {
  start: number
  evaluated: number
  ran: number
}

function startOfLocalWeek(ms: number): number {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - d.getDay())
  return d.getTime()
}

export function endOfLocalWeek(start: number): number {
  const d = new Date(start)
  d.setDate(d.getDate() + 7)
  return d.getTime()
}

export function weekAxisLabel(start: number): string {
  const d = new Date(start)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

export function weekStartLabel(start: number): string {
  const d = new Date(start)
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
  })
}

export function rollupTrainingActivity(
  events: AuditEvent[],
  soldierIds: Set<string> | null,
  weeks = 12,
): TrainingActivityWeek[] {
  const thisWeek = startOfLocalWeek(Date.now())
  const buckets: TrainingActivityWeek[] = []
  const byStart = new Map<number, TrainingActivityWeek>()

  for (let i = weeks - 1; i >= 0; i--) {
    const d = new Date(thisWeek)
    d.setDate(d.getDate() - i * 7)
    const start = d.getTime()
    const bucket: TrainingActivityWeek = { start, evaluated: 0, ran: 0 }
    buckets.push(bucket)
    byStart.set(start, bucket)
  }

  for (const e of events) {
    if (e.eventType !== 'test.graded' && e.eventType !== 'read.recorded') continue
    if (soldierIds && !soldierIds.has(e.subjectId)) continue
    const bucket = byStart.get(startOfLocalWeek(new Date(e.occurredAt).getTime()))
    if (!bucket) continue
    if (e.eventType === 'test.graded') bucket.evaluated++
    else bucket.ran++
  }

  return buckets
}

export type AlgorithmCompetencyLevel = 'trained' | 'partial' | 'untrained'

export type AlgorithmComponentKind = 'runs' | 'assessed' | 'subtaskings'

export interface AlgorithmComponentScore {
  kind: AlgorithmComponentKind
  label: string
  validated: number
  total: number
  met: boolean
  graded: boolean
  items?: AlgorithmComponentItem[]
}

export interface AlgorithmComponentItem {
  id: string
  title: string
  met: boolean
}

export interface AlgorithmCompetency {
  id: string
  name: string
  pct: number
  status: AlgorithmCompetencyLevel
  components: AlgorithmComponentScore[]
  runCount: number
}

function synthValidated(latest: TrainingCompletionUI | undefined, total: number): number {
  if (!latest) return 0
  if (latest.stepResults && latest.stepResults.length) {
    return latest.stepResults.filter((s) => s.result === 'GO').length
  }
  return latest.result === 'GO' ? total : 0
}

export function buildAlgorithmCompetency(
  tests: TrainingCompletionUI[],
  runCounts: Map<string, number>,
): AlgorithmCompetency[] {
  const latestByTask = getLatestTestByTask(tests)

  const rows = listAllAlgorithms().map((a): AlgorithmCompetency => {
    const components: AlgorithmComponentScore[] = []

    const runCount = runCounts.get(a.id) ?? 0
    components.push({
      kind: 'runs',
      label: 'Logged',
      validated: Math.min(runCount, ALGO_RUN_TARGET),
      total: ALGO_RUN_TARGET,
      met: runCount >= ALGO_RUN_TARGET,
      graded: runCount > 0,
    })

    for (const dim of ALGO_SYNTH_DIMS) {
      const data = synthesizeAlgoTaskData(a.id, dim)
      if (!data) continue
      const total = data.gradedSteps?.length ?? 0
      const validated = synthValidated(latestByTask.get(algoDimKey(a.id, dim)), total)
      components.push({
        kind: 'assessed',
        label: 'Assessed',
        validated,
        total,
        met: total > 0 && validated >= total,
        graded: latestByTask.has(algoDimKey(a.id, dim)),
      })
    }

    const stpKeys = a.taskNumbers.filter(isTaskTestable)
    if (stpKeys.length > 0) {
      const items: AlgorithmComponentItem[] = stpKeys.map((tn) => ({
        id: tn,
        title: getTaskData(tn)?.title ?? tn,
        met: latestByTask.get(tn)?.result === 'GO',
      }))
      const validated = items.filter((i) => i.met).length
      components.push({
        kind: 'subtaskings',
        label: 'Prerequisites',
        validated,
        total: stpKeys.length,
        met: validated >= stpKeys.length,
        graded: stpKeys.some((tn) => latestByTask.has(tn)),
        items,
      })
    }

    const totalItems = components.reduce((s, c) => s + c.total, 0)
    const validItems = components.reduce((s, c) => s + c.validated, 0)
    const pct = totalItems ? Math.round((validItems / totalItems) * 100) : 0
    const status: AlgorithmCompetencyLevel =
      components.every((c) => c.met) ? 'trained' : validItems > 0 ? 'partial' : 'untrained'

    return { id: a.id, name: a.name, pct, status, components, runCount }
  })

  const order: Record<AlgorithmCompetencyLevel, number> = { untrained: 0, partial: 1, trained: 2 }
  return rows.sort(
    (a, b) => order[a.status] - order[b.status] || b.pct - a.pct || a.name.localeCompare(b.name),
  )
}

export const HQ_SUB_CLUSTER_ID = '__hq__'

export function medicsInSubCluster(
  medics: ClinicMedic[],
  subClusterId: string,
  knownIds: Set<string>,
): ClinicMedic[] {
  if (subClusterId === HQ_SUB_CLUSTER_ID) {
    return medics.filter(m => !m.subClusterId || !knownIds.has(m.subClusterId))
  }
  return medics.filter(m => m.subClusterId === subClusterId)
}

export function formatMedicName(medic: ClinicMedic): string {
  const parts: string[] = []
  if (medic.rank) parts.push(medic.rank)
  if (medic.lastName) {
    let name = medic.lastName
    if (medic.firstName) name += ', ' + medic.firstName.charAt(0) + '.'
    if (medic.middleInitial) name += medic.middleInitial + '.'
    parts.push(name)
  }
  return parts.join(' ') || 'Unknown'
}

export function clinicMemberName(m: {
  id: string
  first_name?: string | null
  last_name?: string | null
  middle_initial?: string | null
  rank?: string | null
  credential?: string | null
  avatar_id?: string | null
  email?: string | null
}): string {
  if (!m.first_name && !m.last_name) return m.email || 'Unknown'
  return formatMedicName({
    id: m.id,
    firstName: m.first_name ?? undefined,
    lastName: m.last_name ?? undefined,
    middleInitial: m.middle_initial ?? undefined,
    rank: m.rank ?? undefined,
    credential: m.credential ?? undefined,
    avatarId: m.avatar_id ?? undefined,
  } as ClinicMedic)
}

export type FlatTask = TaskRow

export function buildTestableTasksByCategory(): Map<string, FlatTask[]> {
  const grouped = new Map<string, FlatTask[]>()

  for (const area of ictlAreas()) {
    const seen = new Set<string>()
    const tasks: FlatTask[] = []
    for (const task of area.tasks) {
      if (seen.has(task.id)) continue
      seen.add(task.id)
      tasks.push({
        taskId: task.id,
        title: task.title,
        levelIdx: 0,
        levelName: ICTL_LEVEL_NAME,
        areaName: area.name,
      })
    }
    grouped.set(area.name, tasks)
  }

  return grouped
}

export type CompetencyStatus = 'GO' | 'NO_GO' | 'UNTESTED'

export interface AdtmcCriteria {
  categories: string[]
  algorithms: { id: string; name: string; category: string; trained: boolean }[]
  complete: number
  total: number
  met: boolean
}

export interface TaskCompetency {
  taskId: string
  title: string
  status: CompetencyStatus
  adtmc?: AdtmcCriteria
  metByAdtmc?: boolean
}

export interface SubjectAreaCompetency {
  areaName: string
  tested: number
  passed: number
  total: number
  tasks: TaskCompetency[]
  status: CompetencyStatus
}

export interface SoldierCompetency {
  soldierId: string
  areas: SubjectAreaCompetency[]
  overallPassed: number
  overallTested: number
  overallTotal: number
  exempt?: boolean
}

export function isTrainingExempt(medic: { roles?: string[] | null }): boolean {
  return (medic.roles ?? []).includes('provider')
}

export interface TeamMetrics {
  totalMedics: number
  ratedMedics: number
  teamReadinessPercent: number
  soldierReadiness: SoldierReadinessEntry[]
  subjectAreaGaps: SubjectAreaGap[]
}

export interface SoldierReadinessEntry {
  soldierId: string
  readinessPercent: number
  overdueCount: number
  exempt?: boolean
}

export interface SubjectAreaGap {
  areaName: string
  coveragePercent: number
  deficientSoldierIds: string[]
}

export function buildTestableTaskMap(): Map<string, FlatTask[]> {
  const all = buildTestableTasksByCategory()
  const filtered = new Map<string, FlatTask[]>()
  for (const [area, tasks] of all) {
    const testable = tasks.filter(t => isIctlTaskTestable(t.taskId))
    if (testable.length > 0) {
      filtered.set(area, testable)
    }
  }
  return filtered
}

export function getLatestTestByTask(
  tests: TrainingCompletionUI[]
): Map<string, TrainingCompletionUI> {
  const map = new Map<string, TrainingCompletionUI>()
  for (const t of tests) {
    if (t.completionType !== 'test') continue
    const existing = map.get(t.trainingItemId)
    if (!existing || t.updatedAt > existing.updatedAt) {
      map.set(t.trainingItemId, t)
    }
  }
  return map
}

export interface TaskRecord {
  completion: TrainingCompletionUI
  soldier: ClinicMedic
}

function recordSort(a: TaskRecord, b: TaskRecord): number {
  const openA = a.completion.completionType === 'assignment' && !a.completion.completedAt
  const openB = b.completion.completionType === 'assignment' && !b.completion.completedAt
  if (openA !== openB) return openA ? -1 : 1
  return b.completion.updatedAt.localeCompare(a.completion.updatedAt)
}

export function collectTaskRecords(
  medics: ClinicMedic[],
  includesItem: (itemId: string) => boolean,
  completionsFor: (userId: string) => TrainingCompletionUI[],
): TaskRecord[] {
  const out: TaskRecord[] = []
  for (const soldier of medics) {
    for (const completion of completionsFor(soldier.id)) {
      if (includesItem(completion.trainingItemId)) out.push({ completion, soldier })
    }
  }
  return out.sort(recordSort)
}

export function collectWeekRecords(
  medics: ClinicMedic[],
  completionsFor: (userId: string) => TrainingCompletionUI[],
  weekStart: number,
): TaskRecord[] {
  const end = endOfLocalWeek(weekStart)
  const out: TaskRecord[] = []
  for (const soldier of medics) {
    for (const completion of completionsFor(soldier.id)) {
      const at = new Date(completion.updatedAt).getTime()
      if (at >= weekStart && at < end) out.push({ completion, soldier })
    }
  }
  return out.sort(recordSort)
}

const ALL_ALGO_DIMS: readonly AlgoSynthDim[] = ['run', 'redflags', 'ddx']

export function algorithmRecordIds(algorithmId: string): Set<string> {
  return new Set([algorithmId, ...ALL_ALGO_DIMS.map(d => algoDimKey(algorithmId, d))])
}

export function recordItemLabel(trainingItemId: string): string {
  const synth = parseAlgoDimKey(trainingItemId)
  if (synth) return `${synth.algorithmId} · ${algoDimLabel(synth.dim)}`
  return getEvaluableTaskData(trainingItemId)?.title ?? trainingItemId
}

export function buildAdtmcCriteria(
  taskId: string,
  trainedAlgorithmIds: Set<string>,
): AdtmcCriteria | undefined {
  if (!hasAdtmcCriteria(taskId)) return undefined
  const algorithms = ictlAdtmcAlgorithms(taskId).map(a => ({
    id: a.id,
    name: a.name,
    category: a.category,
    trained: trainedAlgorithmIds.has(a.id),
  }))
  const complete = algorithms.filter(a => a.trained).length
  return {
    categories: ictlAdtmcCategories(taskId),
    algorithms,
    complete,
    total: algorithms.length,
    met: algorithms.length > 0 && complete === algorithms.length,
  }
}

export function resolveIctlStatus(
  taskId: string,
  latestByTask: Map<string, TrainingCompletionUI>,
  trainedAlgorithmIds: Set<string>,
): { status: CompetencyStatus; adtmc?: AdtmcCriteria; metByAdtmc: boolean } {
  const adtmc = buildAdtmcCriteria(taskId, trainedAlgorithmIds)
  if (adtmc?.met) return { status: 'GO', adtmc, metByAdtmc: true }
  const latest = latestByTask.get(taskId)
  if (!latest) return { status: 'UNTESTED', adtmc, metByAdtmc: false }
  return { status: latest.result === 'GO' ? 'GO' : 'NO_GO', adtmc, metByAdtmc: false }
}

export function buildSoldierCompetency(
  soldierId: string,
  soldierTests: TrainingCompletionUI[],
  testableTaskMap: Map<string, FlatTask[]>,
  trainedAlgorithmIds: Set<string> = new Set(),
  skillLevel = 1,
): SoldierCompetency {
  const latestByTask = getLatestTestByTask(soldierTests)
  const areas: SubjectAreaCompetency[] = []
  let overallPassed = 0
  let overallTested = 0
  let overallTotal = 0

  for (const [areaName, areaTasks] of testableTaskMap) {
    const tasks = areaTasks.filter(t => ictlTaskSkillLevel(t.taskId) <= skillLevel)
    if (tasks.length === 0) continue

    let areaTested = 0
    let areaPassed = 0
    const taskStatuses: TaskCompetency[] = []

    for (const task of tasks) {
      const { status, adtmc, metByAdtmc } = resolveIctlStatus(
        task.taskId,
        latestByTask,
        trainedAlgorithmIds,
      )

      if (status !== 'UNTESTED') areaTested++
      if (status === 'GO') areaPassed++

      taskStatuses.push({
        taskId: task.taskId,
        title: task.title,
        status,
        ...(adtmc ? { adtmc } : {}),
        ...(metByAdtmc ? { metByAdtmc } : {}),
      })
    }

    const areaStatus: CompetencyStatus =
      areaTested === 0 ? 'UNTESTED' :
      areaPassed === tasks.length ? 'GO' : 'NO_GO'

    areas.push({
      areaName,
      tested: areaTested,
      passed: areaPassed,
      total: tasks.length,
      tasks: taskStatuses,
      status: areaStatus,
    })

    overallPassed += areaPassed
    overallTested += areaTested
    overallTotal += tasks.length
  }

  return { soldierId, areas, overallPassed, overallTested, overallTotal }
}

export function buildCompetencyMatrix(
  medics: ClinicMedic[],
  tests: TrainingCompletionUI[],
  testableTaskMap: Map<string, FlatTask[]>,
  runCountsFor?: (userId: string) => Map<string, number>,
): SoldierCompetency[] {
  const testsByUser = new Map<string, TrainingCompletionUI[]>()
  for (const t of tests) {
    if (t.completionType !== 'test') continue
    const arr = testsByUser.get(t.userId) ?? []
    arr.push(t)
    testsByUser.set(t.userId, arr)
  }

  return medics.map(m => {
    const own = testsByUser.get(m.id) ?? []
    const trained = runCountsFor
      ? new Set(
          buildAlgorithmCompetency(own, runCountsFor(m.id))
            .filter(a => a.status === 'trained')
            .map(a => a.id),
        )
      : new Set<string>()
    const comp = buildSoldierCompetency(m.id, own, testableTaskMap, trained, skillLevelForRank(m.rank))
    return isTrainingExempt(m) ? { ...comp, exempt: true } : comp
  })
}

export interface IctlCategoryRow {
  areaName: string
  passed: number
  total: number
  pct: number
}

export function buildIctlCategoryRows(
  matrix: SoldierCompetency[],
  testableTaskMap: Map<string, FlatTask[]>,
): IctlCategoryRow[] {
  const rows: IctlCategoryRow[] = []
  const rated = matrix.filter(s => !s.exempt)
  for (const [areaName, tasks] of testableTaskMap) {
    if (tasks.length === 0) continue
    let passed = 0
    let total = 0
    for (const sc of rated) {
      const area = sc.areas.find(a => a.areaName === areaName)
      if (!area) continue
      passed += area.passed
      total += area.total
    }
    if (total === 0) continue
    rows.push({
      areaName,
      passed,
      total,
      pct: total > 0 ? Math.round((passed / total) * 100) : 0,
    })
  }
  return rows
}

export function computeTeamMetrics(
  medics: ClinicMedic[],
  tests: TrainingCompletionUI[],
  testableTaskMap: Map<string, FlatTask[]>,
  overdueItemsFn: (userId: string) => { failedTests: TrainingCompletionUI[] },
  runCountsFor: (userId: string) => Map<string, number>,
  prebuiltMatrix?: SoldierCompetency[],
): TeamMetrics {
  const matrix = prebuiltMatrix ?? buildCompetencyMatrix(medics, tests, testableTaskMap, runCountsFor)
  const rated = medics.filter(m => !isTrainingExempt(m))
  const ratedMatrix = matrix.filter(s => !s.exempt)
  const soldierReadiness: SoldierReadinessEntry[] = medics.map(m => {
    const sc = matrix.find(s => s.soldierId === m.id)
    const readinessPercent = sc && sc.overallTotal > 0
      ? Math.round((sc.overallPassed / sc.overallTotal) * 100) : 0
    const { failedTests } = overdueItemsFn(m.id)
    return {
      soldierId: m.id,
      readinessPercent,
      overdueCount: isTrainingExempt(m) ? 0 : failedTests.length,
      ...(isTrainingExempt(m) ? { exempt: true } : {}),
    }
  })

  const teamReadinessPercent = rated.length > 0
    ? Math.round(
        soldierReadiness
          .filter(s => !s.exempt)
          .reduce((sum, s) => sum + s.readinessPercent, 0) / rated.length,
      )
    : 0

  const subjectAreaGaps: SubjectAreaGap[] = []
  for (const [areaName, tasks] of testableTaskMap) {
    if (tasks.length === 0) continue

    const deficientSoldierIds: string[] = []
    let totalPassed = 0
    let totalPossible = 0

    for (const sc of ratedMatrix) {
      const area = sc.areas.find(a => a.areaName === areaName)
      if (!area) continue
      totalPassed += area.passed
      totalPossible += area.total
      if (area.passed < area.total) deficientSoldierIds.push(sc.soldierId)
    }
    if (totalPossible === 0) continue

    subjectAreaGaps.push({
      areaName,
      coveragePercent: totalPossible > 0 ? Math.round((totalPassed / totalPossible) * 100) : 0,
      deficientSoldierIds,
    })
  }

  subjectAreaGaps.sort((a, b) => a.coveragePercent - b.coveragePercent)

  return {
    totalMedics: medics.length,
    ratedMedics: rated.length,
    teamReadinessPercent,
    soldierReadiness,
    subjectAreaGaps,
  }
}
