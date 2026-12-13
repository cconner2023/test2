
import { getEvaluableTaskData } from '../Utilities/algorithmCompetency'
import { stp68wTraining } from '../Data/TrainingTaskList'
import type { TrainingCompletionUI } from './trainingService'
import { downloadBlob } from '../Utilities/downloadUtils'
import { csvCell } from '../Utilities/csvSafe'

export interface TrainingCompletionExportRow {
  soldier: string
  task: string
  date: string
}

export interface TrainingCompletionExportOptions {
  resolveName: (userId: string) => string
  startDate: string
  endDate: string
  taskIds?: ReadonlySet<string>
}

const rosterTitles: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>()
  for (const level of stp68wTraining) {
    for (const area of level.subjectArea) {
      for (const task of area.tasks) {
        if (!map.has(task.id)) map.set(task.id, task.title)
      }
    }
  }
  return map
})()

export function resolveTrainingItemTitle(trainingItemId: string): string {
  return rosterTitles.get(trainingItemId)
    ?? getEvaluableTaskData(trainingItemId)?.title
    ?? trainingItemId
}

function completionDate(c: TrainingCompletionUI): string | null {
  const iso = c.completedAt ?? c.updatedAt
  return iso ? iso.slice(0, 10) : null
}

export function buildTrainingCompletionExportRows(
  completions: TrainingCompletionUI[],
  options: TrainingCompletionExportOptions,
): TrainingCompletionExportRow[] {
  const { resolveName, startDate, endDate, taskIds } = options

  const rows: TrainingCompletionExportRow[] = []
  for (const c of completions) {
    if (c.completionType !== 'test' || c.result !== 'GO') continue
    if (taskIds && !taskIds.has(c.trainingItemId)) continue
    const date = completionDate(c)
    if (!date || date < startDate || date > endDate) continue
    rows.push({
      soldier: resolveName(c.userId),
      task: resolveTrainingItemTitle(c.trainingItemId),
      date,
    })
  }

  return rows.sort((a, b) =>
    a.soldier.localeCompare(b.soldier)
    || a.date.localeCompare(b.date)
    || a.task.localeCompare(b.task),
  )
}

export function generateTrainingCompletionCsv(rows: TrainingCompletionExportRow[]): string {
  return [
    ['Soldier', 'Task', 'Date'],
    ...rows.map(r => [r.soldier, r.task, r.date]),
  ]
    .map(cols => cols.map(csvCell).join(','))
    .join('\r\n')
}

export function trainingCompletionCsvFilename(stem: string, startDate: string, endDate: string): string {
  const slug = stem.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'export'
  const compact = (d: string) => d.replace(/-/g, '')
  return `training-completions-${slug}-${compact(startDate)}-${compact(endDate)}.csv`
}

export async function shareTrainingCompletionCsv(
  rows: TrainingCompletionExportRow[],
  filename: string,
): Promise<void> {
  const csv = generateTrainingCompletionCsv(rows)
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })

  downloadBlob(blob, filename)
}
