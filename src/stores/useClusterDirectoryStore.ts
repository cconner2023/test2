
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { fetchClusterDirectory, type ClusterDirectoryEntry } from '../lib/clusterDirectoryService'
import { useAuthStore } from './useAuthStore'
import { useInvalidationStore } from './useInvalidationStore'

interface ClusterDirectoryState {
  userId: string | null
  entries: Record<string, ClusterDirectoryEntry>
  hydrate: () => Promise<void>
  patchNickname: (clinicId: string, nickname: string | null) => void
  clear: () => void
}

let inflight: Promise<void> | null = null

export const useClusterDirectoryStore = create<ClusterDirectoryState>()(
  persist(
    (set, get) => ({
      userId: null,
      entries: {},

      hydrate: () => {
        if (inflight) return inflight
        const userId = useAuthStore.getState().user?.id ?? null
        if (!userId) return Promise.resolve()
        if (get().userId !== userId) set({ userId, entries: {} })
        inflight = (async () => {
          const res = await fetchClusterDirectory()
          if (!res.ok) return
          if (useAuthStore.getState().user?.id !== userId) return
          const entries: Record<string, ClusterDirectoryEntry> = {}
          for (const e of res.data) entries[e.id] = e
          set({ userId, entries })
        })().finally(() => { inflight = null })
        return inflight
      },

      patchNickname: (clinicId, nickname) =>
        set((s) => {
          const cur = s.entries[clinicId]
          if (!cur) return s
          return { entries: { ...s.entries, [clinicId]: { ...cur, nickname } } }
        }),

      clear: () => set({ userId: null, entries: {} }),
    }),
    {
      name: 'cluster-directory',
      partialize: (s) => ({ userId: s.userId, entries: s.entries }),
    },
  ),
)

queueMicrotask(() => {
  let lastUserId: string | null = useAuthStore.getState().user?.id ?? null
  if (lastUserId) void useClusterDirectoryStore.getState().hydrate()

  useAuthStore.subscribe((s) => {
    const id = s.user?.id ?? null
    if (id === lastUserId) return
    lastUserId = id
    if (id) void useClusterDirectoryStore.getState().hydrate()
    else useClusterDirectoryStore.getState().clear()
  })

  let lastClinicsGen = useInvalidationStore.getState().generations.clinics
  useInvalidationStore.subscribe((s) => {
    if (s.generations.clinics === lastClinicsGen) return
    lastClinicsGen = s.generations.clinics
    void useClusterDirectoryStore.getState().hydrate()
  })
})
