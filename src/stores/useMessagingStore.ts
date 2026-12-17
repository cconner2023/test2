
import { create } from 'zustand'
import { useShallow } from 'zustand/react/shallow'
import {
  loadAllConversations,
  getAllTombstones,
  getAllOriginTombstones,
  saveTombstone,
  deleteTombstone,
  deleteConversation as deleteConversationFromDb,
  deleteMessages as deleteMessagesFromDb,
  saveMessage,
  loadAllPeerProfiles,
  savePeerProfile,
  deletePeerProfile,
} from '../lib/signal/messageStore'
import { getLocalDeviceId } from '../lib/signal/keyManager'
import { createLogger } from '../Utilities/Logger'
import type { DecryptedSignalMessage } from '../lib/signal/transportTypes'
import type { GroupInfo } from '../lib/signal/groupTypes'
import type { ClinicMedic } from '../Types/SupervisorTestTypes'
import { SYSTEM_USER_ID, SYSTEM_PEER_PROFILE } from '../lib/signal/systemConstants'
import { serverNowIso } from '../lib/serverClock'

const logger = createLogger('MessagingStore')

function recomputeUnread(
  conversationKey: string,
  msgs: DecryptedSignalMessage[],
  userId: string | null,
  systemGroupIds: Set<string>,
): number {
  if (systemGroupIds.has(conversationKey)) return 0
  let count = 0
  for (const m of msgs) {
    const isIncoming = !userId || m.senderId !== userId
    if (isIncoming && !m.readAt && m.messageType !== 'request-accepted') count++
  }
  return count
}

export interface ConversationDeleteBound {
  through: string
  origins: string[]
}

const DELETE_BOUND_RECENT = 5

function inDeleteBound(m: DecryptedSignalMessage, throughMs: number, origins: Set<string>): boolean {
  if (m.originId && origins.has(m.originId)) return true
  return !(Date.parse(m.createdAt) > throughMs)
}


interface MessagingState {
  conversations: Record<string, DecryptedSignalMessage[]>
  unreadCounts: Record<string, number>
  groups: Record<string, GroupInfo>
  sendingMap: Record<string, boolean>
  deletedConversations: Record<string, string>
  deletedOrigins: Record<string, string>
  localDeviceId: string | null
  clinicDeviceId: string | null
  localUserId: string | null
  systemGroupIds: Set<string>
  hydrated: boolean
  pinnedConversationKeys: string[]
  peerProfiles: Record<string, ClinicMedic>
}


interface MessagingActions {
  addMessage: (msg: DecryptedSignalMessage) => void

  updateMessageStatus: (conversationKey: string, localId: string, serverId: string) => void

  updateMessageContent: (conversationKey: string, localId: string, content: DecryptedSignalMessage['content']) => void

  removeOptimisticMessage: (conversationKey: string, localId: string) => void

  markAsRead: (conversationKey: string, messageIds: string[], readAt: string) => void

  applyReadSync: (peerId: string, messageIds: string[], readAt: string) => void

  applyDeliveryReceipt: (params: { messageIds?: string[]; originIds?: string[]; deliveredBy?: string }) => string[]

  deleteMessages: (conversationKey: string, messageIds: string[]) => void

  applyReaction: (conversationKey: string, targetId: string, emoji: string, reactorId: string, remove: boolean) => void

  removeMessagesByOriginIds: (originIds: string[]) => void

  deleteConversation: (
    conversationKey: string,
    opts?: { bound?: ConversationDeleteBound; preserveAcceptance?: boolean },
  ) => Promise<ConversationDeleteBound>

  setConversations: (conversations: Record<string, DecryptedSignalMessage[]>) => void

  setSending: (conversationKey: string, isSending: boolean) => void

  setGroups: (groups: Record<string, GroupInfo>) => void

  addGroup: (group: GroupInfo) => void

  removeGroup: (groupId: string) => void

  setUnreadCount: (conversationKey: string, count: number) => void

  setLocalDeviceId: (id: string) => void

  setClinicDeviceId: (id: string | null) => void

  setSystemGroupIds: (ids: Set<string>) => void

  hydrateFromIdb: (userId: string) => Promise<void>

  togglePinConversation: (key: string) => void
  setPeerProfile: (profile: ClinicMedic) => void
  clearAll: () => void
}

export type MessagingStore = MessagingState & MessagingActions


export const useMessagingStore = create<MessagingStore>()((set, get) => ({
  conversations: {},
  unreadCounts: {},
  groups: {},
  sendingMap: {},
  deletedConversations: {},
  deletedOrigins: {},
  localDeviceId: null,
  clinicDeviceId: null,
  localUserId: null,
  systemGroupIds: new Set(),
  hydrated: false,
  pinnedConversationKeys: (() => {
    try {
      const raw = localStorage.getItem('beacon:pinnedConversations')
      return raw ? (JSON.parse(raw) as string[]) : []
    } catch { return [] }
  })(),
  peerProfiles: { [SYSTEM_USER_ID]: SYSTEM_PEER_PROFILE },


  addMessage: (msg) => {
    if (
      msg.messageType === 'sender-key-distribution' ||
      msg.messageType === 'sender-key-message' ||
      msg.messageType === 'sender-key-request'
    ) {
      return
    }
    const { deletedConversations, deletedOrigins, conversations, localUserId, systemGroupIds } = get()
    const userId = localUserId

    const conversationKey = msg.groupId ?? (userId && msg.senderId === userId ? msg.recipientId : msg.senderId)

    if (msg.originId && deletedOrigins[msg.originId]) return

    const tombstoneAt = deletedConversations[conversationKey]
    if (tombstoneAt) {
      if (msg.createdAt < tombstoneAt) {
        return
      }
      set(s => {
        const next = { ...s.deletedConversations }
        delete next[conversationKey]
        return { deletedConversations: next }
      })
      deleteTombstone(conversationKey).catch(() => {})
    }

    const existing = conversations[conversationKey] ?? []

    if (existing.some(m => m.id === msg.id)) return

    if (msg.originId && existing.some(m => m.originId === msg.originId)) return

    if (msg.messageType === 'request-accepted') {
      if (existing.some(m => m.messageType === 'request-accepted' && m.senderId === msg.senderId)) {
        return
      }
    }

    const updated = [...existing, msg].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    )

    set(s => {
      const unreadKey = conversationKey
      const isIncoming = !userId || msg.senderId !== userId
      const isSystemGroup = msg.groupId ? systemGroupIds.has(msg.groupId) : false
      const newUnread =
        isIncoming && !msg.readAt && !isSystemGroup && msg.messageType !== 'request-accepted'
          ? { ...s.unreadCounts, [unreadKey]: (s.unreadCounts[unreadKey] ?? 0) + 1 }
          : s.unreadCounts

      return {
        conversations: { ...s.conversations, [conversationKey]: updated },
        unreadCounts: newUnread,
      }
    })
  },

  updateMessageStatus: (conversationKey, localId, serverId) => {
    set(s => {
      const msgs = s.conversations[conversationKey]
      if (!msgs) return s
      const updated = msgs.map(m => {
        if (m.id !== localId) return m
        return { ...m, id: serverId, status: 'sent' as const }
      })
      return { conversations: { ...s.conversations, [conversationKey]: updated } }
    })
  },

  updateMessageContent: (conversationKey, localId, content) => {
    set(s => {
      const msgs = s.conversations[conversationKey]
      if (!msgs) return s
      const updated = msgs.map(m => m.id === localId ? { ...m, content } : m)
      return { conversations: { ...s.conversations, [conversationKey]: updated } }
    })
  },

  removeOptimisticMessage: (conversationKey, localId) => {
    set(s => {
      const msgs = s.conversations[conversationKey]
      if (!msgs) return s
      const filtered = msgs.filter(m => m.id !== localId)
      if (filtered.length === 0) {
        const next = { ...s.conversations }
        delete next[conversationKey]
        return { conversations: next }
      }
      return { conversations: { ...s.conversations, [conversationKey]: filtered } }
    })
  },

  markAsRead: (conversationKey, messageIds, readAt) => {
    const idSet = new Set(messageIds)
    set(s => {
      const msgs = s.conversations[conversationKey]
      if (!msgs) return s
      const updated = msgs.map(m => idSet.has(m.id) ? { ...m, readAt } : m)
      const unreadCounts = { ...s.unreadCounts }
      delete unreadCounts[conversationKey]
      return {
        conversations: { ...s.conversations, [conversationKey]: updated },
        unreadCounts,
      }
    })
  },

  applyReadSync: (peerId, messageIds, readAt) => {
    const idSet = new Set(messageIds)
    set(s => {
      const msgs = s.conversations[peerId]
      if (!msgs) return s
      const updated = msgs.map(m => idSet.has(m.id) ? { ...m, readAt } : m)
      const unreadCounts = { ...s.unreadCounts }
      const unread = recomputeUnread(peerId, updated, s.localUserId, s.systemGroupIds)
      if (unread > 0) unreadCounts[peerId] = unread
      else delete unreadCounts[peerId]
      return {
        conversations: { ...s.conversations, [peerId]: updated },
        unreadCounts,
      }
    })
  },

  applyDeliveryReceipt: ({ messageIds, originIds, deliveredBy }) => {
    const idSet = new Set(messageIds ?? [])
    const originSet = new Set(originIds ?? [])
    const affected: string[] = []
    set(s => {
      let changed = false
      const next = { ...s.conversations }
      for (const [peerId, msgs] of Object.entries(next)) {
        let convChanged = false
        const updated = msgs.map(m => {
          const match = (m.originId && originSet.has(m.originId)) || idSet.has(m.id)
          if (!match) return m
          affected.push(m.id)
          convChanged = true
          const deliveredTo = m.deliveredTo ?? []
          const nextDelivered = deliveredBy && !deliveredTo.includes(deliveredBy)
            ? [...deliveredTo, deliveredBy]
            : deliveredTo
          return { ...m, status: 'delivered' as const, deliveredTo: nextDelivered }
        })
        if (convChanged) {
          next[peerId] = updated
          changed = true
        }
      }
      return changed ? { conversations: next } : s
    })
    return affected
  },

  deleteMessages: (conversationKey, messageIds) => {
    const idSet = new Set(messageIds)
    set(s => {
      const existing = s.conversations[conversationKey]
      if (!existing) return s
      const filtered = existing.filter(m => !idSet.has(m.id))
      if (filtered.length === existing.length) return s
      const unreadCounts = { ...s.unreadCounts }
      if (filtered.length === 0) {
        const next = { ...s.conversations }
        delete next[conversationKey]
        delete unreadCounts[conversationKey]
        return { conversations: next, unreadCounts }
      }
      const unread = recomputeUnread(conversationKey, filtered, s.localUserId, s.systemGroupIds)
      if (unread > 0) unreadCounts[conversationKey] = unread
      else delete unreadCounts[conversationKey]
      return { conversations: { ...s.conversations, [conversationKey]: filtered }, unreadCounts }
    })
  },

  applyReaction: (conversationKey, targetId, emoji, reactorId, remove) => {
    set(s => {
      const msgs = s.conversations[conversationKey]
      if (!msgs) return s
      let changed = false
      const updated = msgs.map(m => {
        if (m.id !== targetId && m.originId !== targetId) return m
        changed = true
        const reactions: Record<string, string[]> = { ...(m.reactions ?? {}) }
        const set = new Set(reactions[emoji] ?? [])
        if (remove) set.delete(reactorId)
        else set.add(reactorId)
        if (set.size > 0) reactions[emoji] = Array.from(set)
        else delete reactions[emoji]
        return { ...m, reactions }
      })
      if (!changed) return s
      return { conversations: { ...s.conversations, [conversationKey]: updated } }
    })
  },

  removeMessagesByOriginIds: (originIds) => {
    if (originIds.length === 0) return
    const originSet = new Set(originIds)
    const deletedAt = serverNowIso()
    set(s => {
      const next: Record<string, DecryptedSignalMessage[]> = {}
      const unreadCounts = { ...s.unreadCounts }
      for (const [key, msgs] of Object.entries(s.conversations)) {
        const filtered = msgs.filter(m => !(m.originId && originSet.has(m.originId)))
        if (filtered.length !== msgs.length) {
          const unread = recomputeUnread(key, filtered, s.localUserId, s.systemGroupIds)
          if (filtered.length === 0 || unread === 0) delete unreadCounts[key]
          else unreadCounts[key] = unread
        }
        if (filtered.length > 0) next[key] = filtered
      }
      const deletedOrigins = { ...s.deletedOrigins }
      for (const o of originIds) if (!deletedOrigins[o]) deletedOrigins[o] = deletedAt
      return { conversations: next, unreadCounts, deletedOrigins }
    })
  },

  deleteConversation: async (conversationKey, opts) => {
    const deletedAt = serverNowIso()
    const { groups, localUserId } = get()
    const wasGroup = !!groups[conversationKey]
    const live = get().conversations[conversationKey] ?? []

    let bound: ConversationDeleteBound
    if (opts?.bound) {
      const origins = new Set(opts.bound.origins)
      let throughMs = Date.parse(opts.bound.through)
      for (const m of live) {
        if (m.originId && origins.has(m.originId)) throughMs = Math.max(throughMs, Date.parse(m.createdAt))
      }
      bound = {
        through: Number.isFinite(throughMs) ? new Date(throughMs).toISOString() : deletedAt,
        origins: opts.bound.origins,
      }
    } else {
      const sorted = [...live].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
      const newest = sorted.length > 0 ? Date.parse(sorted[sorted.length - 1].createdAt) : NaN
      bound = {
        through: Number.isFinite(newest) ? new Date(newest).toISOString() : deletedAt,
        origins: sorted
          .slice(-DELETE_BOUND_RECENT)
          .map(m => m.originId)
          .filter((o): o is string => !!o),
      }
    }
    const throughMs = Date.parse(bound.through)
    const boundOrigins = new Set(bound.origins)
    const removed = live.filter(m => inDeleteBound(m, throughMs, boundOrigins))
    const kept = live.filter(m => !inDeleteBound(m, throughMs, boundOrigins))

    const marker: DecryptedSignalMessage | null =
      opts?.preserveAcceptance && !wasGroup && localUserId
        && !kept.some(m => m.messageType === 'request-accepted')
        ? {
            id: crypto.randomUUID(),
            senderId: localUserId,
            recipientId: conversationKey,
            plaintext: '',
            messageType: 'request-accepted',
            createdAt: bound.through,
            readAt: bound.through,
          }
        : null
    const remaining = marker ? [marker, ...kept] : kept
    const dropProfile = !wasGroup && remaining.length === 0

    const stateOrigins = removed
      .map(m => m.originId)
      .filter((o): o is string => !!o)

    set(s => {
      const next = { ...s.conversations }
      if (remaining.length > 0) next[conversationKey] = remaining
      else delete next[conversationKey]
      const unread = { ...s.unreadCounts }
      const left = recomputeUnread(conversationKey, remaining, s.localUserId, s.systemGroupIds)
      if (left > 0) unread[conversationKey] = left
      else delete unread[conversationKey]
      const peerProfiles = !dropProfile ? s.peerProfiles : (() => {
        const p = { ...s.peerProfiles }
        delete p[conversationKey]
        return p
      })()
      const deletedOrigins = { ...s.deletedOrigins }
      for (const o of stateOrigins) deletedOrigins[o] = deletedAt
      return {
        conversations: next,
        unreadCounts: unread,
        peerProfiles,
        deletedConversations: { ...s.deletedConversations, [conversationKey]: bound.through },
        deletedOrigins,
      }
    })

    await saveTombstone(conversationKey, bound.through, deletedAt)
    const purgedOrigins = await deleteConversationFromDb(conversationKey, deletedAt, bound)
    if (marker && localUserId) {
      await saveMessage(marker, localUserId).catch(e =>
        logger.warn('Failed to persist acceptance marker:', e),
      )
    }
    if (purgedOrigins.length > 0) {
      set(s => {
        const deletedOrigins = { ...s.deletedOrigins }
        let changed = false
        for (const o of purgedOrigins) {
          if (!deletedOrigins[o]) { deletedOrigins[o] = deletedAt; changed = true }
        }
        return changed ? { deletedOrigins } : s
      })
    }
    if (dropProfile) {
      await deletePeerProfile(conversationKey).catch(e =>
        logger.warn('Failed to delete peer profile from IDB:', e),
      )
    }
    return bound
  },

  setConversations: (conversations) => {
    if (Object.keys(conversations).length === 0) return
    set({ conversations })
  },

  setSending: (conversationKey, isSending) => {
    set(s => ({
      sendingMap: isSending
        ? { ...s.sendingMap, [conversationKey]: true }
        : (() => {
            const next = { ...s.sendingMap }
            delete next[conversationKey]
            return next
          })(),
    }))
  },

  setGroups: (groups) => set({ groups }),

  addGroup: (group) => set(s => ({
    groups: { ...s.groups, [group.groupId]: group },
  })),

  removeGroup: (groupId) => set(s => {
    const groups = { ...s.groups }
    delete groups[groupId]
    const conversations = { ...s.conversations }
    delete conversations[groupId]
    return { groups, conversations }
  }),

  setUnreadCount: (conversationKey, count) => set(s => ({
    unreadCounts: { ...s.unreadCounts, [conversationKey]: count },
  })),

  setLocalDeviceId: (id) => set({ localDeviceId: id }),

  setClinicDeviceId: (id) => set({ clinicDeviceId: id }),

  setSystemGroupIds: (ids) => set({ systemGroupIds: ids }),

  hydrateFromIdb: async (userId) => {
    try {
      const [convos, tombstones, originTombstones, peerProfileList] = await Promise.all([
        loadAllConversations(),
        getAllTombstones(),
        getAllOriginTombstones(),
        loadAllPeerProfiles(),
      ])
      const peerProfiles: Record<string, ClinicMedic> = {}
      for (const p of peerProfileList) peerProfiles[p.id] = p

      const filtered: Record<string, DecryptedSignalMessage[]> = {}
      const staleControlPlaneIds: string[] = []
      const dropControlPlane = (msgs: DecryptedSignalMessage[]) =>
        msgs.filter(m => {
          if (m.messageType === 'sender-key-distribution' || m.messageType === 'sender-key-message') {
            staleControlPlaneIds.push(m.id)
            return false
          }
          if (m.content?.type === 'reaction' || m.plaintext === '[reaction]') {
            staleControlPlaneIds.push(m.id)
            return false
          }
          return true
        })
      for (const [key, msgs] of Object.entries(convos)) {
        const visible = dropControlPlane(msgs).filter(
          m => !(m.originId && originTombstones[m.originId]),
        )
        const tombstoneAt = tombstones[key]
        if (tombstoneAt) {
          const newer = visible.filter(m => m.createdAt >= tombstoneAt)
          if (newer.length > 0) filtered[key] = newer
        } else {
          filtered[key] = visible
        }
      }
      if (staleControlPlaneIds.length > 0) {
        deleteMessagesFromDb(staleControlPlaneIds).catch(() => {})
      }

      const current = get()
      let deviceId = current.localDeviceId
      if (!deviceId) {
        deviceId = await getLocalDeviceId()
      }

      set(s => {
        const merged = { ...filtered }
        for (const [key, msgs] of Object.entries(s.conversations)) {
          if (!merged[key]) {
            merged[key] = msgs
            continue
          }
          const ids = new Set(merged[key].map(m => m.id))
          const origins = new Set(merged[key].map(m => m.originId).filter(Boolean))
          for (const msg of msgs) {
            if (ids.has(msg.id)) continue
            if (msg.originId && origins.has(msg.originId)) continue
            merged[key].push(msg)
            ids.add(msg.id)
            if (msg.originId) origins.add(msg.originId)
          }
          merged[key].sort(
            (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
          )
        }

        const counts: Record<string, number> = {}
        for (const [key, msgs] of Object.entries(merged)) {
          const unread = recomputeUnread(key, msgs, userId, s.systemGroupIds)
          if (unread > 0) counts[key] = unread
        }

        return {
          conversations: Object.keys(merged).length > 0 ? merged : s.conversations,
          unreadCounts: counts,
          deletedConversations: tombstones,
          deletedOrigins: originTombstones,
          localDeviceId: deviceId ?? s.localDeviceId,
          localUserId: userId,
          peerProfiles: Object.keys(peerProfiles).length > 0
            ? { ...peerProfiles, ...s.peerProfiles }
            : s.peerProfiles,
          hydrated: true,
        }
      })

      logger.info(`Hydrated ${Object.keys(filtered).length} conversations from IDB`)
    } catch (err) {
      logger.warn('IDB hydration failed:', err)
      set({ hydrated: true })
    }
  },

  togglePinConversation: (key) => {
    const current = get().pinnedConversationKeys
    const next = current.includes(key)
      ? current.filter(k => k !== key)
      : [...current, key]
    set({ pinnedConversationKeys: next })
    try { localStorage.setItem('beacon:pinnedConversations', JSON.stringify(next)) } catch {}
  },

  setPeerProfile: (profile) => {
    set(s => ({ peerProfiles: { ...s.peerProfiles, [profile.id]: profile } }))
    savePeerProfile(profile).catch(() => {})
  },

  clearAll: () => {
    try { localStorage.removeItem('beacon:pinnedConversations') } catch {}
    set({
      conversations: {},
      unreadCounts: {},
      groups: {},
      sendingMap: {},
      deletedConversations: {},
      deletedOrigins: {},
      localDeviceId: null,
      clinicDeviceId: null,
      localUserId: null,
      systemGroupIds: new Set(),
      hydrated: false,
      pinnedConversationKeys: [],
      peerProfiles: { [SYSTEM_USER_ID]: SYSTEM_PEER_PROFILE },
    })
  },
}))


export function useConversation(key: string): DecryptedSignalMessage[] {
  return useMessagingStore(s => s.conversations[key] ?? [])
}

export function useUnreadCount(key: string): number {
  return useMessagingStore(s => s.unreadCounts[key] ?? 0)
}

export function selectTotalUnread(state: Pick<MessagingState, 'unreadCounts' | 'systemGroupIds'>): number {
  let total = 0
  for (const [key, count] of Object.entries(state.unreadCounts)) {
    if (!state.systemGroupIds.has(key)) total += count
  }
  return total
}

export function useTotalUnread(): number {
  return useMessagingStore(selectTotalUnread)
}

export function useIsSending(key: string): boolean {
  return useMessagingStore(s => s.sendingMap[key] ?? false)
}

export function useGroups(): Record<string, GroupInfo> {
  return useMessagingStore(useShallow(s => s.groups))
}

export { deleteMessagesFromDb }
