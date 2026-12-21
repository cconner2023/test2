
import { getIctlTaskData, ictlTaskData } from '../Data/ICTLContent'
import { ictl68w } from '../Data/ICTL'
import { payGradeByRank } from '../Data/User'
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
  const byName = new Map<string, { id: string; title: string }[]>()
  for (const level of ictl68w) {
    for (const area of level.subjectArea) {
      const tasks = byName.get(area.name) ?? []
      for (const t of area.tasks) tasks.push({ id: t.id, title: t.title })
      byName.set(area.name, tasks)
    }
  }
  return [...byName].map(([name, tasks]) => ({ name, tasks }))
}

const SKILL_LEVEL_BY_GRADE: Readonly<Record<string, number>> = { 'E-5': 2, 'E-6': 3, 'E-7': 4, 'E-8': 4, 'E-9': 4 }

type RankComponent = keyof typeof payGradeByRank

export function skillLevelForRank(rank?: string | null, component?: string | null): number {
  if (!rank) return 1
  const all = Object.keys(payGradeByRank) as RankComponent[]
  const order = component && component in payGradeByRank ? [component as RankComponent, ...all] : all
  for (const c of order) {
    const grade = payGradeByRank[c][rank]
    if (grade) return SKILL_LEVEL_BY_GRADE[grade] ?? 1
  }
  return 1
}
