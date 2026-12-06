import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { useClusterLabel } from '../../../Utilities/clusterLabel'
import { useClinicMedics } from '../../../Hooks/useClinicMedics'
import { useAuth } from '../../../Hooks/useAuth'
import { fetchClinicCertifications } from '../../../lib/certificationService'
import { enrichCalendarLinks, type TrainingCompletionUI } from '../../../lib/trainingService'
import { loadAuditByClinicDomain } from '../../../lib/auditService'
import { countAlgorithmRuns } from '../../../Utilities/algorithmStp'
import { foldTrainingState, liveTrainingEvents } from '../../../lib/trainingFold'
import { createLogger } from '../../../Utilities/Logger'
import {
  formatMedicName,
  buildTestableTaskMap,
  buildCompetencyMatrix,
  computeTeamMetrics,
  type FlatTask,
  type TeamMetrics,
  type SoldierCompetency,
} from './supervisorHelpers'
import { getExpirationStatus } from '../../Certifications/certHelpers'
import type { ClinicMedic } from '../../../Types/SupervisorTestTypes'
import type { Certification } from '../../../Data/User'
import type { AuditEvent } from '../../../lib/auditTypes'

const logger = createLogger('useSupervisorData')

export interface SupervisorData {
  loading: boolean
  isSupervisor: boolean
  currentUserId: string | null
  clinicName: string | null
  clinicUnitName: string | null
  medics: ClinicMedic[]
  certs: Certification[]
  tests: TrainingCompletionUI[]
  testsForSoldier: (userId: string) => TrainingCompletionUI[]
  readsForSoldier: (userId: string) => TrainingCompletionUI[]
  runCountsForSoldier: (userId: string) => Map<string, number>
  assignmentsForSoldier: (userId: string) => TrainingCompletionUI[]
  resolveName: (id: string | null) => string
  refreshData: () => void
  teamMetrics: TeamMetrics
  competencyMatrix: SoldierCompetency[]
  trainingEvents: AuditEvent[]
  testableTaskMap: Map<string, FlatTask[]>
}

export function useSupervisorData(): SupervisorData {
  const [certs, setCerts] = useState<Certification[]>([])
  const [tests, setTests] = useState<TrainingCompletionUI[]>([])
  const [reads, setReads] = useState<TrainingCompletionUI[]>([])
  const [assignments, setAssignments] = useState<TrainingCompletionUI[]>([])
  const [trainingEvents, setTrainingEvents] = useState<AuditEvent[]>([])

  const { medics: allLocationMedics, loading: medicsLoading } = useClinicMedics()
  const { user, clinicId: userClinicId, supervisingClinicId, isSupervisorRole, roles: authRoles, profile: authProfile, loading: authLoading } = useAuth()
  const rosterClinicId = supervisingClinicId ?? userClinicId

  const currentUserId = user?.id ?? null
  const isSupervisor = isSupervisorRole
  const clinicUnitName = supervisingClinicId && supervisingClinicId !== userClinicId
    ? (authProfile.surrogateClinics?.find(c => c.id === supervisingClinicId)?.name
        ?? authProfile.clinicName ?? null)
    : (authProfile.clinicName ?? null)
  const clinicName = useClusterLabel(supervisingClinicId ?? userClinicId, clinicUnitName) || null
  const loading = authLoading || (!!user && !userClinicId)

  const currentUserProfile = useMemo<ClinicMedic | null>(() => {
    if (!user) return null
    return {
      id: user.id,
      firstName: authProfile.firstName ?? null,
      lastName: authProfile.lastName ?? null,
      middleInitial: authProfile.middleInitial ?? null,
      rank: authProfile.rank ?? null,
      credential: authProfile.credential ?? null,
      avatarId: null,
      roles: authRoles,
    }
  }, [user, authProfile.firstName, authProfile.lastName, authProfile.middleInitial, authProfile.rank, authProfile.credential, authRoles])

  const medics = useMemo(() => {
    const base = !rosterClinicId
      ? allLocationMedics
      : allLocationMedics.filter(m =>
          !m.clinicId
          || m.clinicId === rosterClinicId
          || m.surrogateClinicId === rosterClinicId
        )
    if (!currentUserProfile || base.some(m => m.id === currentUserProfile.id)) return base
    return [...base, currentUserProfile]
  }, [allLocationMedics, rosterClinicId, currentUserProfile])

  const nameMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const u of medics) {
      map.set(u.id, formatMedicName(u))
    }
    return map
  }, [medics])

  const resolveName = useCallback((id: string | null) => {
    if (!id) return 'Unknown'
    return nameMap.get(id) ?? id
  }, [nameMap])

  const fetchCertsAndTests = useCallback(async () => {
    if (medics.length === 0 || !currentUserId) return

    const allIds = medics.map(u => u.id)
    const foldClinicId = supervisingClinicId ?? userClinicId

    try {
      const [certsData, rawEvents] = await Promise.all([
        fetchClinicCertifications(allIds),
        foldClinicId
          ? loadAuditByClinicDomain(foldClinicId, 'training')
          : Promise.resolve([] as AuditEvent[]),
      ])
      const folded = await enrichCalendarLinks(foldTrainingState(rawEvents))
      setCerts(certsData)
      setTrainingEvents(liveTrainingEvents(rawEvents))
      setTests(folded.filter((c) => c.completionType === 'test'))
      setReads(folded.filter((c) => c.completionType === 'read'))
      setAssignments(folded.filter((c) => c.completionType === 'assignment'))
    } catch (err) {
      logger.error('Failed to fetch certs/tests:', err)
    }
  }, [medics, currentUserId, userClinicId, supervisingClinicId])

  useEffect(() => {
    if (!medicsLoading && currentUserId) {
      fetchCertsAndTests()
    }
  }, [medicsLoading, currentUserId, fetchCertsAndTests])

  const testsForSoldier = useCallback((userId: string) => {
    return tests.filter(t => t.userId === userId)
  }, [tests])

  const readsForSoldier = useCallback((userId: string) => {
    return reads.filter(r => r.userId === userId)
  }, [reads])

  const runCountsForSoldier = useCallback((userId: string) => {
    return countAlgorithmRuns(trainingEvents, userId)
  }, [trainingEvents])

  const assignmentsForSoldier = useCallback((userId: string) => {
    return assignments.filter(a => a.userId === userId)
  }, [assignments])

  const overdueItems = useCallback((userId: string) => {
    const userCerts = certs.filter(c => c.user_id === userId)
    const expiredCerts = userCerts.filter(c => {
      const status = getExpirationStatus(c.exp_date)
      return status === 'expired' || status === 'expiring'
    })
    const failedTests = tests.filter(t => t.userId === userId && t.result === 'NO_GO')
    return { expiredCerts, failedTests }
  }, [certs, tests])

  const testableTaskMapRef = useRef<Map<string, FlatTask[]> | null>(null)
  if (!testableTaskMapRef.current) {
    testableTaskMapRef.current = buildTestableTaskMap()
  }
  const testableTaskMap = testableTaskMapRef.current

  const competencyMatrix = useMemo(
    () => buildCompetencyMatrix(medics, tests, testableTaskMap, runCountsForSoldier),
    [medics, tests, testableTaskMap, runCountsForSoldier]
  )

  const teamMetrics = useMemo(
    () => computeTeamMetrics(medics, tests, certs, testableTaskMap, overdueItems, runCountsForSoldier, competencyMatrix),
    [medics, tests, certs, testableTaskMap, overdueItems, runCountsForSoldier, competencyMatrix]
  )

  return {
    loading: loading || medicsLoading,
    isSupervisor,
    currentUserId,
    clinicName,
    clinicUnitName,
    medics,
    certs,
    tests,
    testsForSoldier,
    readsForSoldier,
    runCountsForSoldier,
    assignmentsForSoldier,
    resolveName,
    refreshData: fetchCertsAndTests,
    teamMetrics,
    competencyMatrix,
    trainingEvents,
    testableTaskMap,
  }
}
