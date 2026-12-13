import { createIdbSingleton } from './idbFactory'
import { withTimeout } from '../Utilities/withTimeout'
import { logError } from '../Utilities/ErrorHandler'
import type { DBSchema, IDBPDatabase } from 'idb'

export interface SavedNote {
  id: string
  userId: string | null
  kind?: 'medic' | 'provider' | 'tc3'
  encodedText: string
  symptomIcon: string
  symptomText: string
  dispositionType: string
  dispositionText: string
  savedAt: string
}

export const SAVED_NOTES_CAP = 5

interface SavedNotesDB extends DBSchema {
  notes: {
    key: string
    value: SavedNote
    indexes: { 'by-savedAt': string }
  }
}

const { getDb, reset } = createIdbSingleton<SavedNotesDB>('beacon-saved-notes', 1, {
  upgrade(db) {
    const store = db.createObjectStore('notes', { keyPath: 'id' })
    store.createIndex('by-savedAt', 'savedAt')
  },
})

const IDB_TIMEOUT_MS = 5000

async function run<T>(label: string, op: (db: IDBPDatabase<SavedNotesDB>) => Promise<T>): Promise<T> {
  try {
    return await withTimeout(getDb().then(op), IDB_TIMEOUT_MS, label)
  } catch (e) {
    logError(`${label} (retrying)`, e)
    reset()
    return withTimeout(getDb().then(op), IDB_TIMEOUT_MS, label)
  }
}

let persistRequested = false
function requestPersistence(): void {
  if (persistRequested) return
  persistRequested = true
  navigator.storage?.persist?.().catch(() => { })
}

async function listFrom(db: IDBPDatabase<SavedNotesDB>, userId: string | null): Promise<SavedNote[]> {
  const all = await db.getAll('notes')
  return all
    .filter(n => n.userId === userId)
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
}

export function listSavedNotes(userId: string | null): Promise<SavedNote[]> {
  return run('savedNotes.list', db => listFrom(db, userId))
}

export function putSavedNote(note: SavedNote): Promise<SavedNote[]> {
  requestPersistence()
  return run('savedNotes.put', async db => {
    await db.put('notes', note)
    if (!(await db.get('notes', note.id))) throw new Error('saved note did not persist')
    const list = await listFrom(db, note.userId)
    const overflow = list.slice(SAVED_NOTES_CAP)
    if (overflow.length) {
      const tx = db.transaction('notes', 'readwrite')
      await Promise.all(overflow.map(n => tx.store.delete(n.id)))
      await tx.done
    }
    return list.slice(0, SAVED_NOTES_CAP)
  })
}

export function deleteSavedNote(id: string): Promise<void> {
  return run('savedNotes.delete', db => db.delete('notes', id))
}
