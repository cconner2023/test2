import type { DecryptedSignalMessage } from './signal/transportTypes'
import type { OutsideEntityMessageEntry, MessageContent, OutsideEntityContent } from './signal/messageContent'
import { useMessagingStore } from '../stores/useMessagingStore'
import { saveMessage } from './signal/messageStore'
import type { ClinicMedic } from '../Types/SupervisorTestTypes'

export function fileOutsideEntityMessage(
  entry: OutsideEntityMessageEntry,
  peerId: string,
  userId: string,
  attached?: { content: MessageContent; preview: string },
): void {
  const mine = entry.dir === 'to_outside'
  const msg: DecryptedSignalMessage = {
    id: entry.id,
    senderId: mine ? userId : peerId,
    recipientId: mine ? peerId : userId,
    plaintext: attached?.preview ?? entry.text,
    content: attached?.content ?? { type: 'text', text: entry.text },
    messageType: 'message',
    createdAt: entry.created_at || new Date().toISOString(),
    readAt: new Date().toISOString(),
    status: mine ? 'sent' : undefined,
    originId: entry.id,
  }
  useMessagingStore.getState().addMessage(msg)
  void saveMessage(msg, userId).catch(() => {})
}

export function fileOutsideEntityAnchor(
  content: OutsideEntityContent,
  userId: string,
  clusterName: string,
): ClinicMedic {
  const store = useMessagingStore.getState()
  const now = new Date().toISOString()
  const anchor: DecryptedSignalMessage = {
    id: crypto.randomUUID(),
    senderId: userId,
    recipientId: content.entity_id,
    plaintext: 'Secure email sent',
    content,
    messageType: 'message',
    createdAt: now,
    readAt: now,
    status: 'sent',
    originId: crypto.randomUUID(),
  }
  store.addMessage(anchor)
  void saveMessage(anchor, userId).catch(() => {})
  const profile: ClinicMedic = {
    id: content.entity_id,
    firstName: content.recipient_email || content.from_label || 'Outside contact',
    lastName: null, middleInitial: null, rank: null, credential: null, avatarId: null,
    outsideFromLabel: content.from_label || clusterName,
  }
  store.setPeerProfile(profile)
  return profile
}
