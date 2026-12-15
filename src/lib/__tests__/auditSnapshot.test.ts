import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LocalAuditLog } from '../offlineDb'

const state = vi.hoisted(() => ({ rows: [] as unknown[] }))

vi.mock('../offlineDb', () => ({
  getAllLocalAuditLogs: async () => state.rows,
  getLocalAuditLog: async () => undefined,
  saveLocalAuditLog: async () => {},
  deleteLocalAuditLog: async () => {},
}))
vi.mock('../propertyEventStore', () => ({
  addAuditTombstone: async () => {},
  loadAuditTombstones: async () => new Set<string>(),
}))
vi.mock('../signal/signalService', () => ({}))
vi.mock('../signal/clinicSession', () => ({}))

import { applyAuditTombstones, snapshotAuditEvents } from '../auditRouting'
import { withClinicSendLock } from '../clinicFanOut'

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString()

function row(id: string, event_type: string, age: number, clinic_id = 'c1'): LocalAuditLog {
  return {
    id, clinic_id, originId: id, actor_id: null, domain: 'property', event_type,
    subject_type: 'item', subject_id: 'i1', occurred_at: daysAgo(age), created_at: daysAgo(age),
    payload: null, _sync_status: 'synced', _sync_retry_count: 0,
    _last_sync_error: null, _last_sync_error_message: null,
  } as LocalAuditLog
}

describe('snapshotAuditEvents', () => {
  beforeEach(() => { state.rows = [] })

  it('keeps local rows that the vault lost', async () => {
    state.rows = [row('a', 'item.created', 5), row('b', 'pmcs.clear', 2)]
    const kept = await snapshotAuditEvents('c1', new Set())
    expect(kept.map(r => r.id)).toEqual(['a', 'b'])
  })

  it('keeps an old creation and drops an old move', async () => {
    state.rows = [row('a', 'item.created', 400), row('m', 'item.moved', 400)]
    expect((await snapshotAuditEvents('c1')).map(r => r.id)).toEqual(['a'])
  })

  it('omits deleted rows and other clinics', async () => {
    state.rows = [row('dead', 'pmcs.clear', 1), row('x', 'pmcs.clear', 1, 'c2')]
    await applyAuditTombstones(['dead'])
    expect(await snapshotAuditEvents('c1', new Set())).toEqual([])
  })
})

describe('withClinicSendLock', () => {
  it('runs sends to one clinic in order and continues after a failure', async () => {
    const log: string[] = []
    const first = withClinicSendLock('c1', async () => {
      await new Promise(r => setTimeout(r, 20))
      log.push('first')
      throw new Error('x')
    }).catch(() => log.push('caught'))
    const second = withClinicSendLock('c1', async () => { log.push('second') })
    await Promise.all([first, second])
    expect(log.indexOf('first')).toBeLessThan(log.indexOf('second'))
  })
})
