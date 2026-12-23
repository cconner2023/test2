import { createIdbSingleton } from './idbFactory'
import { withTimeout } from '../Utilities/withTimeout'
import { logError } from '../Utilities/ErrorHandler'
import { uint8ToBase64, base64ToUint8 } from './base64Utils'
import { aesGcmEncrypt, aesGcmDecrypt } from './aesGcm'
import { getBarcodeKey } from './cryptoService'
import { isEncryptedBarcode } from '../Utilities/barcodeCodec'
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
  sealedLabels?: string
}

type NoteLabels = Pick<SavedNote, 'symptomIcon' | 'symptomText' | 'dispositionType' | 'dispositionText'>
type StoredNote = Omit<SavedNote, keyof NoteLabels> & Partial<NoteLabels>

export const SAVED_NOTES_CAP = 5

interface SavedNotesDB extends DBSchema {
  notes: {
    key: string
    value: StoredNote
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

async function listFrom(db: IDBPDatabase<SavedNotesDB>, userId: string | null): Promise<StoredNote[]> {
  const all = await db.getAll('notes')
  return all
    .filter(n => n.userId === userId)
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
}

const KEY_WAIT_MS = 2000

const LOCKED_LABELS: NoteLabels = {
  symptomIcon: '',
  symptomText: 'Saved Note',
  dispositionType: '',
  dispositionText: '',
}

async function sealNote(note: StoredNote, key: CryptoKey): Promise<StoredNote> {
  const { symptomIcon, symptomText, dispositionType, dispositionText, ...rest } = note
  const labels = JSON.stringify({ symptomIcon, symptomText, dispositionType, dispositionText })
  const sealed = await aesGcmEncrypt(key, new TextEncoder().encode(labels))
  return { ...rest, sealedLabels: uint8ToBase64(sealed) }
}

async function openNote(row: StoredNote, key: CryptoKey | null): Promise<SavedNote> {
  const { sealedLabels, ...rest } = row
  if (!sealedLabels) return { ...LOCKED_LABELS, ...rest }
  if (!key) return { ...rest, ...LOCKED_LABELS, sealedLabels }
  try {
    const bytes = await aesGcmDecrypt(key, base64ToUint8(sealedLabels))
    return { ...rest, ...JSON.parse(new TextDecoder().decode(bytes)) as NoteLabels }
  } catch (e) {
    logError('savedNotes.openLabels', e)
    return { ...rest, ...LOCKED_LABELS }
  }
}

function needsSeal(row: StoredNote): boolean {
  return !row.sealedLabels && isEncryptedBarcode(row.encodedText)
}

async function sealClearRows(rows: StoredNote[], key: CryptoKey): Promise<void> {
  const sealed = await Promise.all(rows.map(r => sealNote(r, key)))
  await run('savedNotes.seal', async db => {
    const tx = db.transaction('notes', 'readwrite')
    for (const next of sealed) {
      const current = await tx.store.get(next.id)
      if (current && needsSeal(current) && current.savedAt === next.savedAt) await tx.store.put(next)
    }
    await tx.done
  })
}

export async function listSavedNotes(userId: string | null): Promise<SavedNote[]> {
  const rows = await run('savedNotes.list', db => listFrom(db, userId))
  const usesKey = rows.some(r => r.sealedLabels || needsSeal(r))
  const key = usesKey
    ? await withTimeout(getBarcodeKey(), KEY_WAIT_MS, 'savedNotes.key').catch(() => null)
    : null
  const clear = rows.filter(needsSeal)
  if (key && clear.length) {
    await sealClearRows(clear, key).catch(e => logError('savedNotes.seal', e))
  }
  return Promise.all(rows.map(r => openNote(r, key)))
}

export async function unlockSavedNote(note: SavedNote): Promise<SavedNote> {
  return note.sealedLabels ? openNote(note, await getBarcodeKey()) : note
}

export async function putSavedNote(note: SavedNote): Promise<SavedNote[]> {
  requestPersistence()
  let stored: StoredNote = note
  if (isEncryptedBarcode(note.encodedText)) {
    const key = await getBarcodeKey()
    if (!key) throw new Error('barcode key unavailable, saved note labels not sealed')
    stored = await sealNote(note, key)
  }
  const rows = await run('savedNotes.put', async db => {
    await db.put('notes', stored)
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
  const key = rows.some(r => r.sealedLabels) ? await getBarcodeKey() : null
  return Promise.all(rows.map(r => openNote(r, key)))
}

export function deleteSavedNote(id: string): Promise<void> {
  return run('savedNotes.delete', db => db.delete('notes', id))
}
