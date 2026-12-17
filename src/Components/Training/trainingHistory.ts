import { listAllAlgorithms } from '../../Utilities/algorithmStp'
import { algorithmRecordIds, type FlatTask } from '../Settings/Supervisor/supervisorHelpers'
import type { CenterScreen } from './trainingScreens'

function algorithmIds(category?: string): Set<string> {
  const ids = new Set<string>()
  for (const a of listAllAlgorithms()) {
    if (category && a.category !== category) continue
    for (const id of algorithmRecordIds(a.id)) ids.add(id)
  }
  return ids
}

export function historyItemFilter(
  center: CenterScreen,
  testableTaskMap: Map<string, FlatTask[]>,
): (itemId: string) => boolean {
  if (center.kind === 'drill') {
    const { selection } = center
    if (selection.kind === 'ictl') return id => id === selection.task.taskId
    const ids = algorithmRecordIds(selection.algorithmId)
    return id => ids.has(id)
  }
  if (center.kind === 'area') {
    const ids = new Set((testableTaskMap.get(center.areaName) ?? []).map(t => t.taskId))
    return id => ids.has(id)
  }
  if (center.kind === 'algo-category') {
    const ids = algorithmIds(center.category)
    return id => ids.has(id)
  }
  const ids = algorithmIds()
  return center.stop === 'alg' ? id => ids.has(id) : id => !ids.has(id)
}
