
import { supabase } from './supabase'
import { loadAuditByClinicDomain } from './auditService'
import { foldTrainingState, liveTrainingEvents } from './trainingFold'
import { createLogger } from '../Utilities/Logger'
import {
  buildTestableTaskMap,
  buildCompetencyMatrix,
  buildIctlCategoryRows,
  computeTeamMetrics,
  rollupEncounterReads,
  rollupTrainingActivity,
} from '../Components/Settings/Supervisor/supervisorHelpers'
import { countAlgorithmRuns } from '../Utilities/algorithmStp'
import type { ClinicMedic } from '../Types/SupervisorTestTypes'
import type { EchelonReadinessSummary } from './echelonSummary'

const logger = createLogger('echelonService')

export interface ChildClinicRow {
  id: string
  name: string
  medic_count: number
}

export async function fetchChildClinics(clinicId: string): Promise<ChildClinicRow[]> {
  try {
    const { data, error } = await supabase.rpc('supervisor_list_child_clinics', {
      p_clinic_id: clinicId,
    })
    if (error) {
      logger.warn('supervisor_list_child_clinics failed:', error.message)
      return []
    }
    return (data as ChildClinicRow[] | null) ?? []
  } catch (err) {
    logger.warn('fetchChildClinics threw:', err instanceof Error ? err.message : err)
    return []
  }
}

function mapMedicRow(p: {
  id: string; first_name: string; last_name: string; middle_initial: string;
  rank: string; credential: string; avatar_id: string | null;
  clinic_id: string; clinic_name: string; roles?: string[];
  surrogate_clinic_id?: string | null; is_loaned_in?: boolean; sub_cluster_id?: string | null
}): ClinicMedic {
  return {
    id: p.id,
    firstName: p.first_name,
    lastName: p.last_name,
    middleInitial: p.middle_initial,
    rank: p.rank,
    credential: p.credential,
    avatarId: p.avatar_id ?? null,
    avatarBlob: null,
    roles: p.roles ?? [],
    clinicId: p.clinic_id,
    clinicName: p.clinic_name,
    surrogateClinicId: p.surrogate_clinic_id ?? null,
    isLoanedIn: p.is_loaned_in ?? false,
    subClusterId: p.sub_cluster_id ?? null,
  }
}

export async function computeReadinessSummary(
  clinicId: string,
  parentClinicId: string,
): Promise<EchelonReadinessSummary | null> {
  try {
    const { data: rpcData, error } = await supabase.rpc('get_location_medics')
    if (error) {
      logger.warn('computeReadinessSummary roster fetch failed:', error.message)
      return null
    }
    const medics: ClinicMedic[] = ((rpcData as Parameters<typeof mapMedicRow>[0][] | null) ?? [])
      .filter((p) => p.clinic_id === clinicId || p.surrogate_clinic_id === clinicId)
      .map(mapMedicRow)
    if (medics.length === 0) return null

    const rawEvents = await loadAuditByClinicDomain(clinicId, 'training')
    const folded = foldTrainingState(rawEvents)
    const trainingEvents = liveTrainingEvents(rawEvents)
    const rosterIds = new Set(medics.map((med) => med.id))
    const encounters_today = rollupEncounterReads(trainingEvents, rosterIds).totalToday
    const runCountsByUser = new Map<string, Map<string, number>>()
    for (const med of medics) runCountsByUser.set(med.id, countAlgorithmRuns(trainingEvents, med.id))
    const runCountsFor = (userId: string) =>
      runCountsByUser.get(userId) ?? new Map<string, number>()

    const testableTaskMap = buildTestableTaskMap()
    const overdueItems = (userId: string) => {
      const failedTests = folded.filter((t) => t.userId === userId && t.result === 'NO_GO')
      return { failedTests }
    }

    const matrix = buildCompetencyMatrix(medics, folded, testableTaskMap, runCountsFor)
    const m = computeTeamMetrics(medics, folded, testableTaskMap, overdueItems, runCountsFor, matrix)
    const coverage_gap_count = m.subjectAreaGaps.filter((g) => g.coveragePercent < 100).length

    const categories = buildIctlCategoryRows(matrix, testableTaskMap).map((r) => ({
      area: r.areaName,
      tasks: testableTaskMap.get(r.areaName)?.length ?? 0,
      passed: r.passed,
    }))

    const activity = rollupTrainingActivity(trainingEvents, rosterIds).map((w) => ({
      start: w.start,
      evaluated: w.evaluated,
      ran: w.ran,
    }))

    const areasBySoldier = new Map(
      matrix.map((sc) => [
        sc.soldierId,
        sc.areas.map((a) => ({ area: a.areaName, passed: a.passed })),
      ]),
    )

    return {
      source_clinic_id: clinicId,
      parent_clinic_id: parentClinicId,
      readiness_pct: m.teamReadinessPercent,
      coverage_gap_count,
      medic_count: m.totalMedics,
      encounters_today,
      soldiers: m.soldierReadiness.map((s) => ({
        user_id: s.soldierId,
        readiness_pct: s.readinessPercent,
        overdue_count: s.overdueCount,
        areas: areasBySoldier.get(s.soldierId),
        ...(s.exempt ? { exempt: true } : {}),
      })),
      categories,
      activity,
      computed_at: new Date().toISOString(),
    }
  } catch (err) {
    logger.warn('computeReadinessSummary threw:', err instanceof Error ? err.message : err)
    return null
  }
}
