/**
 * TypeScript types for Signal Protocol Supabase transport layer.
 *
 * These map to the `signal_key_bundles` and `signal_messages` tables
 * and the `consume_peer_bundle` RPC return shape.
 */

// ---- Protocol Message Types ----

/** All wire-level message types in the Signal transport layer. */
export type SignalMessageType =
  | 'initial'                   // X3DH key exchange (first message to a new device)
  | 'message'                   // User-visible chat message
  | 'request'                   // Contact/group request
  | 'request-accepted'          // Contact/group request acceptance
  | 'sync'                      // Multi-device sync (own devices only)
  | 'delete'                    // Delete-for-everyone
  | 'receipt'                   // Delivery receipt (not user-visible, no push notification)
  | 'sender-key-distribution'   // Sender key distribution via 1:1 pairwise session
  | 'sender-key-message'        // Group message encrypted with sender key (pre-encrypted, no Double Ratchet)
  | 'sender-key-request'        // Retry-receipt: recipient asks sender to re-distribute its sender key for a group (control-plane, never user-visible)
  | 'clinic-vault'              // Clinic entity shared-key message (symmetric AES, no Signal session required)
  | 'system'                    // System-authored notice (dev-only insert; renders as centered card, no reply)
  | 'call-signal'               // WebRTC call signaling (offer/answer/ice/hangup/decline) — control-plane, never user-visible, decrypted-through-session like sender-key-distribution

// ---- Device Hierarchy ----

export type DeviceRole = 'primary' | 'linked' | 'provisional'

export interface DeviceRegistrationResult {
  registered: boolean
  role?: DeviceRole
  hasPrimary?: boolean
  primaryDeviceId?: string | null
  error?: string
}

export interface SyncMessagePayload {
  forPeerId: string           // peer this message belongs to
  serialized: string          // serializeContent() output
  originalMessageType: 'initial' | 'message' | 'request' | 'request-accepted' | 'delete' | 'sync'
  originalTimestamp: string
  originalMessageId: string   // for dedup on receiving device
  forGroupId?: string         // group this message belongs to (if group message)
  originId?: string           // shared origin UUID for delete-for-everyone
}

// ---- Key Bundle Row (signal_key_bundles) ----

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

// ---- consume_peer_bundle RPC result ----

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

// ---- Message Row (signal_messages) ----

export interface SignalMessageRow {
  [key: string]: unknown
  id: string
  sender_id: string | null   // nullable (sealed sender — not stored in DB)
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

/** A registered device for a peer (returned by fetch_peer_devices RPC). */
export interface PeerDevice {
  deviceId: string
  deviceLabel: string | null
  lastActiveAt: string
}

/** Input for one device-specific message in a fan-out send. */
export interface FanOutMessageInput {
  recipientDeviceId: string
  payload: Record<string, unknown>
  messageType: SignalMessageType
}

// ---- Decrypted message surfaced to the UI ----

import type { MessageContent } from './messageContent'

export interface DecryptedSignalMessage {
  id: string
  senderId: string
  recipientId: string
  plaintext: string
  /** Structured content (text or image). Populated after parsing the decrypted payload. */
  content?: MessageContent
  messageType: SignalMessageType
  createdAt: string
  readAt: string | null
  /** Delivery status for outgoing messages (undefined = legacy, rendered as 'sent'; incoming messages are always undefined). */
  status?: 'sending' | 'sent' | 'delivered'
  /** Member userIds that have acknowledged delivery of this outgoing message.
   *  Accumulated incrementally from delivery receipts (a persisted delta cache —
   *  never re-fetched from the server) and matched by originId across the group
   *  fan-out. For 1:1 this holds 0 or 1 entry; for groups it drives "delivered
   *  to N/M". Absent on incoming messages. */
  deliveredTo?: string[]
  /** Root message ID this message is a reply to (thread ID). */
  threadId?: string
  /** Short preview of the root message text (for display without lookup). */
  replyPreview?: string
  /** Group ID if this is a group message (null/undefined = 1:1). */
  groupId?: string
  /** Shared origin UUID across all fan-out copies (for delete-for-everyone). */
  originId?: string
  /** Emoji reactions folded onto this message: emoji code → reactor userIds.
   *  Populated out-of-band by incoming `reaction` content (never a bubble);
   *  persists with the message row and survives reload. */
  reactions?: Record<string, string[]>
  /** Populated on read-sync messages — signals that peer's messages were read on another device. */
  _readSync?: { peerId: string; messageIds: string[]; readAt: string }
  _deletedRoot?: boolean
  /** Present when this message is a delivery receipt (not a user-visible message).
   *  originIds are the shared fan-out identities of the acked messages — the
   *  sender matches on these so EVERY group member's receipt lands on the right
   *  message (messageIds are per-recipient row ids, kept for back-compat). */
  _deliveryReceipt?: { messageIds: string[]; originIds?: string[]; deliveredAt: string }
}
