

export interface StoredLocalIdentity {
  deviceId: string
  signingPublicKey: CryptoKey
  signingPrivateKey: CryptoKey
  dhPublicKey: CryptoKey
  dhPrivateKey: CryptoKey
  signingPublicKeyBase64: string
  dhPublicKeyBase64: string
  nextPreKeyId: number
  createdAt: string
}

export interface StoredPreKey {
  keyId: number
  publicKey: CryptoKey
  privateKey: CryptoKey
  publicKeyBase64: string
  createdAt: string
}

export interface StoredSignedPreKey {
  keyId: number
  publicKey: CryptoKey
  privateKey: CryptoKey
  publicKeyBase64: string
  signatureBase64: string
  createdAt: string
}

export interface StoredPeerIdentity {
  userId: string
  deviceId: string
  identityKey: string
  signingPublicKeyBase64: string
  dhPublicKeyBase64: string
  firstSeen: string
  verified: boolean
}


export interface PublicKeyBundle {
  userId: string
  deviceId: string
  identitySigningKey: string
  identityDhKey: string
  signedPreKey: {
    keyId: number
    publicKey: string
    signature: string
  }
  oneTimePreKeys: Array<{
    keyId: number
    publicKey: string
  }>
}


export interface RatchetKeyPair {
  publicKey: CryptoKey
  privateKey: CryptoKey
  publicKeyBase64: string
}

export interface RatchetState {
  dhSending: RatchetKeyPair
  dhReceiving: CryptoKey | null
  dhReceivingBase64: string | null
  rootKey: string
  sendingChainKey: string | null
  receivingChainKey: string | null
  sendingCount: number
  receivingCount: number
  previousSendingCount: number
  skippedKeys: Record<string, string | { key: string; ts: number }>
  previousReceivingDh?: string[]
}

export interface PendingPreKey {
  identitySigningKey: string
  identityDhKey: string
  ephemeralKey: string
  signedPreKeyId: number
  oneTimePreKeyId: number | null
}

export interface SessionState {
  state: RatchetState
  associatedData: string
  peerIdentityDhKey: string
  baseKey?: string
  pendingPreKey?: PendingPreKey
}

export interface StoredSession extends SessionState {
  peerId: string
  peerDeviceId: string
  sessionKey: string
  previousStates?: SessionState[]
  createdAt: string
  updatedAt: string
}


export interface MessageHeader {
  dh: string
  pn: number
  n: number
}

export interface EncryptedMessage {
  header: MessageHeader
  ciphertext: string
}

export interface InitialMessage {
  identitySigningKey: string
  identityDhKey: string
  ephemeralKey: string
  signedPreKeyId: number
  oneTimePreKeyId: number | null
  message: EncryptedMessage
}


export interface SenderKeyState {
  groupId: string
  memberId: string
  deviceId: string
  senderKeyId: string
  chainKey: string
  iteration: number
  signingPublicKey: string
  signingPrivateKey?: CryptoKey
  epoch?: number
  keyId?: string
  skippedKeys?: Record<number, { key: string; ts: number }>
  createdAt: string
}

export interface SenderKeyDistribution {
  type: 'sender-key-distribution'
  groupId: string
  memberId: string
  deviceId: string
  chainKey: string
  iteration: number
  signingPublicKey: string
  keyId?: string
  groupSecret?: string
  secretEpoch?: number
}

export interface SenderKeyMessage {
  groupId: string
  senderId: string
  senderDeviceId: string
  iteration: number
  keyId?: string
  ciphertext: string
  signature: string
}
