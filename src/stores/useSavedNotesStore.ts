
import { create } from 'zustand'
import { listSavedNotes, putSavedNote, deleteSavedNote, type SavedNote } from '../lib/savedNotesDb'
import { decodeSavedNote, savedNoteErrorMessage } from '../Utilities/savedNoteCodec'
import { emitErrorToast } from '../lib/errorFeedback'
import { logError } from '../Utilities/ErrorHandler'
import { getBarcodeKey } from '../lib/cryptoService'

let onlineRetryArmed = false

function reloadWhenUnlocked(userId: string | null): void {
  const reload = () => {
    const s = useSavedNotesStore.getState()
    if (s.ownerId === userId) void s.load(userId)
  }
  void getBarcodeKey().then(key => {
    if (key) { reload(); return }
    if (onlineRetryArmed) return
    onlineRetryArmed = true
    window.addEventListener('online', () => {
      onlineRetryArmed = false
      const s = useSavedNotesStore.getState()
      void s.load(s.ownerId)
    }, { once: true })
  }).catch(e => logError('useSavedNotesStore.unlock', e))
}

interface SavedNotesState {
  notes: SavedNote[]
  ownerId: string | null
  hydrated: boolean
  load: (userId: string | null) => Promise<void>
  save: (note: Omit<SavedNote, 'id' | 'savedAt'> & { id?: string }) => Promise<string | null>
  remove: (id: string) => Promise<void>
}

export const useSavedNotesStore = create<SavedNotesState>((set, get) => ({
  notes: [],
  ownerId: null,
  hydrated: false,

  load: async (userId) => {
    set({ ownerId: userId })
    try {
      const notes = await listSavedNotes(userId)
      if (get().ownerId === userId) {
        set({ notes })
        if (notes.some(n => n.sealedLabels)) reloadWhenUnlocked(userId)
      }
    } catch (e) {
      logError('useSavedNotesStore.load', e)
    } finally {
      if (get().ownerId === userId) set({ hydrated: true })
    }
  },

  save: async (note) => {
    try {
      await decodeSavedNote(note)
    } catch (e) {
      logError('useSavedNotesStore.save.verify', e)
      emitErrorToast('Note not saved', savedNoteErrorMessage(e, 'This note could not be verified. Copy or export it before closing.'))
      return null
    }
    try {
      const id = note.id ?? crypto.randomUUID()
      const notes = await putSavedNote({ ...note, id, savedAt: new Date().toISOString() })
      if (get().ownerId === note.userId) set({ notes })
      return id
    } catch (e) {
      logError('useSavedNotesStore.save', e)
      emitErrorToast('Note not saved', 'Device storage did not respond. Try again, or copy/export the note before closing.')
      return null
    }
  },

  remove: async (id) => {
    set(s => ({ notes: s.notes.filter(n => n.id !== id) }))
    try {
      await deleteSavedNote(id)
    } catch (e) {
      logError('useSavedNotesStore.remove', e)
      void get().load(get().ownerId)
    }
  },
}))
