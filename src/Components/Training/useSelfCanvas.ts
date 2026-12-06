import { useMemo } from 'react'
import { getExpirationStatus } from '../Certifications/certHelpers'
import { useCertifications } from '../../Hooks/useCertifications'
import { useSelfReadiness } from '../../Hooks/useSelfReadiness'
import { buildSelfScene, type SelfLaneInput, type SelfLaneKey, type SelfScene } from './iso/selfScene'

export interface SelfCanvasModel extends SelfScene {
  lanes: SelfLaneInput[]
  laneOf: (key: SelfLaneKey | null) => SelfLaneInput | null
}

const CERT_META: Record<string, { meta: string; hot: boolean }> = {
  valid: { meta: 'CURRENT', hot: false },
  expiring: { meta: 'DUE', hot: true },
  expired: { meta: 'EXPIRED', hot: true },
  none: { meta: 'NO DATE', hot: false },
}

export function useSelfCanvas(selfLabel: string): SelfCanvasModel {
  const { certs } = useCertifications()
  const readiness = useSelfReadiness(certs)
  const {
    readinessPercent,
    compliancePercent,
    tasksGo,
    tasksTotal,
    algorithmsTrained,
    algorithmsTotal,
    certsValid,
    certsTotal,
    assignments,
    areas,
    algorithms,
    exempt,
  } = readiness

  const openAssignments = useMemo(() => assignments.filter(a => !a.completedAt), [assignments])

  const overdueTaskIds = useMemo(() => {
    const now = Date.now()
    const out = new Set<string>()
    for (const a of openAssignments) {
      if (a.dueDate && new Date(a.dueDate).getTime() < now) out.add(a.trainingItemId)
    }
    return out
  }, [openAssignments])

  const openTaskIds = useMemo(
    () => new Set(openAssignments.map(a => a.trainingItemId)),
    [openAssignments],
  )

  const lanes = useMemo<SelfLaneInput[]>(() => {
    const out: SelfLaneInput[] = []

    if (!exempt && tasksTotal > 0) {
      const items = areas.flatMap(area => area.tasks.map(task => {
        const overdue = overdueTaskIds.has(task.taskId)
        const meta = task.status === 'GO'
          ? (task.metByAdtmc ? 'ADTMC' : 'GO')
          : task.status === 'NO_GO'
            ? 'NO-GO'
            : overdue
              ? 'OVERDUE'
              : openTaskIds.has(task.taskId) ? 'ASSIGNED' : '—'
        return {
          refId: task.taskId,
          label: task.title,
          meta,
          hot: overdue || task.status === 'NO_GO',
        }
      }))
      out.push({
        key: 'trn',
        name: 'ICTL',
        pct: readinessPercent,
        caption: `${tasksGo}/${tasksTotal} tasks held`,
        hot: overdueTaskIds.size > 0 || items.some(i => i.hot),
        items,
      })
    }

    if (algorithmsTotal > 0) {
      out.push({
        key: 'alg',
        name: 'Algorithms',
        pct: (algorithmsTrained / algorithmsTotal) * 100,
        caption: `${algorithmsTrained}/${algorithmsTotal} trained`,
        hot: false,
        items: algorithms.map(algo => ({
          refId: algo.id,
          label: algo.name,
          meta: algo.status === 'trained' ? 'TRAINED' : `${Math.round(algo.pct)}%`,
          hot: false,
        })),
      })
    }

    if (certsTotal > 0) {
      out.push({
        key: 'crt',
        name: 'Certs',
        pct: compliancePercent,
        caption: `${certsValid}/${certsTotal} current`,
        hot: certs.some(c => getExpirationStatus(c.exp_date) === 'expired'),
        items: certs.map(cert => {
          const status = CERT_META[getExpirationStatus(cert.exp_date)] ?? CERT_META.none
          return { refId: cert.id, label: cert.title, ...status }
        }),
      })
    }

    return out
  }, [
    exempt, areas, overdueTaskIds, openTaskIds, readinessPercent, tasksGo, tasksTotal,
    algorithms, algorithmsTrained, algorithmsTotal, compliancePercent, certs, certsValid, certsTotal,
  ])

  const built = useMemo(
    () => buildSelfScene({
      label: selfLabel,
      caption: tasksTotal > 0 && !exempt ? `${tasksGo}/${tasksTotal} HELD · LIVE` : 'LIVE',
      lanes,
    }),
    [selfLabel, lanes, tasksGo, tasksTotal, exempt],
  )

  const laneOf = useMemo(
    () => (key: SelfLaneKey | null) => (key ? lanes.find(l => l.key === key) ?? null : null),
    [lanes],
  )

  return { ...built, lanes, laneOf }
}
