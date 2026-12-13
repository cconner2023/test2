
import {
  getLocalTrainingCompletions,
  type LocalTrainingCompletion,
  type TrainingCompletionSyncStatus,
  setTrainingCalendarLink,
  getTrainingCalendarLink,
  getTrainingCalendarLinksByOrigin,
  deleteTrainingCalendarLink,
  relinkTrainingCalendarOrigin,
} from './offlineDb'
import type { CompletionType, CompletionResult } from '../Types/database.types'
import type { StepResult } from '../Types/SupervisorTestTypes'
import { createLogger } from '../Utilities/Logger'
import { succeed, fail, getErrorMessage, type ServiceResult } from './result'
import { emitAudit, deleteAuditEvent, loadAuditBySubject } from './auditService'
import { useAuthStore } from '../stores/useAuthStore'
import { parseFoldRowId, foldRowId } from './trainingFold'
import { aliasTrainingItemId } from '../Data/trainingItemAlias'
import type { AuditEventType } from './auditTypes'

async function emitTrainingEvent(
  eventType: AuditEventType,
  subjectUserId: string,
  actorUserId: string,
  payload: Record<string, unknown>,
  occurredAt: string,
): Promise<ServiceResult<{ eventId: string }>> {
  const { clinicId, supervisingClinicId } = useAuthStore.getState()
  const activeClinicId = supervisingClinicId ?? clinicId
  if (!activeClinicId) return fail('No active clinic — sign in again before grading.')
  if (actorUserId === 'guest') return fail('Not signed in — training cannot be recorded.')

  const row = await emitAudit(
    {
      clinicId: activeClinicId,
      actorId: actorUserId,
      domain: 'training',
      eventType,
      subjectType: 'user',
      subjectId: subjectUserId,
      occurredAt,
      payload,
    },
    actorUserId,
  )
  if (!row) return fail('Could not record the training event. Try again.')
  return succeed({ eventId: row.id })
}

const logger = createLogger('TrainingService')


export interface TrainingCompletionUI {
  id: string
  userId: string
  trainingItemId: string
  completionType: CompletionType
  result: CompletionResult
  supervisorId: string | null
  stepResults: StepResult[] | null
  supervisorNotes: string | null
  dueDate: string | null
  calendarOriginId: string | null
  completedAt: string | null
  createdAt: string
  updatedAt: string
  syncStatus: TrainingCompletionSyncStatus
}


export interface TrainingCompletionRow {
  [key: string]: unknown
  id: string
  user_id: string
  training_item_id: string
  completion_type: string
  result: string
  supervisor_id: string | null
  step_results: unknown
  supervisor_notes: string | null
  due_date: string | null
  calendar_origin_id: string | null
  completed_at: string | null
  created_at: string
  updated_at: string
}

export function mapRowToTrainingCompletionUI(row: TrainingCompletionRow): TrainingCompletionUI {
  return {
    id: row.id,
    userId: row.user_id,
    trainingItemId: row.training_item_id,
    completionType: row.completion_type as CompletionType,
    result: row.result as CompletionResult,
    supervisorId: row.supervisor_id,
    stepResults: row.step_results as StepResult[] | null,
    supervisorNotes: row.supervisor_notes,
    dueDate: row.due_date ?? null,
    calendarOriginId: row.calendar_origin_id ?? null,
    completedAt: row.completed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    syncStatus: 'synced',
  }
}

export function localToUI(local: LocalTrainingCompletion): TrainingCompletionUI {
  return {
    id: local.id,
    userId: local.user_id,
    trainingItemId: local.training_item_id,
    completionType: local.completion_type,
    result: local.result,
    supervisorId: local.supervisor_id,
    stepResults: local.step_results as StepResult[] | null,
    supervisorNotes: local.supervisor_notes,
    dueDate: local.due_date ?? null,
    calendarOriginId: local.calendar_origin_id ?? null,
    completedAt: local.completed_at,
    createdAt: local.created_at,
    updatedAt: local.updated_at,
    syncStatus: local._sync_status,
  }
}


function foldStub(
  userId: string,
  trainingItemId: string,
  type: CompletionType,
  result: CompletionResult,
  completedAt: string | null,
  opts: {
    supervisorId?: string | null
    stepResults?: StepResult[] | null
    supervisorNotes?: string | null
    dueDate?: string | null
    eventId?: string
  } = {},
): TrainingCompletionUI {
  const now = new Date().toISOString()
  return {
    id: foldRowId(userId, trainingItemId, type, type === 'read' ? opts.eventId : undefined),
    userId,
    trainingItemId,
    completionType: type,
    result,
    supervisorId: opts.supervisorId ?? null,
    stepResults: opts.stepResults ?? null,
    supervisorNotes: opts.supervisorNotes ?? null,
    dueDate: opts.dueDate ?? null,
    calendarOriginId: null,
    completedAt,
    createdAt: now,
    updatedAt: now,
    syncStatus: 'synced',
  }
}


export async function getCompletions(userId: string): Promise<TrainingCompletionUI[]> {
  const locals = await getLocalTrainingCompletions(userId)
  return locals.map(localToUI)
}

export async function enrichCalendarLinks(
  rows: TrainingCompletionUI[],
): Promise<TrainingCompletionUI[]> {
  return Promise.all(
    rows.map(async (r) => {
      const link = await getTrainingCalendarLink(r.userId, r.trainingItemId, r.completionType)
      return link ? { ...r, calendarOriginId: link.origin_id } : r
    }),
  )
}

export async function voidTrainingCompletion(
  subjectUserId: string,
  trainingItemId: string,
  completionType: string,
  actorUserId: string,
  eventId?: string,
): Promise<ServiceResult<{ eventId: string }>> {
  return emitTrainingEvent(
    'completion.voided',
    subjectUserId,
    actorUserId,
    {
      training_item_id: trainingItemId,
      completion_type: completionType,
      ...(eventId ? { event_id: eventId } : {}),
    },
    new Date().toISOString(),
  )
}

export async function createReadCompletion(
  trainingItemId: string,
  userId: string
): Promise<ServiceResult<{ completion: TrainingCompletionUI }>> {
  const now = new Date().toISOString()
  const emitted = await emitTrainingEvent('read.recorded', userId, userId, {
    training_item_id: trainingItemId,
  }, now)
  if (!emitted.success) return emitted
  return succeed({
    completion: foldStub(userId, trainingItemId, 'read', 'GO', now, { eventId: emitted.eventId }),
  })
}

export async function createTestCompletion(params: {
  medicUserId: string
  trainingItemId: string
  result: CompletionResult
  stepResults: StepResult[]
  supervisorNotes?: string
  supervisorId: string
}): Promise<ServiceResult<{ completion: TrainingCompletionUI }>> {
  const { medicUserId, trainingItemId, result, stepResults, supervisorNotes, supervisorId } = params
  const now = new Date().toISOString()

  const emitted = await emitTrainingEvent('test.graded', medicUserId, supervisorId, {
    training_item_id: trainingItemId,
    result,
    step_results: stepResults,
    supervisor_notes: supervisorNotes ?? null,
    supervisor_id: supervisorId,
  }, now)
  if (!emitted.success) return emitted

  return succeed({
    completion: foldStub(medicUserId, trainingItemId, 'test', result, now, {
      supervisorId,
      stepResults,
      supervisorNotes: supervisorNotes ?? null,
    }),
  })
}

function contributesTo(
  eventType: string,
  payloadCompletionType: string | undefined,
  completionType: string,
): boolean {
  switch (eventType) {
    case 'read.recorded': return completionType === 'read'
    case 'test.graded': return completionType === 'test'
    case 'assignment.created': return completionType === 'assignment'
    case 'assignment.completed':
      return (payloadCompletionType === 'test' ? 'test' : 'read') === completionType
    default: return false
  }
}

async function purgeTrainingEventRows(
  subjectUserId: string,
  trainingItemId: string,
  completionType: string,
  actorUserId: string,
  eventId?: string,
): Promise<number> {
  const events = await loadAuditBySubject(subjectUserId)
  let purged = 0
  for (const e of events) {
    if (e.domain !== 'training') continue
    if (eventId && e.id !== eventId) continue
    const raw = (e.payload?.training_item_id as string) || ''
    if (!raw) continue
    if (aliasTrainingItemId(raw, e.occurredAt) !== trainingItemId) continue
    if (!contributesTo(e.eventType, e.payload?.completion_type as string | undefined, completionType)) continue
    if (await deleteAuditEvent(e.id, actorUserId)) purged++
  }
  return purged
}

export async function deleteCompletion(
  completionId: string,
  userId: string,
): Promise<ServiceResult<{ purged: number; purgeError?: string }>> {
  const parsed = parseFoldRowId(completionId)
  if (!parsed) return fail(`Unresolvable completion id ${completionId}`)
  const voided = await voidTrainingCompletion(
    parsed.userId, parsed.trainingItemId, parsed.completionType, userId,
    parsed.eventId ?? undefined,
  )
  if (!voided.success) return voided
  if (!parsed.eventId) {
    await deleteTrainingCalendarLink(parsed.userId, parsed.trainingItemId, parsed.completionType)
  }
  let purged = 0
  let purgeError: string | undefined
  try {
    purged = await purgeTrainingEventRows(
      parsed.userId, parsed.trainingItemId, parsed.completionType, userId,
      parsed.eventId ?? undefined,
    )
  } catch (err) {
    purgeError = getErrorMessage(err, String(err))
    logger.warn(`Training event purge failed for ${completionId} (completion still voided): ${purgeError}`)
  }
  if (!purgeError && purged === 0) {
    logger.warn(`Training event purge matched no row for ${completionId} (completion still voided)`)
  }
  return purgeError ? succeed({ purged, purgeError }) : succeed({ purged })
}



export async function createAssignment(params: {
  medicUserId: string
  trainingItemId: string
  supervisorId: string
  dueDate: string
  supervisorNotes?: string
}): Promise<ServiceResult<{ completion: TrainingCompletionUI }>> {
  const { medicUserId, trainingItemId, supervisorId, dueDate, supervisorNotes } = params
  const now = new Date().toISOString()

  const emitted = await emitTrainingEvent('assignment.created', medicUserId, supervisorId, {
    training_item_id: trainingItemId,
    due_date: dueDate,
    supervisor_notes: supervisorNotes ?? null,
    supervisor_id: supervisorId,
  }, now)
  if (!emitted.success) return emitted

  return succeed({
    completion: foldStub(medicUserId, trainingItemId, 'assignment', 'GO', null, {
      supervisorId,
      supervisorNotes: supervisorNotes ?? null,
      dueDate,
    }),
  })
}

export async function updateAssignment(params: {
  medicUserId: string
  trainingItemId: string
  supervisorId: string
  dueDate: string
  supervisorNotes?: string | null
}): Promise<ServiceResult> {
  const { medicUserId, trainingItemId, supervisorId, dueDate, supervisorNotes } = params
  return emitTrainingEvent('assignment.created', medicUserId, supervisorId, {
    training_item_id: trainingItemId,
    due_date: dueDate,
    supervisor_notes: supervisorNotes ?? null,
    supervisor_id: supervisorId,
  }, new Date().toISOString())
}

export async function completeAssignment(params: {
  completionId: string
  medicUserId: string
  completionType: 'read' | 'test'
  result: CompletionResult
  stepResults?: StepResult[]
  supervisorNotes?: string
  supervisorId: string
}): Promise<ServiceResult<{ completion: TrainingCompletionUI }>> {
  const { completionId, medicUserId, completionType, result, stepResults, supervisorNotes, supervisorId } = params
  const now = new Date().toISOString()

  const parsed = parseFoldRowId(completionId)
  const trainingItemId = parsed?.trainingItemId
  if (!trainingItemId) {
    return fail(`Unresolvable completion id ${completionId}`)
  }

  const emitted = await emitTrainingEvent('assignment.completed', medicUserId, supervisorId, {
    training_item_id: trainingItemId,
    completion_type: completionType,
    result,
    step_results: stepResults ?? null,
    supervisor_notes: supervisorNotes ?? null,
    supervisor_id: supervisorId,
  }, now)
  if (!emitted.success) return emitted

  const existingLink = await getTrainingCalendarLink(medicUserId, trainingItemId, 'assignment')
  if (existingLink) {
    await setTrainingCalendarLink(medicUserId, trainingItemId, completionType, existingLink.origin_id)
    await deleteTrainingCalendarLink(medicUserId, trainingItemId, 'assignment')
  }

  return succeed({
    completion: foldStub(medicUserId, trainingItemId, completionType, result, now, {
      supervisorId,
      stepResults: stepResults ?? null,
      supervisorNotes: supervisorNotes ?? null,
      eventId: emitted.eventId,
    }),
  })
}

export async function updateAssignmentCalendarOriginId(
  completionId: string,
  _userId: string,
  calendarOriginId: string
): Promise<void> {
  const parsed = parseFoldRowId(completionId)
  if (!parsed) return
  await setTrainingCalendarLink(parsed.userId, parsed.trainingItemId, parsed.completionType, calendarOriginId)
}

export async function relinkCompletionsByOriginId(
  oldOriginId: string,
  newOriginId: string,
  _userId: string
): Promise<void> {
  await relinkTrainingCalendarOrigin(oldOriginId, newOriginId)
}

export async function deleteCompletionsByCalendarOriginId(
  calendarOriginId: string,
  userId: string
): Promise<void> {
  const links = await getTrainingCalendarLinksByOrigin(calendarOriginId)
  for (const l of links) {
    const voided = await voidTrainingCompletion(l.user_id, l.training_item_id, l.completion_type, userId)
    if (!voided.success) {
      logger.warn(`Calendar cascade: void refused for ${l.training_item_id} (${voided.error})`)
      continue
    }
    await deleteTrainingCalendarLink(l.user_id, l.training_item_id, l.completion_type)
  }
}
