import { useCallback, useEffect, useMemo, useState } from 'react'
import { listClinicMembers } from '../../lib/supervisorService'
import { clinicMemberName } from '../Settings/Supervisor/supervisorHelpers'
import type { ChildRosterRow, EchelonScene } from './iso/echelonScene'
import { buildRingScene, type RingValue } from './iso/ringScene'
import type { IsoCalloutLine, IsoDial } from './iso/TrainingIsoCanvas'
import { paneSoldierOf, TRAINING_STOP_TITLES, type PaneScreen, type TrainingStop } from './trainingScreens'
import { subjectClinicId, type TreeSelection } from './trainingSubject'
import type { ChildClinicCard } from '../../Hooks/useEchelonSummaries'
import type { SupervisorScope } from './useSupervisorScope'

const pct = (v: number) => `${Math.round(v * 100)}%`

export interface TrainingCanvasModel {
  scene: EchelonScene
  dials: IsoDial[]
  fitKey: string
  childRosters: Record<string, ChildRosterRow[]>
  callout: IsoCalloutLine[] | null
  selectedRingKey: string | null
  selectedGroupId: string | null
}

export function useTrainingCanvas(input: {
  scope: SupervisorScope
  subClusters: { id: string; name: string }[]
  subject: TreeSelection
  stop: TrainingStop
  pane: PaneScreen | null
}): TrainingCanvasModel {
  const { scope, subClusters, subject, stop, pane } = input
  const [childRosters, setChildRosters] = useState<Record<string, ChildRosterRow[]>>({})

  useEffect(() => {
    const clinicId = subject.type === 'child-cluster' || subject.type === 'child-soldier' ? subject.clinicId : null
    if (!clinicId || childRosters[clinicId]) return
    let cancelled = false
    void listClinicMembers(clinicId).then(res => {
      if (cancelled || !res.success) return
      setChildRosters(prev => ({
        ...prev,
        [clinicId]: res.members.map(m => ({ id: m.id, name: clinicMemberName(m) })),
      }))
    })
    return () => { cancelled = true }
  }, [subject, childRosters])

  const readinessById = useMemo(
    () => new Map(scope.teamMetrics.soldierReadiness.map(s => [s.soldierId, s])),
    [scope.teamMetrics.soldierReadiness],
  )

  const childSummaryById = useMemo(
    () => new Map(scope.childClusters.map(c => [c.clinicId, c.summary])),
    [scope.childClusters],
  )

  const runCountsForSoldier = scope.runCountsForSoldier

  const soldierValue = useCallback((refId: string, clinicId: string | null): RingValue => {
    if (clinicId) {
      const summary = childSummaryById.get(clinicId)
      const row = summary?.soldiers?.find(s => s.user_id === refId)
      if (!row) return { v: 0.08, label: '—', tone: 'dim', dash: true, rated: false }
      if (row.exempt) return { v: 0.08, label: 'N/R', tone: 'dim', rated: false }
      const v = (row.readiness_pct ?? 0) / 100
      const open = (row.overdue_count ?? 0) > 0
      return { v, label: pct(v), tone: open ? 'hot' : 'ink', open, rated: true }
    }
    const entry = readinessById.get(refId)
    if (!entry) return { v: 0.08, label: '—', tone: 'dim', dash: true, rated: false }
    if (entry.exempt) return { v: 0.08, label: 'N/R', tone: 'dim', rated: false }
    if (stop === 'alg') {
      let n = 0
      for (const v of runCountsForSoldier(refId).values()) n += v
      return { v: Math.min(1, n / 16), label: String(n), tone: 'ink', rated: true, n }
    }
    const v = entry.readinessPercent / 100
    const open = entry.overdueCount > 0
    return { v, label: pct(v), tone: open ? 'hot' : 'ink', open, rated: true }
  }, [stop, readinessById, childSummaryById, runCountsForSoldier])

  const rollup = useCallback((values: RingValue[]): RingValue => {
    let total = 0
    let runs = 0
    let rated = 0
    let open = false
    for (const value of values) {
      if (value.open) open = true
      if (!value.rated) continue
      total += value.v
      runs += value.n ?? 0
      rated += 1
    }
    if (rated === 0) return { v: 0, label: '—', tone: open ? 'hot' : 'dim', open, rated: false }
    const mean = total / rated
    return {
      v: mean,
      label: stop === 'alg' ? String(runs) : pct(mean),
      tone: open ? 'hot' : 'ink',
      open,
      rated: true,
      n: runs,
    }
  }, [stop])

  const childValue = useCallback((child: ChildClinicCard): RingValue => {
    const summary = childSummaryById.get(child.clinicId) ?? child.summary
    if (!summary) return { v: 0, label: '—', tone: 'dim', rated: false }
    const v = summary.readiness_pct / 100
    return { v, label: pct(v), tone: 'ink', rated: true }
  }, [childSummaryById])

  const ringScene = useMemo(
    () => buildRingScene({
      clinicName: scope.clinicName ?? 'My Cluster',
      medics: scope.medics,
      subClusters,
      childClusters: scope.childClusters,
      childRosters,
      centerCaption: stop === 'alg' ? 'RUNS' : 'COMPLETE',
      soldierValue,
      rollup,
      childValue,
    }),
    [
      scope.clinicName,
      scope.medics,
      subClusters,
      scope.childClusters,
      childRosters,
      stop,
      soldierValue,
      rollup,
      childValue,
    ],
  )

  const focusSoldier = useMemo<{ id: string; clinicId: string | null } | null>(() => {
    const paneSoldier = pane ? paneSoldierOf(pane) : null
    if (paneSoldier) return { id: paneSoldier.id, clinicId: subjectClinicId(subject) }
    if (subject.type === 'soldier') return { id: subject.soldierId, clinicId: null }
    if (subject.type === 'child-soldier') return { id: subject.soldier.id, clinicId: subject.clinicId }
    return null
  }, [pane, subject])

  const selectedRingKey = useMemo(() => {
    if (focusSoldier) {
      return focusSoldier.clinicId
        ? `child:${focusSoldier.clinicId}:${focusSoldier.id}`
        : `sol:${focusSoldier.id}`
    }
    if (subject.type === 'sub-cluster') return `sec:${subject.subClusterId}`
    if (subject.type === 'child-cluster') return `child:${subject.clinicId}`
    return null
  }, [focusSoldier, subject])

  const selectedGroupId = useMemo(() => {
    if (subject.type === 'child-cluster' || subject.type === 'child-soldier') return `child:${subject.clinicId}`
    return null
  }, [subject])

  const callout = useMemo<IsoCalloutLine[] | null>(() => {
    if (!selectedRingKey) return null
    const title = TRAINING_STOP_TITLES[stop].toUpperCase()
    for (const dial of ringScene.dials) {
      for (const seg of dial.segs) {
        const tick = seg.ticks.find(t => t.key === selectedRingKey)
        if (!tick) continue
        const lines: IsoCalloutLine[] = [
          { text: tick.label.toUpperCase(), size: 11, weight: 700, tone: 'ink' },
          { text: `${title} ${tick.value}`, size: 9.5, weight: 500, tone: 'dim' },
        ]
        if (tick.open) lines.push({ text: 'OPEN ITEM', size: 9.5, weight: 600, tone: 'hot' })
        return lines.filter(l => l.text.length > 0)
      }
    }
    return null
  }, [selectedRingKey, ringScene.dials, stop])

  return {
    scene: ringScene.scene,
    dials: ringScene.dials,
    fitKey: ringScene.fitKey,
    childRosters,
    callout,
    selectedRingKey,
    selectedGroupId,
  }
}
