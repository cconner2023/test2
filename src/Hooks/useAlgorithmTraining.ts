import { useMemo } from 'react'
import { useTrainingCompletions } from './useTrainingCompletions'
import { getAlgorithmStpTaskNumbers } from '../Utilities/algorithmStp'

export interface AlgorithmStpStatus {
  taskNumber: string
  self: boolean
  validated: boolean
}

export interface AlgorithmTrainingStatus {
  taskNumbers: string[]
  total: number
  selfDone: number
  validatedDone: number
  selfComplete: boolean
  validated: boolean
  isEmpty: boolean
  perTask: AlgorithmStpStatus[]
}

export function useAlgorithmTraining(algorithmId: string): AlgorithmTrainingStatus {
  const { isTaskCompleted, getTestResult } = useTrainingCompletions()

  return useMemo(() => {
    const taskNumbers = getAlgorithmStpTaskNumbers(algorithmId)
    const total = taskNumbers.length

    const perTask: AlgorithmStpStatus[] = taskNumbers.map((taskNumber) => ({
      taskNumber,
      self: isTaskCompleted(taskNumber),
      validated: getTestResult(taskNumber)?.result === 'GO',
    }))

    const selfDone = perTask.filter((t) => t.self).length
    const validatedDone = perTask.filter((t) => t.validated).length

    return {
      taskNumbers,
      total,
      selfDone,
      validatedDone,
      selfComplete: total > 0 && selfDone === total,
      validated: total > 0 && validatedDone === total,
      isEmpty: total === 0,
      perTask,
    }
  }, [algorithmId, isTaskCompleted, getTestResult])
}
