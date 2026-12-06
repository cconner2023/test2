import { useCallback, useMemo } from 'react'
import { clusterLabel, useClusterDirectoryVersion } from '../../Utilities/clusterLabel'
import { useAuthStore } from '../../stores/useAuthStore'
import { useSubClusters } from '../../Hooks/useSubClusters'
import { useEchelonSummaries, type ChildClinicCard } from '../../Hooks/useEchelonSummaries'
import { useSupervisorData } from '../Settings/Supervisor/useSupervisorData'
import {
  formatMedicName,
  medicsInSubCluster,
  buildIctlCategoryRows,
  rollupTrainingActivity,
  rollupEncounterReads,
  rollupEncounterActivity,
  buildCertTitleRows,
  type CertTitleRow,
  type EncounterCategoryRollup,
  type FlatTask,
  type IctlCategoryRow,
  type TeamMetrics,
  type TrainingActivityWeek,
} from '../Settings/Supervisor/supervisorHelpers'
import type { EchelonActivityWeek } from '../../lib/echelonSummary'
import type { TrainingCompletionUI } from '../../lib/trainingService'
import type { AuditEvent } from '../../lib/auditTypes'
import type { Certification } from '../../Data/User'
import type { ClinicMedic } from '../../Types/SupervisorTestTypes'
import type { TreeSelection } from './trainingSubject'

export interface ChildTrainingView {
  rows: IctlCategoryRow[]
  soldierCount: number
  activity: EchelonActivityWeek[] | undefined
  computedAt: string
}

export interface SupervisorScope {
  loading: boolean
  isSupervisor: boolean
  currentUserId: string | null
  medics: ClinicMedic[]
  clinicName: string | null | undefined
  clinicUnitName: string | null | undefined
  teamMetrics: TeamMetrics
  certs: Certification[]
  trainingEvents: AuditEvent[]
  tests: TrainingCompletionUI[]
  testableTaskMap: Map<string, FlatTask[]>
  testsForSoldier: (userId: string) => TrainingCompletionUI[]
  readsForSoldier: (userId: string) => TrainingCompletionUI[]
  assignmentsForSoldier: (userId: string) => TrainingCompletionUI[]
  runCountsForSoldier: (userId: string) => Map<string, number>
  completionsForSoldier: (userId: string) => TrainingCompletionUI[]
  resolveName: (id: string | null) => string
  refreshData: () => void
  childClusters: ChildClinicCard[]
  scopeMedics: ClinicMedic[]
  scopeIds: Set<string>
  scopeCerts: Certification[]
  isChildScope: boolean
  categoryRows: IctlCategoryRow[]
  activity: TrainingActivityWeek[]
  encounterWeeks: TrainingActivityWeek[]
  encounterCatalog: EncounterCategoryRollup[]
  certRows: CertTitleRow[]
  childTraining: ChildTrainingView | null
  subjectLabel: string
  exportStem: string
}

export function useSupervisorScope(subject: TreeSelection): SupervisorScope {
  const clinicId = useAuthStore(s => s.supervisingClinicId ?? s.clinicId)

  const {
    loading: _loading,
    isSupervisor,
    currentUserId,
    medics,
    clinicName,
    clinicUnitName,
    teamMetrics,
    competencyMatrix,
    trainingEvents,
    certs,
    testableTaskMap,
    testsForSoldier,
    readsForSoldier,
    assignmentsForSoldier,
    runCountsForSoldier,
    tests,
    resolveName,
    refreshData,
  } = useSupervisorData()
  const loading = _loading && (medics.length === 0 || !isSupervisor)

  const { subClusters } = useSubClusters()
  const { cards: childClusters } = useEchelonSummaries(clinicId ?? null, isSupervisor)

  const knownSubClusterIds = useMemo(
    () => new Set(subClusters.map(s => s.id)),
    [subClusters],
  )

  const scopeMedics = useMemo<ClinicMedic[]>(() => {
    if (subject.type === 'soldier') {
      const soldier = medics.find(m => m.id === subject.soldierId)
      return soldier ? [soldier] : []
    }
    if (subject.type === 'sub-cluster') {
      return medicsInSubCluster(medics, subject.subClusterId, knownSubClusterIds)
    }
    if (subject.type === 'cluster') return medics
    return []
  }, [subject, medics, knownSubClusterIds])

  const isChildScope = subject.type === 'child-cluster' || subject.type === 'child-soldier'

  const scopeIds = useMemo(() => new Set(scopeMedics.map(m => m.id)), [scopeMedics])

  const categoryRows = useMemo(
    () => buildIctlCategoryRows(
      competencyMatrix.filter(s => scopeIds.has(s.soldierId)),
      testableTaskMap,
    ),
    [competencyMatrix, scopeIds, testableTaskMap],
  )

  const activity = useMemo(
    () => rollupTrainingActivity(trainingEvents, scopeIds),
    [trainingEvents, scopeIds],
  )

  const encounterWeeks = useMemo(
    () => rollupEncounterActivity(trainingEvents, scopeIds),
    [trainingEvents, scopeIds],
  )

  const encounterCatalog = useMemo(
    () => rollupEncounterReads(trainingEvents, scopeIds).categories,
    [trainingEvents, scopeIds],
  )

  const scopeCerts = useMemo(
    () => certs.filter(c => scopeIds.has(c.user_id)),
    [certs, scopeIds],
  )

  const certRows = useMemo(
    () => buildCertTitleRows(scopeMedics, scopeCerts),
    [scopeMedics, scopeCerts],
  )

  const childTraining = useMemo<ChildTrainingView | null>(() => {
    if (!isChildScope) return null
    const childClinicId = subject.type === 'child-cluster' || subject.type === 'child-soldier'
      ? subject.clinicId
      : null
    const summary = childClusters.find(c => c.clinicId === childClinicId)?.summary
    const categories = summary?.categories
    if (!summary || !categories?.length) return null

    const row = (areaName: string, passed: number, total: number) => ({
      areaName,
      passed,
      total,
      pct: total > 0 ? Math.round((passed / total) * 100) : 0,
    })

    if (subject.type === 'child-soldier') {
      const areas = summary.soldiers?.find(s => s.user_id === subject.soldier.id)?.areas
      if (!areas) return null
      const passedByArea = new Map(areas.map(a => [a.area, a.passed]))
      return {
        rows: categories.map(c => row(c.area, passedByArea.get(c.area) ?? 0, c.tasks)),
        soldierCount: 1,
        activity: undefined,
        computedAt: summary.computed_at,
      }
    }

    return {
      rows: categories.map(c => row(c.area, c.passed, c.tasks * summary.medic_count)),
      soldierCount: summary.medic_count,
      activity: summary.activity,
      computedAt: summary.computed_at,
    }
  }, [isChildScope, subject, childClusters])

  const clusterDirectory = useClusterDirectoryVersion()
  const subjectLabel = useMemo(() => {
    if (subject.type === 'soldier') {
      const soldier = medics.find(m => m.id === subject.soldierId)
      return soldier ? formatMedicName(soldier) : ''
    }
    if (subject.type === 'child-soldier') return subject.soldier.name
    if (subject.type === 'sub-cluster') return subject.name
    if (subject.type === 'child-cluster') return clusterLabel(subject.clinicId, subject.name)
    return clinicName ?? 'My Cluster'
  }, [subject, medics, clinicName, clusterDirectory])

  const exportStem = useMemo(() => {
    if (subject.type === 'child-cluster') return subject.name
    if (subject.type === 'cluster') return clinicUnitName ?? 'My Cluster'
    return subjectLabel
  }, [subject, clinicUnitName, subjectLabel])

  const completionsForSoldier = useCallback(
    (userId: string) => [
      ...testsForSoldier(userId),
      ...readsForSoldier(userId),
      ...assignmentsForSoldier(userId),
    ],
    [testsForSoldier, readsForSoldier, assignmentsForSoldier],
  )

  return {
    loading,
    isSupervisor,
    currentUserId,
    medics,
    clinicName,
    clinicUnitName,
    teamMetrics,
    certs,
    trainingEvents,
    tests,
    testableTaskMap,
    testsForSoldier,
    readsForSoldier,
    assignmentsForSoldier,
    runCountsForSoldier,
    completionsForSoldier,
    resolveName,
    refreshData,
    childClusters,
    scopeMedics,
    scopeIds,
    scopeCerts,
    isChildScope,
    categoryRows,
    activity,
    encounterWeeks,
    encounterCatalog,
    certRows,
    childTraining,
    subjectLabel,
    exportStem,
  }
}
