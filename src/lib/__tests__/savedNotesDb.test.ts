import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ rows: new Map<string, any>(), key: null as CryptoKey | null }))

vi.mock('../idbFactory', () => ({
  createIdbSingleton: () => {
    const store = {
      get: async (id: string) => h.rows.get(id),
      put: async (v: any) => { h.rows.set(v.id, structuredClone(v)) },
      delete: async (id: string) => { h.rows.delete(id) },
    }
    const db = {
      getAll: async () => [...h.rows.values()],
      get: async (_: string, id: string) => store.get(id),
      put: async (_: string, v: any) => store.put(v),
      delete: async (_: string, id: string) => store.delete(id),
      transaction: () => ({ store, done: Promise.resolve() }),
    }
    return { getDb: async () => db, reset: () => {}, destroy: async () => {} }
  },
}))
vi.mock('../cryptoService', () => ({ getBarcodeKey: async () => h.key }))
vi.mock('../../Utilities/ErrorHandler', () => ({ logError: vi.fn() }))

import { listSavedNotes, putSavedNote, unlockSavedNote, SAVED_NOTES_CAP, type SavedNote } from '../savedNotesDb'

const LABELS = { symptomIcon: 'A-1', symptomText: 'Sore throat | é', dispositionType: 'CAT II', dispositionText: 'See provider' }
const note = (id: string, encodedText = 'enc:AAAA', n = 1): SavedNote => ({
  id, userId: 'u', kind: 'medic', encodedText, savedAt: `2026-01-0${n}T00:00:00.000Z`, ...LABELS,
})
const raw = () => JSON.stringify([...h.rows.values()])

beforeEach(async () => {
  h.rows.clear()
  h.key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
})

describe('savedNotesDb labels', () => {
  it('stores no clear label and reads the labels back', async () => {
    expect((await putSavedNote(note('a')))[0]).toEqual(note('a'))
    for (const v of Object.values(LABELS)) expect(raw()).not.toContain(v)
    expect(await listSavedNotes('u')).toEqual([note('a')])
  })

  it('seals an old clear row on the first list', async () => {
    h.rows.set('a', note('a'))
    expect(await listSavedNotes('u')).toEqual([note('a')])
    expect(raw()).not.toContain('Sore throat')
    expect(await listSavedNotes('u')).toEqual([note('a')])
  })

  it('shows a locked label with no key, then unlocks', async () => {
    await putSavedNote(note('a'))
    const key = h.key
    h.key = null
    const [locked] = await listSavedNotes('u')
    expect(locked.symptomText).toBe('Saved Note')
    expect(locked.sealedLabels).toBeTruthy()
    h.key = key
    expect(await unlockSavedNote(locked)).toEqual(note('a'))
  })

  it('does not save clear labels when an encrypted note has no key', async () => {
    h.key = null
    await expect(putSavedNote(note('a'))).rejects.toThrow()
    expect(h.rows.size).toBe(0)
  })

  it('keeps a guest plaintext note without a key', async () => {
    h.key = null
    expect(await putSavedNote(note('a', 'plain'))).toEqual([note('a', 'plain')])
  })

  it('keeps the cap', async () => {
    for (let i = 1; i <= SAVED_NOTES_CAP + 1; i++) await putSavedNote(note(String(i), 'enc:AAAA', i))
    expect(h.rows.size).toBe(SAVED_NOTES_CAP)
    expect(h.rows.has('1')).toBe(false)
  })
})
