
import { getIctlTaskData, ictlTaskData } from '../Data/ICTLContent'
import { ictl68wSL1 } from '../Data/ICTL'
import type { TaskTrainingData } from '../Data/TrainingData'

export const ICTL_LEVEL_NAME = 'ICTL'

export function isIctlTaskTestable(taskNumber: string): boolean {
  const packet = getIctlTaskData(taskNumber)
  return !!packet && packet.gradedMeasures.length > 0
}

export function ictlTaskAsTrainingData(taskNumber: string): TaskTrainingData | undefined {
  const p = getIctlTaskData(taskNumber)
  if (!p) return undefined

  const warning = [p.danger, p.warning].filter(Boolean).join('\n\n') || undefined

  return {
    taskNumber: p.taskNumber,
    title: p.title,
    conditions: p.conditions,
    standards: p.standards,
    warning,
    caution: p.caution,
    performanceSteps: p.performanceMeasures.map((m) => ({ number: m.number, text: m.text })),
    gradedSteps: p.gradedMeasures,
  }
}

export function listAuthoredIctlTaskNumbers(): string[] {
  return ictlTaskData.map((t) => t.taskNumber)
}

export function ictlAreas(): { name: string; tasks: { id: string; title: string }[] }[] {
  return ictl68wSL1.flatMap((level) =>
    level.subjectArea.map((area) => ({
      name: area.name,
      tasks: area.tasks.map((t) => ({ id: t.id, title: t.title })),
    })),
  )
}
