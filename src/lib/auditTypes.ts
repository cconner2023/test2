
export type AuditDomain = 'property' | 'training'

export type AuditSubjectType = 'user' | 'item' | 'algorithm' | 'location'

export type AuditEventType =
  | 'item.transferred'
  | 'item.expended'
  | 'item.created'
  | 'item.moved'
  | 'item.assigned'
  | 'item.edited'
  | 'item.split'
  | 'item.merged'
  | 'item.deleted'
  | 'fault.opened'
  | 'fault.corrected'
  | 'pmcs.clear'
  | 'dispatch.opened'
  | 'dispatch.closed'
  | 'read.recorded'
  | 'test.graded'
  | 'assignment.created'
  | 'assignment.completed'
  | 'completion.voided'

export interface AuditEvent {
  id: string
  clinicId: string
  actorId: string | null
  domain: AuditDomain
  eventType: AuditEventType
  subjectType: AuditSubjectType
  subjectId: string
  occurredAt: string
  createdAt: string
  payload: Record<string, unknown> | null
}

export interface EmitAuditInput {
  clinicId: string
  actorId: string | null
  domain: AuditDomain
  eventType: AuditEventType
  subjectType: AuditSubjectType
  subjectId: string
  occurredAt?: string
  payload?: Record<string, unknown> | null
  targetClinicIds?: string[]
}
