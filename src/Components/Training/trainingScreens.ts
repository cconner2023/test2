import { recordItemLabel, weekStartLabel, type TaskRecord } from '../Settings/Supervisor/supervisorHelpers'
import type { CoverageSelection } from '../Settings/Supervisor/CoverageTasksView'
import type { ClinicMedic } from '../../Types/SupervisorTestTypes'
import type { TreeSelection } from './trainingSubject'

export type TrainingStop = 'lib' | 'trn' | 'alg'
export type SupervisorStop = Exclude<TrainingStop, 'lib'>

export const TRAINING_STOPS: { id: TrainingStop; short: string; title: string }[] = [
  { id: 'lib', short: 'LIB', title: 'Knowledge Base' },
  { id: 'trn', short: 'TRN', title: 'Training' },
  { id: 'alg', short: 'ALG', title: 'Algorithms' },
]

export const TRAINING_STOP_TITLES: Record<TrainingStop, string> = {
  lib: 'Knowledge Base',
  trn: 'Training',
  alg: 'Algorithms',
}

export const TRAINING_STOP_GLYPH: Record<TrainingStop, string> = {
  lib: 'M22 10v6M2 10l10-5 10 5-10 5z M6 12v5c3 3 9 3 12 0v-5',
  trn: 'M9 2H15A1 1 0 0 1 16 3V5A1 1 0 0 1 15 6H9A1 1 0 0 1 8 5V3A1 1 0 0 1 9 2Z M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2 M9 14l2 2 4-4',
  alg: 'M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2',
}

export function isSupervisorStop(stop: TrainingStop): stop is SupervisorStop {
  return stop !== 'lib'
}

export type CenterScreen =
  | { kind: 'list'; stop: SupervisorStop }
  | { kind: 'area'; areaName: string }
  | { kind: 'drill'; selection: CoverageSelection }
  | { kind: 'algo-category'; category: string }

export function screenTitle(screen: CenterScreen): string {
  if (screen.kind === 'list') return TRAINING_STOP_TITLES[screen.stop]
  if (screen.kind === 'area') return screen.areaName
  if (screen.kind === 'algo-category') return screen.category
  return screen.selection.kind === 'ictl'
    ? screen.selection.task.title
    : screen.selection.algorithmName
}

export type PaneScreen =
  | { kind: 'evaluate-task'; soldier: ClinicMedic; taskNumber: string; taskTitle: string }
  | { kind: 'evaluate-algorithm'; soldier: ClinicMedic; algorithmId: string; algorithmName: string }
  | { kind: 'record'; record: TaskRecord }
  | { kind: 'week'; start: number }

export function paneSoldierOf(pane: PaneScreen): ClinicMedic | null {
  if (pane.kind === 'week') return null
  return pane.kind === 'record' ? pane.record.soldier : pane.soldier
}

export function paneTitleOf(pane: PaneScreen): string {
  if (pane.kind === 'evaluate-task') return pane.taskTitle
  if (pane.kind === 'evaluate-algorithm') return pane.algorithmName
  if (pane.kind === 'week') return `Week of ${weekStartLabel(pane.start)}`
  return recordItemLabel(pane.record.completion.trainingItemId)
}

export function paneSubtitleOf(pane: PaneScreen): string | undefined {
  if (pane.kind === 'evaluate-task') return pane.taskNumber
  if (pane.kind === 'evaluate-algorithm') return pane.algorithmId
  return undefined
}

export type CrumbTarget = { kind: 'subject'; selection: TreeSelection }

export interface CrumbSpec {
  key: string
  label: string
  target: CrumbTarget
}

export function orgParentCrumb(input: {
  stop: TrainingStop
  subject: TreeSelection
  rootLabel: string
  childLabel: string | null
  parentSubCluster: { id: string; name: string } | null
}): CrumbSpec | null {
  const { stop, subject, rootLabel, childLabel, parentSubCluster } = input
  if (stop === 'lib') return null

  const root: CrumbSpec = {
    key: 'root',
    label: rootLabel,
    target: { kind: 'subject', selection: { type: 'cluster' } },
  }

  switch (subject.type) {
    case 'cluster':
      return null
    case 'sub-cluster':
    case 'child-cluster':
      return root
    case 'soldier':
      if (!parentSubCluster) return root
      return {
        key: `sub:${parentSubCluster.id}`,
        label: parentSubCluster.name,
        target: {
          kind: 'subject',
          selection: {
            type: 'sub-cluster',
            subClusterId: parentSubCluster.id,
            name: parentSubCluster.name,
          },
        },
      }
    case 'child-soldier':
      if (!childLabel) return root
      return {
        key: `child:${subject.clinicId}`,
        label: childLabel,
        target: {
          kind: 'subject',
          selection: { type: 'child-cluster', clinicId: subject.clinicId, name: childLabel },
        },
      }
  }
}
