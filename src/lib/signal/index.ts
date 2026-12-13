

export type {
  StoredLocalIdentity,
  StoredPreKey,
  StoredSignedPreKey,
  StoredPeerIdentity,
  PublicKeyBundle,
  RatchetKeyPair,
  RatchetState,
  StoredSession,
  MessageHeader,
  EncryptedMessage,
  InitialMessage,
} from './types'


export type {
  SignalKeyBundleRow,
  PeerBundleRpcResult,
  SignalMessageRow,
  DecryptedSignalMessage,
  PeerDevice,
  FanOutMessageInput,
} from './transportTypes'


export type {
  MessageContent,
  TextContent,
  ImageContent,
  ParsedContent,
} from './messageContent'

export {
  serializeContent,
  parseMessageContent,
} from './messageContent'


export {
  uploadEncryptedAttachment,
  downloadDecryptedAttachment,
  attachmentIsLocal,
} from './attachmentService'

export type { UploadResult } from './attachmentService'


export {
  getLocalIdentity,
  generateLocalIdentity,
  ensureLocalIdentity,
  getLocalDeviceId,

  generatePreKeys,
  consumePreKey,
  getPreKeyCount,

  generateSignedPreKey,

  assemblePublicKeyBundle,

  storePeerIdentity,
  getPeerIdentity,
  markPeerVerified,

  importDhPublicKey,
  importSigningPublicKey,

  verifySignature,

  performDh,

  clearSignalKeys,
} from './keyManager'


export {
  createOutboundSession,
  processIncomingMessage,

  encryptMessage,

  hasSession,
  deleteSession,
  clearAllSessions,
} from './session'


export type { SignalTransport, SendMessageParams, SendBatchParams } from './transport'
export { TransportManager } from './transport'


export {
  registerDevice,
  unregisterDevice,
  fetchPeerDevices,
  getDeviceLabel,

  uploadKeyBundle,
  fetchPeerBundleForDevice,

  sendMessage,
  sendMessageFanOut,
  fetchUnreadMessages,
  markMessagesRead,
  fetchConversation,

  transportManager,
} from './signalService'

export { initSignalBundle } from './signalInit'


export { clearOutboundQueue } from './outboundQueue'


export {
  saveMessage,
  loadConversation,
  loadAllConversations,
  loadUnreadCounts,
  updateReadAt,
  updateMessageText,
  deleteMessages,
  clearMessageStore,
} from './messageStore'
