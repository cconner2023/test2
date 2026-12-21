import { useMemo } from 'react'
import { useAuthStore } from '../stores/useAuthStore'
import { useTrainingCompletions } from './useTrainingCompletions'
import {
  buildTestableTaskMap,
  buildSoldierCompetency,
  buildAlgorithmCompetency,
  type AlgorithmCompetency,
  type SubjectAreaCompetency,
} from '../Components/Settings/Supervisor/supervisorHelpers'
import { skillLevelForRank } from '../Utilities/ictlEvaluation'
import type { TrainingCompletionUI } from '../lib/trainingService'

export interface SelfReadiness {
  readinessPercent: number
  tasksGo: number
  tasksTotal: number
  algorithmsTrained: number
  algorithmsTotal: number
  assignments: TrainingCompletionUI[]
  areas: SubjectAreaCompetency[]
  algorithms: AlgorithmCompetency[]
  exempt: boolean
}

export function useSelfReadiness(): SelfReadiness {
  const userId = useAuthStore(s => s.user?.id ?? null)
  const exempt = useAuthStore(s => s.isProviderRole)
  const rank = useAuthStore(s => s.profile.rank)
  const component = useAuthStore(s => s.profile.component)
  const { completions, algorithmRunCounts } = useTrainingCompletions()

  const tests = useMemo(
    () => completions.filter((c: TrainingCompletionUI) => c.completionType === 'test'),
    [completions],
  )
  const assignments = useMemo(
    () => completions.filter((c: TrainingCompletionUI) => c.completionType === 'assignment'),
    [completions],
  )

  const testableTaskMap = useMemo(() => buildTestableTaskMap(), [])

  const algorithmCompetency = useMemo(
    () => buildAlgorithmCompetency(tests, algorithmRunCounts),
    [tests, algorithmRunCounts],
  )

  const trainedAlgorithmIds = useMemo(
    () => new Set(algorithmCompetency.filter(a => a.status === 'trained').map(a => a.id)),
    [algorithmCompetency],
  )

  const soldierComp = useMemo(
    () => buildSoldierCompetency(userId ?? '', tests, testableTaskMap, trainedAlgorithmIds, skillLevelForRank(rank, component)),
    [userId, tests, testableTaskMap, trainedAlgorithmIds, rank, component],
  )
  const readinessPercent = soldierComp.overallTotal > 0
    ? Math.round((soldierComp.overallPassed / soldierComp.overallTotal) * 100)
    : 0

  return {
    readinessPercent,
    tasksGo: soldierComp.overallPassed,
    tasksTotal: soldierComp.overallTotal,
    algorithmsTrained: algorithmCompetency.filter(a => a.status === 'trained').length,
    algorithmsTotal: algorithmCompetency.length,
    assignments,
    areas: soldierComp.areas,
    algorithms: algorithmCompetency,
    exempt,
  }
}
