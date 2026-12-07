import { useCallback, useEffect, useMemo, useState } from 'react'
import { listClinicMembers } from '../../lib/supervisorService'
import { getExpirationStatus } from '../Certifications/certHelpers'
import { clinicMemberName } from '../Settings/Supervisor/supervisorHelpers'
import { buildEchelonScene, type ChildRosterRow, type EchelonScene, type SceneBuilding, type SceneStem } from './iso/echelonScene'
import type { BuildingValue, IsoCalloutLine, StemValue } from './iso/TrainingIsoCanvas'
import { paneSoldierOf, TRAINING_STOP_TITLES, type PaneScreen, type TrainingStop } from './trainingScreens'
import { subjectClinicId, type TreeSelection } from './trainingSubject'
import type { SupervisorScope } from './useSupervisorScope'

const pct = (v: number) => `${Math.round(v * 100)}%`

export interface TrainingCanvasModel {
  scene: EchelonScene
  childRosters: Record<string, ChildRosterRow[]>
  stemValue: (stem: SceneStem) => StemValue
  buildingValue: (building: SceneBuilding) => BuildingValue
  callout: IsoCalloutLine[] | null
  selectedStemId: string | null
  selectedBuildingId: string | null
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

  const scene = useMemo(
    () => buildEchelonScene({
      clinicName: scope.clinicName ?? 'My Cluster',
      medics: scope.medics,
      subClusters,
      childClusters: scope.childClusters,
      childRosters,
    }),
    [scope.clinicName, scope.medics, subClusters, scope.childClusters, childRosters],
  )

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

  const expiredByUser = useMemo(() => {
    const out = new Set<string>()
    for (const cert of scope.certs) {
      if (getExpirationStatus(cert.exp_date) === 'expired') out.add(cert.user_id)
    }
    return out
  }, [scope.certs])

  const childSummaryById = useMemo(
    () => new Map(scope.childClusters.map(c => [c.clinicId, c.summary])),
    [scope.childClusters],
  )

  const runCountsForSoldier = scope.runCountsForSoldier

  const stemValue = useCallback((stem: SceneStem): StemValue => {
    if (stem.child) {
      const summary = stem.clinicId ? childSummaryById.get(stem.clinicId) : null
      const row = summary?.soldiers?.find(s => s.user_id === stem.refId)
      if (!row) return { v: 0.08, label: '—', tone: 'dim', dash: true }
      if (row.exempt) return { v: 0.08, label: 'N/R', tone: 'dim' }
      const v = (stop === 'crt' ? row.cert_pct ?? 0 : row.readiness_pct ?? 0) / 100
      const open = (row.overdue_count ?? 0) > 0
      return { v, label: pct(v), tone: open ? 'hot' : 'ink', open }
    }
    const entry = readinessById.get(stem.refId)
    if (!entry) return { v: 0.08, label: '—', tone: 'dim', dash: true }
    if (entry.exempt) return { v: 0.08, label: 'N/R', tone: 'dim' }
    if (stop === 'alg') {
      let n = 0
      for (const v of runCountsForSoldier(stem.refId).values()) n += v
      return { v: Math.min(1, n / 16), label: String(n), tone: 'ink' }
    }
    if (stop === 'crt') {
      const expired = expiredByUser.has(stem.refId)
      const v = entry.compliancePercent / 100
      return { v, label: pct(v), tone: expired ? 'hot' : 'ink', open: expired }
    }
    const v = entry.readinessPercent / 100
    const open = entry.overdueCount > 0
    return { v, label: pct(v), tone: open ? 'hot' : 'ink', open }
  }, [stop, readinessById, expiredByUser, childSummaryById, runCountsForSoldier])

  const buildingValue = useCallback((building: SceneBuilding): BuildingValue => {
    if (building.clinicId) {
      const summary = childSummaryById.get(building.clinicId)
      if (!summary) return { v: 0, label: '—', hot: false }
      const v = (stop === 'crt' ? summary.cert_pct : summary.readiness_pct) / 100
      return { v, label: pct(v), hot: false }
    }
    const members = scene.stems.filter(s => s.buildingId === building.id)
    if (members.length === 0) return { v: 0, label: '—', hot: false }
    let total = 0
    let rated = 0
    let hot = false
    for (const stem of members) {
      const value = stemValue(stem)
      if (value.open) hot = true
      if (value.tone === 'dim') continue
      total += value.v
      rated += 1
    }
    const v = rated > 0 ? total / rated : 0
    return { v, label: stop === 'alg' ? String(Math.round(total)) : pct(v), hot }
  }, [scene.stems, stemValue, stop, childSummaryById])

  const focusSoldier = useMemo<{ id: string; clinicId: string | null } | null>(() => {
    const paneSoldier = pane ? paneSoldierOf(pane) : null
    if (paneSoldier) return { id: paneSoldier.id, clinicId: subjectClinicId(subject) }
    if (subject.type === 'soldier') return { id: subject.soldierId, clinicId: null }
    if (subject.type === 'child-soldier') return { id: subject.soldier.id, clinicId: subject.clinicId }
    return null
  }, [pane, subject])

  const selectedStemId = useMemo(() => {
    if (!focusSoldier) return null
    const onLayer = scene.stems.find(s => s.refId === focusSoldier.id && s.clinicId === focusSoldier.clinicId)
    return (onLayer ?? scene.stems.find(s => s.refId === focusSoldier.id))?.id ?? null
  }, [focusSoldier, scene.stems])

  const selectedBuildingId = useMemo(() => {
    if (selectedStemId) return scene.stems.find(s => s.id === selectedStemId)?.buildingId ?? null
    if (subject.type === 'sub-cluster') return `sec:${subject.subClusterId}`
    return null
  }, [subject, selectedStemId, scene.stems])

  const selectedGroupId = useMemo(() => {
    if (subject.type === 'child-cluster' || subject.type === 'child-soldier') return `child:${subject.clinicId}`
    return null
  }, [subject])

  const callout = useMemo<IsoCalloutLine[] | null>(() => {
    if (!selectedStemId) return null
    const stem = scene.stems.find(s => s.id === selectedStemId)
    if (!stem) return null
    const value = stemValue(stem)
    const building = scene.buildings.find(b => b.id === stem.buildingId)
    const lines: IsoCalloutLine[] = [
      { text: stem.label.toUpperCase(), size: 11, weight: 700, tone: 'ink' },
      { text: building ? building.name : '', size: 9.5, weight: 500, tone: 'dim' },
      { text: `${TRAINING_STOP_TITLES[stop].toUpperCase()} ${value.label}`, size: 9.5, weight: 500, tone: 'dim' },
    ]
    if (value.open) lines.push({ text: 'OPEN ITEM', size: 9.5, weight: 600, tone: 'hot' })
    return lines.filter(l => l.text.length > 0)
  }, [selectedStemId, scene, stemValue, stop])

  return {
    scene,
    childRosters,
    stemValue,
    buildingValue,
    callout,
    selectedStemId,
    selectedBuildingId,
    selectedGroupId,
  }
}
