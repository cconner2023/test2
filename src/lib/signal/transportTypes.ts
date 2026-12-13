

export type SignalMessageType =
  | 'initial'
  | 'message'
  | 'request'
  | 'request-accepted'
  | 'sync'
  | 'delete'
  | 'receipt'
  | 'sender-key-distribution'
  | 'sender-key-message'
  | 'sender-key-request'
  | 'clinic-vault'
  | 'system'
  | 'call-signal'


export type DeviceRole = 'primary' | 'linked' | 'provisional'

export interface DeviceRegistrationResult {
  registered: boolean
  role?: DeviceRole
  hasPrimary?: boolean
  primaryDeviceId?: string | null
  error?: string
}

export interface SyncMessagePayload {
  forPeerId: string
  serialized: string
  originalMessageType: 'initial' | 'message' | 'request' | 'request-accepted' | 'delete' | 'sync'
  originalTimestamp: string
  originalMessageId: string
  forGroupId?: string
  originId?: string
}


export interface SignalKeyBundleRow {
  user_id: string
  device_id: string
  identity_signing_key: string
  identity_dh_key: string
  signed_pre_key_id: number
  signed_pre_key: string
  signed_pre_key_sig: string
  one_time_pre_keys: Array<{ keyId: number; publicKey: string }>
  updated_at: string
}


export interface PeerBundleRpcResult {
  userId: string
  deviceId: string
  identitySigningKey: string
  identityDhKey: string
  signedPreKeyId: number
  signedPreKey: string
  signedPreKeySig: string
  oneTimePreKey: { keyId: number; publicKey: string } | null
}


export interface SignalMessageRow {
  [key: string]: unknown
  id: string
  sender_id: string | null
  recipient_id: string
  sender_device_id: string | null
  recipient_device_id: string | null
  group_id: string | null
  origin_id: string | null
  message_type: SignalMessageType
  payload: Record<string, unknown>
  created_at: string
  read_at: string | null
}

export interface PeerDevice {
  deviceId: string
  deviceLabel: string | null
  lastActiveAt: string
}

export interface FanOutMessageInput {
  recipientDeviceId: string
  payload: Record<string, unknown>
  messageType: SignalMessageType
}


import type { MessageContent } from './messageContent'

export interface DecryptedSignalMessage {
  id: string
  senderId: string
  recipientId: string
  plaintext: string
  content?: MessageContent
  messageType: SignalMessageType
  createdAt: string
  readAt: string | null
  status?: 'sending' | 'sent' | 'delivered'
  deliveredTo?: string[]
  threadId?: string
  replyPreview?: string
  groupId?: string
  originId?: string
  reactions?: Record<string, string[]>
  _readSync?: { peerId: string; messageIds: string[]; readAt: string }
  _deletedRoot?: boolean
  _deliveryReceipt?: { messageIds: string[]; originIds?: string[]; deliveredAt: string }
}
