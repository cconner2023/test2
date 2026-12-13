
import type { AuditEvent } from './auditTypes'
import type { TrainingCompletionUI } from './trainingService'
import type { CompletionType, CompletionResult } from '../Types/database.types'
import type { StepResult } from '../Types/SupervisorTestTypes'
import { aliasTrainingItemId } from '../Data/trainingItemAlias'

type CType = 'read' | 'test' | 'assignment'

export function foldRowId(
  userId: string,
  trainingItemId: string,
  type: CType,
  eventId?: string,
): string {
  const base = `fold:${userId}:${trainingItemId}:${type}`
  return eventId ? `${base}#${eventId}` : base
}

export function parseFoldRowId(
  id: string,
): { userId: string; trainingItemId: string; completionType: CType; eventId: string | null } | null {
  if (!id.startsWith('fold:')) return null
  const rest = id.slice('fold:'.length)
  const firstColon = rest.indexOf(':')
  const lastColon = rest.lastIndexOf(':')
  if (firstColon < 0 || lastColon <= firstColon) return null
  const tail = rest.slice(lastColon + 1)
  const hash = tail.indexOf('#')
  return {
    userId: rest.slice(0, firstColon),
    trainingItemId: rest.slice(firstColon + 1, lastColon),
    completionType: (hash < 0 ? tail : tail.slice(0, hash)) as CType,
    eventId: hash < 0 ? null : tail.slice(hash + 1),
  }
}

function orderOldestFirst(events: AuditEvent[]): AuditEvent[] {
  return [...events].sort((a, b) => {
    const d = new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime()
    if (d !== 0) return d
    const c = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    return c !== 0 ? c : a.id.localeCompare(b.id)
  })
}

function slotFor(type: CType, eventId: string): string {
  return type === 'read' ? `read#${eventId}` : type
}

function makeRow(
  e: AuditEvent,
  item: string,
  type: CType,
  completed: boolean,
): TrainingCompletionUI {
  const p = e.payload ?? {}
  return {
    id: foldRowId(e.subjectId, item, type, type === 'read' ? e.id : undefined),
    userId: e.subjectId,
    trainingItemId: item,
    completionType: type as CompletionType,
    result: (p.result as CompletionResult) ?? 'GO',
    supervisorId: (p.supervisor_id as string | null) ?? e.actorId,
    stepResults: (p.step_results as StepResult[] | null) ?? null,
    supervisorNotes: (p.supervisor_notes as string | null) ?? null,
    dueDate: (p.due_date as string | null) ?? null,
    calendarOriginId: null,
    completedAt: completed ? e.occurredAt : null,
    createdAt: e.occurredAt,
    updatedAt: e.occurredAt,
    syncStatus: 'synced',
  }
}

export function foldTrainingState(events: AuditEvent[]): TrainingCompletionUI[] {
  const ordered = orderOldestFirst(events)

  const groups = new Map<string, Map<string, TrainingCompletionUI>>()
  const groupFor = (userId: string, item: string): Map<string, TrainingCompletionUI> => {
    const k = `${userId}:${item}`
    let g = groups.get(k)
    if (!g) { g = new Map(); groups.set(k, g) }
    return g
  }

  const dropAllReads = (g: Map<string, TrainingCompletionUI>) => {
    for (const slot of [...g.keys()]) if (slot.startsWith('read#')) g.delete(slot)
  }

  for (const e of ordered) {
    const raw = (e.payload?.training_item_id as string) || ''
    if (!raw) continue
    const item = aliasTrainingItemId(raw, e.occurredAt)
    const g = groupFor(e.subjectId, item)

    switch (e.eventType) {
      case 'read.recorded':
        g.set(slotFor('read', e.id), makeRow(e, item, 'read', true))
        break
      case 'test.graded':
        g.set('test', makeRow(e, item, 'test', true))
        break
      case 'assignment.created':
        g.set('assignment', makeRow(e, item, 'assignment', false))
        break
      case 'assignment.completed': {
        g.delete('assignment')
        const t: CType = (e.payload?.completion_type as CType) === 'test' ? 'test' : 'read'
        g.set(slotFor(t, e.id), makeRow(e, item, t, true))
        break
      }
      case 'completion.voided': {
        const t = e.payload?.completion_type as CType | undefined
        const target = e.payload?.event_id as string | undefined
        if (t === 'read' && target) g.delete(slotFor('read', target))
        else if (t === 'read') dropAllReads(g)
        else if (t) g.delete(t)
        else { dropAllReads(g); g.delete('test'); g.delete('assignment') }
        break
      }
      default:
        break
    }
  }

  const out: TrainingCompletionUI[] = []
  for (const g of groups.values()) for (const row of g.values()) out.push(row)
  return out
}


export function voidedTrainingEventIds(events: AuditEvent[]): Set<string> {
  const voided = new Set<string>()
  const live = new Map<string, Map<CType, Set<string>>>()
  const setFor = (key: string, type: CType): Set<string> => {
    let byType = live.get(key)
    if (!byType) { byType = new Map(); live.set(key, byType) }
    let ids = byType.get(type)
    if (!ids) { ids = new Set(); byType.set(type, ids) }
    return ids
  }
  const retire = (key: string, type: CType) => {
    const ids = live.get(key)?.get(type)
    if (!ids) return
    for (const id of ids) voided.add(id)
    ids.clear()
  }

  for (const e of orderOldestFirst(events)) {
    const raw = (e.payload?.training_item_id as string) || ''
    if (!raw) continue
    const key = `${e.subjectId}:${aliasTrainingItemId(raw, e.occurredAt)}`

    switch (e.eventType) {
      case 'read.recorded':
        setFor(key, 'read').add(e.id)
        break
      case 'test.graded':
        setFor(key, 'test').add(e.id)
        break
      case 'assignment.created':
        setFor(key, 'assignment').add(e.id)
        break
      case 'assignment.completed':
        setFor(key, (e.payload?.completion_type as CType) === 'test' ? 'test' : 'read').add(e.id)
        break
      case 'completion.voided': {
        const t = e.payload?.completion_type as CType | undefined
        const target = e.payload?.event_id as string | undefined
        if (t && target) {
          voided.add(target)
          live.get(key)?.get(t)?.delete(target)
        } else if (t) {
          retire(key, t)
        } else {
          retire(key, 'read'); retire(key, 'test'); retire(key, 'assignment')
        }
        break
      }
      default:
        break
    }
  }

  return voided
}

export function liveTrainingEvents(events: AuditEvent[]): AuditEvent[] {
  const voided = voidedTrainingEventIds(events)
  return voided.size === 0 ? events : events.filter((e) => !voided.has(e.id))
}


export interface FoldDiff {
  liveCount: number
  foldCount: number
  onlyLive: string[]
  onlyFold: string[]
  mismatched: { key: string; field: string; live: unknown; fold: unknown }[]
}

function logicalKey(c: { userId: string; trainingItemId: string; completionType: string }): string {
  return `${c.userId}:${c.trainingItemId}:${c.completionType}`
}

export function unionByLogicalKey(
  primary: TrainingCompletionUI[],
  secondary: TrainingCompletionUI[],
): TrainingCompletionUI[] {
  const out = new Map<string, TrainingCompletionUI>()
  for (const c of primary) out.set(logicalKey(c), c)
  for (const c of secondary) {
    const k = logicalKey(c)
    if (!out.has(k)) out.set(k, c)
  }
  return [...out.values()]
}

export function diffTrainingFold(
  live: TrainingCompletionUI[],
  fold: TrainingCompletionUI[],
): FoldDiff {
  const lm = new Map(live.map((c) => [logicalKey(c), c]))
  const fm = new Map(fold.map((c) => [logicalKey(c), c]))
  const onlyLive = [...lm.keys()].filter((k) => !fm.has(k))
  const onlyFold = [...fm.keys()].filter((k) => !lm.has(k))
  const mismatched: FoldDiff['mismatched'] = []
  for (const [k, lc] of lm) {
    const fc = fm.get(k)
    if (!fc) continue
    for (const field of ['result', 'completionType', 'supervisorId'] as const) {
      if ((lc[field] ?? null) !== (fc[field] ?? null)) {
        mismatched.push({ key: k, field, live: lc[field], fold: fc[field] })
      }
    }
  }
  return { liveCount: live.length, foldCount: fold.length, onlyLive, onlyFold, mismatched }
}
