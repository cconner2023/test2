import { recordItemLabel, weekStartLabel, type TaskRecord } from '../Settings/Supervisor/supervisorHelpers'
import type { CoverageSelection } from '../Settings/Supervisor/CoverageTasksView'
import type { ClinicMedic } from '../../Types/SupervisorTestTypes'
import type { TreeSelection } from './trainingSubject'

export type TrainingStop = 'lib' | 'trn' | 'alg' | 'crt'
export type SupervisorStop = Exclude<TrainingStop, 'lib'>

export const TRAINING_STOPS: { id: TrainingStop; short: string; title: string }[] = [
  { id: 'lib', short: 'LIB', title: 'Knowledge Base' },
  { id: 'trn', short: 'TRN', title: 'Training' },
  { id: 'alg', short: 'ALG', title: 'Algorithms' },
  { id: 'crt', short: 'CRT', title: 'Certs' },
]

export const TRAINING_STOP_TITLES: Record<TrainingStop, string> = {
  lib: 'Knowledge Base',
  trn: 'Training',
  alg: 'Algorithms',
  crt: 'Certifications',
}

export function isSupervisorStop(stop: TrainingStop): stop is SupervisorStop {
  return stop !== 'lib'
}

export type CenterScreen =
  | { kind: 'list'; stop: SupervisorStop }
  | { kind: 'area'; areaName: string }
  | { kind: 'drill'; selection: CoverageSelection }
  | { kind: 'algo-category'; category: string }
  | { kind: 'cert'; title: string; certKey: string }

export function screenTitle(screen: CenterScreen): string {
  if (screen.kind === 'list') return TRAINING_STOP_TITLES[screen.stop]
  if (screen.kind === 'area') return screen.areaName
  if (screen.kind === 'algo-category') return screen.category
  if (screen.kind === 'cert') return screen.title
  return screen.selection.kind === 'ictl'
    ? screen.selection.task.title
    : screen.selection.algorithmName
}

export type PaneScreen =
  | { kind: 'evaluate-task'; soldier: ClinicMedic; taskNumber: string; taskTitle: string }
  | { kind: 'evaluate-algorithm'; soldier: ClinicMedic; algorithmId: string; algorithmName: string }
  | { kind: 'record'; record: TaskRecord }
  | { kind: 'week'; start: number }
  | { kind: 'cert'; certId: string; soldier: ClinicMedic }
  | { kind: 'cert-new'; soldier: ClinicMedic }

export function paneSoldierOf(pane: PaneScreen): ClinicMedic | null {
  if (pane.kind === 'week') return null
  return pane.kind === 'record' ? pane.record.soldier : pane.soldier
}

export function paneTitleOf(pane: PaneScreen): string {
  if (pane.kind === 'evaluate-task') return pane.taskTitle
  if (pane.kind === 'evaluate-algorithm') return pane.algorithmName
  if (pane.kind === 'week') return `Week of ${weekStartLabel(pane.start)}`
  if (pane.kind === 'cert-new') return 'New certification'
  if (pane.kind === 'cert') return 'Certification'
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
