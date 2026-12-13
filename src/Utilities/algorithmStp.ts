import { catData } from '../Data/CatData'
import type { subjectAreaArrayOptions } from '../Types/CatTypes'
import type { AuditEvent } from '../lib/auditTypes'

export const ALGO_RUN_TARGET = 3

export function getAlgorithmStpTasks(algorithmId: string): subjectAreaArrayOptions[] {
  for (const category of catData) {
    const symptom = category.contents.find((c) => c.icon === algorithmId)
    if (symptom) {
      return (symptom.stp as subjectAreaArrayOptions[] | undefined)?.filter(Boolean) ?? []
    }
  }
  return []
}

export function getAlgorithmStpTaskNumbers(algorithmId: string): string[] {
  return getAlgorithmStpTasks(algorithmId).map((t) => t.icon)
}

export interface AlgorithmStpEntry {
  id: string
  name: string
  category: string
  taskNumbers: string[]
}

export function buildAlgorithmCategoryMap(): Map<string, string> {
  const map = new Map<string, string>()
  for (const category of catData) {
    const catName = (category.text ?? '').trim() || 'Other'
    for (const c of category.contents) {
      if (!map.has(c.icon)) map.set(c.icon, catName)
    }
  }
  return map
}

export function listAlgorithmsWithStp(): AlgorithmStpEntry[] {
  return listAllAlgorithms().filter((a) => a.taskNumbers.length > 0)
}

export function listAllAlgorithms(): AlgorithmStpEntry[] {
  const out: AlgorithmStpEntry[] = []
  const seen = new Set<string>()
  for (const category of catData) {
    for (const c of category.contents) {
      if (seen.has(c.icon)) continue
      seen.add(c.icon)
      out.push({
        id: c.icon,
        name: (c.text ?? '').trim() || c.icon,
        category: (category.text ?? '').trim() || 'Other',
        taskNumbers: (c.stp as subjectAreaArrayOptions[] | undefined)
          ?.filter(Boolean)
          .map((t) => t.icon) ?? [],
      })
    }
  }
  return out
}

export function countAlgorithmRuns(events: AuditEvent[], userId?: string): Map<string, number> {
  const catMap = buildAlgorithmCategoryMap()
  const counts = new Map<string, number>()
  for (const e of events) {
    if (e.eventType !== 'read.recorded') continue
    if (userId && e.subjectId !== userId) continue
    const item = e.payload?.training_item_id as string | undefined
    if (!item || !catMap.has(item)) continue
    counts.set(item, (counts.get(item) ?? 0) + 1)
  }
  return counts
}
