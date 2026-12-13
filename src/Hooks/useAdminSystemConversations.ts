import { useMemo } from 'react'
import { useMessagingStore } from '../stores/useMessagingStore'
import { SYSTEM_USER_ID } from '../lib/signal/systemIdentity'
import type { DecryptedSignalMessage } from '../lib/signal/transportTypes'
import type { ClinicMedic } from '../Types/SupervisorTestTypes'

export interface AdminSystemConversation {
  peerId: string
  peerProfile: ClinicMedic | null
  lastMessage: DecryptedSignalMessage
  lastAt: string
  unreadCount: number
}

export function isSystemMessage(msg: DecryptedSignalMessage): boolean {
  return msg.messageType === 'system' || msg.recipientId === SYSTEM_USER_ID
}

export function isOutsideOriginCard(msg: DecryptedSignalMessage): boolean {
  const t = msg.content?.type
  return t === 'intake_request' || t === 'outside_message' || t === 'oncall_call'
}

export function useAdminSystemConversations(): AdminSystemConversation[] {
  const conversations = useMessagingStore(s => s.conversations)
  const peerProfiles = useMessagingStore(s => s.peerProfiles)
  const unreadCounts = useMessagingStore(s => s.unreadCounts)

  return useMemo(() => {
    const out: AdminSystemConversation[] = []
    for (const [peerId, msgs] of Object.entries(conversations)) {
      if (peerId === SYSTEM_USER_ID) continue
      let last: DecryptedSignalMessage | null = null
      for (const m of msgs) {
        if (!isSystemMessage(m)) continue
        if (isOutsideOriginCard(m)) continue
        if (!last || m.createdAt > last.createdAt) last = m
      }
      if (!last) continue
      out.push({
        peerId,
        peerProfile: peerProfiles[peerId] ?? null,
        lastMessage: last,
        lastAt: last.createdAt,
        unreadCount: unreadCounts[peerId] ?? 0,
      })
    }
    out.sort((a, b) => (a.lastAt < b.lastAt ? 1 : a.lastAt > b.lastAt ? -1 : 0))
    return out
  }, [conversations, peerProfiles, unreadCounts])
}
