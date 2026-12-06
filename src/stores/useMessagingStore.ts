/**
 * useMessagingStore — Zustand store for all messaging state.
 *
 * Replaces the useState + Context pattern in useMessages.ts.
 * Provides granular selectors so consumers only re-render on the
 * slice of state they actually need.
 *
 * State is hydrated from IndexedDB via hydrateFromIdb().
 * Tombstones are loaded at hydration time and respected on every
 * addMessage call — this is the primary guard against resurrection.
 */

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

/**
 * Recompute the unread count for a single conversation from the messages that
 * remain in state. Mirrors the counting predicate in addMessage (incoming,
 * unread, non-system-group, not a request-accepted control row). Used by the
 * message-delete paths so deleting an unread message — or the last message in a
 * conversation — reconciles unreadCounts instead of leaving an orphaned tally
 * that the nav badge (useTotalUnread) keeps summing with no row left to open.
 */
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

/**
 * How far a conversation delete reaches, modelled on Signal's linked-device
 * delete: everything created at or before `through` (the newest message the
 * deleting device held, not the wall clock), plus the deleting device's newest
 * few messages by originId. A device applying a synced delete late must not
 * touch messages that arrived after it, and a wall-clock cutoff also dropped
 * replies whenever the deleting device's clock ran ahead of the server's.
 */
export interface ConversationDeleteBound {
  through: string
  origins: string[]
}

/** Signal sends a handful of the newest message identifiers; same here. */
const DELETE_BOUND_RECENT = 5

function inDeleteBound(m: DecryptedSignalMessage, throughMs: number, origins: Set<string>): boolean {
  if (m.originId && origins.has(m.originId)) return true
  return !(Date.parse(m.createdAt) > throughMs)
}

// ── State shape ────────────────────────────────────────────────────────────

interface MessagingState {
  /** All conversations keyed by peerId or groupId, messages sorted oldest-first. */
  conversations: Record<string, DecryptedSignalMessage[]>
  /** Unread count per peer/group. */
  unreadCounts: Record<string, number>
  /** Group metadata keyed by groupId. */
  groups: Record<string, GroupInfo>
  /** Per-conversation sending flags (replaces the single global boolean). */
  sendingMap: Record<string, boolean>
  /** Tombstones: conversationKey → deletedAt ISO string.
   *  Messages with createdAt < deletedAt are suppressed. */
  deletedConversations: Record<string, string>
  /** Per-origin tombstones: originId → deletedAt ISO string. The canonical,
   *  createdAt-independent delete identity. Mirrors messageStore's
   *  originTombstones so addMessage can suppress a deleted message synchronously
   *  (symmetric with saveMessage's IDB guard) — otherwise a vault/realtime echo
   *  renders in the live store while IDB refuses it ("shows but not saved"). */
  deletedOrigins: Record<string, string>
  /** Local device ID — loaded async from keyManager. */
  localDeviceId: string | null
  /** Clinic device ID — set after clinic device init. */
  clinicDeviceId: string | null
  /** Local user ID — set during hydration for correct incoming/outgoing checks. */
  localUserId: string | null
  /** Group IDs that are system-managed (e.g. clinic vault) — excluded from unread totals. */
  systemGroupIds: Set<string>
  /** True once the initial IDB hydration is complete. */
  hydrated: boolean
  /** Conversation keys pinned by the user — persisted to localStorage. */
  pinnedConversationKeys: string[]
  /** Profile cache for every user we've messaged — cluster-agnostic, persisted to IDB.
   *  Populated by email-lookup success and by inbound-envelope-from-unknown-sender.
   *  Read by every name-resolution consumer alongside useClinicMedics. */
  peerProfiles: Record<string, ClinicMedic>
}

// ── Actions ────────────────────────────────────────────────────────────────

interface MessagingActions {
  /**
   * Add a message to state with tombstone guard.
   * - If a tombstone exists and msg.createdAt < deletedAt → skip.
   * - If a tombstone exists and msg.createdAt >= deletedAt → clear tombstone (genuinely new).
   */
  addMessage: (msg: DecryptedSignalMessage) => void

  /** Update message ID and status after server confirms (optimistic → confirmed). */
  updateMessageStatus: (conversationKey: string, localId: string, serverId: string) => void

  /** Update an optimistic message's content field (e.g. after upload completes). */
  updateMessageContent: (conversationKey: string, localId: string, content: DecryptedSignalMessage['content']) => void

  /** Remove an optimistic message (on send failure). */
  removeOptimisticMessage: (conversationKey: string, localId: string) => void

  /** Mark messages from a peer as read (local state only — IDB/network handled by hook). */
  markAsRead: (conversationKey: string, messageIds: string[], readAt: string) => void

  /** Apply a remote read-sync: update readAt on specific messages and clear unread. */
  applyReadSync: (peerId: string, messageIds: string[], readAt: string) => void

  /** Fold a delivery receipt onto outgoing messages. Matches by originId
   *  (shared across the group fan-out) or id, unions the delivering member into
   *  each message's deliveredTo delta cache, and sets status 'delivered'.
   *  Returns the in-state message ids affected so the caller can persist. */
  applyDeliveryReceipt: (params: { messageIds?: string[]; originIds?: string[]; deliveredBy?: string }) => string[]

  /** Remove messages from state by their IDs. */
  deleteMessages: (conversationKey: string, messageIds: string[]) => void

  /**
   * Fold an emoji reaction onto a target message's `reactions` map. The target
   * is matched by originId (preferred, shared across fan-out copies) or id.
   * No-op if the target isn't in state. Reactions never become bubbles — this
   * is the only ingress that mutates them.
   */
  applyReaction: (conversationKey: string, targetId: string, emoji: string, reactorId: string, remove: boolean) => void

  /** Remove messages from all conversations by originId. */
  removeMessagesByOriginIds: (originIds: string[]) => void

  /**
   * Delete a conversation's history up to a bound (see ConversationDeleteBound).
   * Local delete: the bound is computed from what this device holds and
   * returned so the caller can sync it to own devices. Synced delete: pass the
   * other device's bound; messages newer than it survive.
   * preserveAcceptance keeps a local request-accepted marker so the request
   * handshake is not re-run with a peer already accepted (1:1 only).
   */
  deleteConversation: (
    conversationKey: string,
    opts?: { bound?: ConversationDeleteBound; preserveAcceptance?: boolean },
  ) => Promise<ConversationDeleteBound>

  /** Bulk-set conversations (for hydration). Does NOT overwrite with empty. */
  setConversations: (conversations: Record<string, DecryptedSignalMessage[]>) => void

  /** Set per-conversation sending flag. */
  setSending: (conversationKey: string, isSending: boolean) => void

  /** Set the full groups map. */
  setGroups: (groups: Record<string, GroupInfo>) => void

  /** Add or update a single group. */
  addGroup: (group: GroupInfo) => void

  /** Remove a group and its conversation from state. */
  removeGroup: (groupId: string) => void

  /** Set unread count for a single conversation. */
  setUnreadCount: (conversationKey: string, count: number) => void

  /** Set the local device ID. */
  setLocalDeviceId: (id: string) => void

  /** Set the clinic device ID. */
  setClinicDeviceId: (id: string | null) => void

  /** Set system group IDs (e.g. clinic vault group) — excluded from unread totals. */
  setSystemGroupIds: (ids: Set<string>) => void

  /**
   * Load conversations and tombstones from IndexedDB.
   * Respects tombstones: filters out messages created before deletedAt.
   * Also attempts to load the local device ID if not yet set.
   */
  hydrateFromIdb: (userId: string) => Promise<void>

  /** Toggle pin state for a conversation key — persists to localStorage. */
  togglePinConversation: (key: string) => void
  /** Upsert a single peer profile and persist to IDB. Cluster-agnostic. */
  setPeerProfile: (profile: ClinicMedic) => void
  /** Full reset — called on sign-out. */
  clearAll: () => void
}

export type MessagingStore = MessagingState & MessagingActions

// ── Store ──────────────────────────────────────────────────────────────────

export const useMessagingStore = create<MessagingStore>()((set, get) => ({
  // ── Initial state ──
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
  // Synthetic 'System' profile is always present so any messageType='system'
  // (or any senderId === SYSTEM_USER_ID) resolves to "System" in name/avatar
  // lookups without requiring a profiles row (the sentinel has none — see
  // migration 20260522b_system_identity.sql).
  peerProfiles: { [SYSTEM_USER_ID]: SYSTEM_PEER_PROFILE },

  // ── Actions ──

  addMessage: (msg) => {
    // Control-plane transport types are never user-visible conversation
    // content. Normal receive paths already drop them (useSignalMessages
    // decryptRow returns null for 'sender-key-distribution'; 'sender-key-message'
    // is transformed to 'message' before reaching here). This is a store-boundary
    // backstop so no path — a stale cached bundle, an offline-queue replay, a
    // future drain branch — can ever render the raw sender-key-distribution JSON
    // (chainKey/signingPublicKey) as a chat bubble.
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

    // Origin tombstone guard — symmetric with messageStore.saveMessage's IDB
    // guard. A message whose originId was deleted (individual OR conversation
    // delete) must never re-enter the live store, even via a vault drain /
    // realtime echo whose createdAt >= the conversation tombstone. Origin IDs
    // are unique UUIDs, so this only ever suppresses the exact deleted message.
    // Checked BEFORE the conversation-tombstone clear logic so a resurrected
    // origin can't clear the conversation tombstone. Without this, the message
    // renders in the conversation while saveMessage refuses it to IDB — the
    // "shows in the conversation but not in the actual messages" ghost.
    if (msg.originId && deletedOrigins[msg.originId]) return

    const tombstoneAt = deletedConversations[conversationKey]
    if (tombstoneAt) {
      if (msg.createdAt < tombstoneAt) {
        // Pre-deletion message — suppress
        return
      }
      // Post-deletion message — genuinely new, clear tombstone
      set(s => {
        const next = { ...s.deletedConversations }
        delete next[conversationKey]
        return { deletedConversations: next }
      })
      deleteTombstone(conversationKey).catch(() => {})
    }

    const existing = conversations[conversationKey] ?? []

    // Deduplicate by ID
    if (existing.some(m => m.id === msg.id)) return

    // Deduplicate by originId
    if (msg.originId && existing.some(m => m.originId === msg.originId)) return

    // Deduplicate request-accepted by sender (fan-out creates one per device)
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
      // Recompute rather than clear — messages newer than the other device's
      // read stay unread here.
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
          // Union the delivering member into the persisted delta cache.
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
      if (filtered.length === existing.length) return s // nothing removed
      // Reconcile unreadCounts: deleting an unread message must decrement the
      // tally, and emptying the conversation must drop the key entirely —
      // otherwise the nav badge stays stuck on a conversation with no row.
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
          // This conversation lost at least one message — reconcile its unread
          // tally so a deleted-unread / emptied conversation can't strand the
          // nav badge on a conversation with no row left to open.
          const unread = recomputeUnread(key, filtered, s.localUserId, s.systemGroupIds)
          if (filtered.length === 0 || unread === 0) delete unreadCounts[key]
          else unreadCounts[key] = unread
        }
        if (filtered.length > 0) next[key] = filtered
      }
      // Always mirror the origin tombstones into state (symmetric with the IDB
      // originTombstone written by the delete path) so a subsequent vault /
      // realtime echo of the same message is suppressed by addMessage — even if
      // the message wasn't currently in live state.
      const deletedOrigins = { ...s.deletedOrigins }
      for (const o of originIds) if (!deletedOrigins[o]) deletedOrigins[o] = deletedAt
      return { conversations: next, unreadCounts, deletedOrigins }
    })
  },

  deleteConversation: async (conversationKey, opts) => {
    // deletedAt is the wall clock: it stamps origin tombstones and the
    // tombstone's recordedAt (30-day expiry). The suppression cutoff is the
    // bound's `through`, which can be older.
    const deletedAt = serverNowIso()
    const { groups, localUserId } = get()
    const wasGroup = !!groups[conversationKey]
    const live = get().conversations[conversationKey] ?? []

    let bound: ConversationDeleteBound
    if (opts?.bound) {
      // Synced delete. A listed origin may sit here under a later createdAt than
      // on the deleting device (own sends arrive by sync stamped with the
      // sending device's clock), so widen `through` to cover it; otherwise every
      // message after that point on this device would survive the delete.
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
        // Nothing loaded (e.g. deleting a request that was never opened): fall
        // back to the wall clock, the old behaviour.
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

    // The marker carries acceptance across the delete. createdAt === through so
    // it passes every tombstone guard (all are strict `<`) without counting as a
    // post-deletion message, which would clear the tombstone in addMessage.
    // Every list, preview, search and bubble path already hides request-accepted.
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
    // Signal keeps the contact when a chat is deleted. Drop the cached profile
    // only when nothing at all is left for this peer.
    const dropProfile = !wasGroup && remaining.length === 0

    // Origins currently in live state — tombstone them immediately so a
    // same-session vault/realtime echo can't resurrect the conversation before
    // the async IDB purge folds in the complete set below.
    const stateOrigins = removed
      .map(m => m.originId)
      .filter((o): o is string => !!o)

    // Write tombstone to state and IDB immediately (offline-safe)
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
    // deleteConversationFromDb writes a per-origin tombstone for every message
    // it purges (the durable delete identity) and returns those origins.
    const purgedOrigins = await deleteConversationFromDb(conversationKey, deletedAt, bound)
    // After the purge, or the purge would take the marker with it.
    if (marker && localUserId) {
      await saveMessage(marker, localUserId).catch(e =>
        logger.warn('Failed to persist acceptance marker:', e),
      )
    }
    // Fold in any origins that were in IDB but not live state (partial load).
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

      // Filter out conversations that have active tombstones
      const filtered: Record<string, DecryptedSignalMessage[]> = {}
      // Control-plane transport types a pre-guard build may have persisted to
      // IDB. addMessage guards the live receive path, but hydration loads
      // straight from IDB and bypasses it — without this, stale
      // sender-key-distribution / sender-key-message rows render as raw-JSON
      // chat bubbles after logout/refresh even though the wire is clean.
      // Reaction content (messageType 'message', content.type 'reaction',
      // plaintext '[reaction]') is the same class of leak: the live receive
      // path folds reactions onto the target row out-of-band and returns
      // BEFORE addMessage/saveMessage, so they are never persisted today —
      // but a pre-fold build saved them as bubbles, and the real reaction
      // state already rides the target row. Drop the standalone '[reaction]'
      // cruft on hydrate. Collect all ids to purge from IDB so they don't accumulate.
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
        // Drop control-plane cruft AND any message whose originId is tombstoned
        // (defensive: a pre-fix build, or saveMessage racing the tombstone, may
        // have persisted a since-deleted message — the origin tombstone is the
        // durable delete identity and outranks the coarse conversation gate).
        const visible = dropControlPlane(msgs).filter(
          m => !(m.originId && originTombstones[m.originId]),
        )
        const tombstoneAt = tombstones[key]
        if (tombstoneAt) {
          // Keep only messages genuinely newer than the tombstone
          const newer = visible.filter(m => m.createdAt >= tombstoneAt)
          if (newer.length > 0) filtered[key] = newer
        } else {
          filtered[key] = visible
        }
      }
      if (staleControlPlaneIds.length > 0) {
        deleteMessagesFromDb(staleControlPlaneIds).catch(() => {})
      }

      // Load localDeviceId if not yet set
      const current = get()
      let deviceId = current.localDeviceId
      if (!deviceId) {
        deviceId = await getLocalDeviceId()
      }

      set(s => {
        // Merge: IDB data + any messages already in state (from concurrent catch-up)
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

        // Derive unread from the merged, tombstone-filtered set — a raw IDB
        // count includes tombstoned rows (ghost badge with nothing to open) and
        // drops increments from a concurrent catch-up.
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

// ── Selectors (exported as hooks) ─────────────────────────────────────────

/** Single conversation array for a given key. Stable reference when unchanged. */
export function useConversation(key: string): DecryptedSignalMessage[] {
  return useMessagingStore(s => s.conversations[key] ?? [])
}

/** Unread count for a single conversation. */
export function useUnreadCount(key: string): number {
  return useMessagingStore(s => s.unreadCounts[key] ?? 0)
}

/** Sum of all unread counts across non-system conversations.
 *  Used for nav badge — only re-renders when total changes.
 *  Automatically excludes systemGroupIds stored in the store. */
export function useTotalUnread(): number {
  return useMessagingStore(s => {
    let total = 0
    for (const [key, count] of Object.entries(s.unreadCounts)) {
      if (!s.systemGroupIds.has(key)) total += count
    }
    return total
  })
}

/** Per-conversation sending flag. */
export function useIsSending(key: string): boolean {
  return useMessagingStore(s => s.sendingMap[key] ?? false)
}

/** Full groups map. Uses useShallow to prevent re-renders on reference churn. */
export function useGroups(): Record<string, GroupInfo> {
  return useMessagingStore(useShallow(s => s.groups))
}

/** Delete specific messages from IDB (exposed for hook use). */
export { deleteMessagesFromDb }
