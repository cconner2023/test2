
import { createLogger } from '../../Utilities/Logger'
import { uint8ToBase64, base64ToUint8 } from '../../Utilities/textCodec'
import { ensureLocalIdentity, storePeerIdentity, getPeerIdentity, getPreKeyCount, generatePreKeys, assemblePublicKeyBundle } from './keyManager'
import * as store from './keyStore'
import { x3dhInitiate, x3dhRespond } from './x3dh'
import { initSender, initReceiver, ratchetEncrypt, ratchetDecrypt, DuplicateMessageError } from './ratchet'
import { importDhPublicKey } from './keyManager'
import { seal, unseal } from './sealedSender'
import { uploadKeyBundle, fetchPublishedIdentities } from './signalService'
import { SYSTEM_USER_ID } from './systemConstants'
import { SIGNAL } from '../constants'
import type { SealedEnvelope, SenderCertificate } from './sealedSender'
import type {
  PublicKeyBundle,
  StoredSession,
  SessionState,
  PendingPreKey,
  StoredLocalIdentity,
  EncryptedMessage,
  InitialMessage,
} from './types'

export { DuplicateMessageError }

const logger = createLogger('SignalSession')


let _replenishPromise: Promise<void> | null = null

async function replenishPreKeysIfNeeded(myUserId: string): Promise<void> {
  if (_replenishPromise) return _replenishPromise
  _replenishPromise = (async () => {
    try {
      const currentCount = await getPreKeyCount()
      const threshold = Math.floor(SIGNAL.PREKEY_BATCH_SIZE / 2)
      if (currentCount >= threshold) return

      const needed = SIGNAL.PREKEY_BATCH_SIZE - currentCount
      await generatePreKeys(needed)

      const identity = await ensureLocalIdentity()
      const bundle = await assemblePublicKeyBundle(myUserId, identity.deviceId)
      if (!bundle) {
        logger.warn('replenishPreKeysIfNeeded: could not assemble bundle after generating pre-keys')
        return
      }

      await uploadKeyBundle(bundle)
      logger.info(`Pre-key pool replenished: generated ${needed}, uploaded updated bundle`)
    } catch (err) {
      logger.warn('replenishPreKeysIfNeeded failed', err)
    }
  })().finally(() => { _replenishPromise = null })
  return _replenishPromise
}


export class NoSessionError extends Error {
  readonly peerId: string
  readonly peerDeviceId: string

  constructor(peerId: string, peerDeviceId: string) {
    super(`No session with ${peerId}:${peerDeviceId}`)
    this.peerId = peerId
    this.peerDeviceId = peerDeviceId
    this.name = 'NoSessionError'
  }
}

export class SessionMismatchError extends Error {
  readonly peerId: string
  readonly peerDeviceId: string

  constructor(peerId: string, peerDeviceId: string) {
    super(`No session with ${peerId}:${peerDeviceId} could decrypt the message`)
    this.peerId = peerId
    this.peerDeviceId = peerDeviceId
    this.name = 'SessionMismatchError'
  }
}


function makeSessionKey(peerId: string, peerDeviceId: string): string {
  return `${peerId}:${peerDeviceId}`
}


const sessionCache = new Map<string, StoredSession>()

const sessionLocks = new Map<string, Promise<void>>()

function withSessionLock<T>(sessionKey: string, fn: () => Promise<T>): Promise<T> {
  const prev = sessionLocks.get(sessionKey) ?? Promise.resolve()
  let release!: () => void
  const next = new Promise<void>((resolve) => { release = resolve })
  sessionLocks.set(sessionKey, next)
  return prev.then(() => fn()).finally(() => {
    if (sessionLocks.get(sessionKey) === next) sessionLocks.delete(sessionKey)
    release()
  })
}

async function getSession(peerId: string, peerDeviceId: string): Promise<StoredSession | null> {
  const key = makeSessionKey(peerId, peerDeviceId)
  const cached = sessionCache.get(key)
  if (cached) return cached

  const stored = await store.loadSession(key)
  if (stored) {
    sessionCache.set(key, stored)
    return stored
  }

  const legacy = await store.loadSession(peerId)
  if (legacy) {
    const migrated: StoredSession = {
      ...legacy,
      peerDeviceId,
      sessionKey: key,
    }
    sessionCache.set(key, migrated)
    await store.saveSession(migrated)
    await store.deleteSession(peerId).catch(() => {})
    logger.info(`Migrated legacy session for ${peerId} → ${key}`)
    return migrated
  }

  return null
}

async function persistSession(session: StoredSession): Promise<void> {
  sessionCache.set(session.sessionKey, session)
  await store.saveSession(session)
}


const MAX_PREVIOUS_STATES = 10

function currentOf(record: StoredSession): SessionState {
  return {
    state: record.state,
    associatedData: record.associatedData,
    peerIdentityDhKey: record.peerIdentityDhKey,
    baseKey: record.baseKey,
    pendingPreKey: record.pendingPreKey,
  }
}

function allStates(record: StoredSession | null): SessionState[] {
  return record ? [currentOf(record), ...(record.previousStates ?? [])] : []
}

function makeRecord(
  peerId: string,
  peerDeviceId: string,
  current: SessionState,
  previous: SessionState[],
  createdAt?: string,
): StoredSession {
  const now = new Date().toISOString()
  return {
    peerId,
    peerDeviceId,
    sessionKey: makeSessionKey(peerId, peerDeviceId),
    state: current.state,
    associatedData: current.associatedData,
    peerIdentityDhKey: current.peerIdentityDhKey,
    baseKey: current.baseKey,
    pendingPreKey: current.pendingPreKey,
    previousStates: previous.slice(0, MAX_PREVIOUS_STATES),
    createdAt: createdAt ?? now,
    updatedAt: now,
  }
}



async function verifySenderIdentity(
  senderUuid: string,
  senderDeviceId: string,
  cert: SenderCertificate,
  rowSenderId?: string,
): Promise<void> {
  if (senderUuid === SYSTEM_USER_ID) {
    if (rowSenderId !== SYSTEM_USER_ID) {
      throw new Error('SYSTEM certificate on a row not sent by SYSTEM — rejecting')
    }
    return
  }

  const known = await getPeerIdentity(senderUuid, senderDeviceId)
  if (
    known &&
    known.signingPublicKeyBase64 === cert.senderIdentitySigningKey &&
    known.dhPublicKeyBase64 === cert.senderIdentityDhKey
  ) {
    return
  }

  const published = await fetchPublishedIdentities(senderUuid)
  if (!published.ok) {
    throw new Error(`Cannot verify sender identity for ${senderUuid}: ${published.error}`)
  }
  const match = published.data.some(
    k => k.signing === cert.senderIdentitySigningKey && k.dh === cert.senderIdentityDhKey,
  )
  if (!match) {
    throw new Error(`Sender identity for ${senderUuid} is not published — rejecting certificate`)
  }
}


export async function createOutboundSession(
  peerId: string,
  peerDeviceId: string,
  peerBundle: PublicKeyBundle,
  firstMessage: string,
  senderUuid: string
): Promise<SealedEnvelope & { identityKeyChanged?: boolean }> {
  const identity = await ensureLocalIdentity()

  return withSessionLock(makeSessionKey(peerId, peerDeviceId), async () => {
  const x3dh = await x3dhInitiate(identity, peerBundle)

  const trustStatus = await storePeerIdentity(
    peerId,
    peerDeviceId,
    peerBundle.identitySigningKey,
    peerBundle.identityDhKey
  )

  let identityKeyChanged = false
  if (trustStatus === 'changed') {
    logger.warn(
      `WARNING: Identity key changed for peer ${peerId} device ${peerDeviceId} ` +
      `during outbound session creation. The peer may have reinstalled or this ` +
      `could indicate a security issue.`
    )
    identityKeyChanged = true
  }

  const peerSpk = await importDhPublicKey(peerBundle.signedPreKey.publicKey)
  const ratchetState = await initSender(
    x3dh.sharedSecret,
    peerSpk,
    peerBundle.signedPreKey.publicKey
  )

  const plaintext = new TextEncoder().encode(firstMessage)
  const { state, message } = await ratchetEncrypt(
    ratchetState, plaintext, x3dh.associatedData
  )

  const pendingPreKey: PendingPreKey = {
    identitySigningKey: identity.signingPublicKeyBase64,
    identityDhKey: identity.dhPublicKeyBase64,
    ephemeralKey: x3dh.ephemeralPublicKeyBase64,
    signedPreKeyId: x3dh.signedPreKeyId,
    oneTimePreKeyId: x3dh.oneTimePreKeyId,
  }

  const existing = await getSession(peerId, peerDeviceId)
  await persistSession(makeRecord(
    peerId,
    peerDeviceId,
    {
      state,
      associatedData: uint8ToBase64(x3dh.associatedData),
      peerIdentityDhKey: peerBundle.identityDhKey,
      baseKey: x3dh.ephemeralPublicKeyBase64,
      pendingPreKey,
    },
    allStates(existing),
  ))

  const initialMessage: InitialMessage = { ...pendingPreKey, message }

  logger.info(`Outbound session created with peer ${peerId} device ${peerDeviceId}`)

  const envelope = await seal(
    initialMessage as unknown as Record<string, unknown>,
    senderUuid,
    identity,
    peerId,
    peerBundle.identityDhKey
  )

  return { ...envelope, identityKeyChanged }
  })
}


export async function encryptMessage(
  peerId: string,
  peerDeviceId: string,
  plaintext: string,
  senderUuid: string
): Promise<SealedEnvelope> {
  const identity = await ensureLocalIdentity()
  return withSessionLock(makeSessionKey(peerId, peerDeviceId), async () => {
    const session = await getSession(peerId, peerDeviceId)
    if (!session) {
      throw new Error(`No session with peer ${peerId} device ${peerDeviceId}`)
    }

    if (!session.peerIdentityDhKey) {
      throw new Error(`Session with ${peerId}:${peerDeviceId} has no peerIdentityDhKey — re-initiate session`)
    }

    const ad = base64ToUint8(session.associatedData)
    const plaintextBytes = new TextEncoder().encode(plaintext)
    const { state, message } = await ratchetEncrypt(session.state, plaintextBytes, ad)

    await persistSession({
      ...session,
      state,
      updatedAt: new Date().toISOString(),
    })

    const inner: InitialMessage | EncryptedMessage = session.pendingPreKey
      ? { ...session.pendingPreKey, message }
      : message

    return seal(
      inner as unknown as Record<string, unknown>,
      senderUuid,
      identity,
      peerId,
      session.peerIdentityDhKey
    )
  })
}

export async function sealForPeerDevice(
  peerId: string,
  peerDeviceId: string,
  inner: Record<string, unknown>,
  senderUuid: string,
  peerDhKeyFallback?: string,
): Promise<SealedEnvelope> {
  const identity = await ensureLocalIdentity()
  const session = await getSession(peerId, peerDeviceId)
  const peerDhKey = session?.peerIdentityDhKey ?? peerDhKeyFallback
  if (!peerDhKey) {
    throw new Error(`sealForPeerDevice: no identity DH key for ${peerId}:${peerDeviceId}`)
  }
  return seal(inner, senderUuid, identity, peerId, peerDhKey)
}

export async function unsealOnly(
  envelope: SealedEnvelope,
  myUuid: string,
  senderDeviceId: string,
  rowSenderId?: string,
): Promise<{ inner: Record<string, unknown>; senderUuid: string }> {
  const identity = await ensureLocalIdentity()
  const { inner, senderUuid, cert } = await unseal(
    envelope,
    myUuid,
    identity.dhPrivateKey,
    identity.dhPublicKeyBase64,
  )
  await verifySenderIdentity(senderUuid, senderDeviceId, cert, rowSenderId)
  return { inner, senderUuid }
}


async function decryptInitial(
  identity: StoredLocalIdentity,
  senderUuid: string,
  senderDeviceId: string,
  existing: StoredSession | null,
  initial: InitialMessage,
): Promise<{ record: StoredSession; plaintext: Uint8Array; newHandshake: boolean }> {
  const states = allStates(existing)
  const matchIdx = states.findIndex(s => s.baseKey === initial.ephemeralKey)

  if (matchIdx >= 0) {
    const matched = states[matchIdx]
    const { state, plaintext } = await ratchetDecrypt(
      matched.state, initial.message, base64ToUint8(matched.associatedData),
    )
    const record = makeRecord(
      senderUuid, senderDeviceId,
      { ...matched, state, pendingPreKey: undefined },
      states.filter((_, i) => i !== matchIdx),
      existing?.createdAt,
    )
    return { record, plaintext, newHandshake: false }
  }

  for (let i = 0; i < states.length; i++) {
    const legacy = states[i]
    if (legacy.baseKey) continue
    try {
      const { state, plaintext } = await ratchetDecrypt(
        legacy.state, initial.message, base64ToUint8(legacy.associatedData),
      )
      const record = makeRecord(
        senderUuid, senderDeviceId,
        { ...legacy, state, baseKey: initial.ephemeralKey, pendingPreKey: undefined },
        states.filter((_, j) => j !== i),
        existing?.createdAt,
      )
      return { record, plaintext, newHandshake: false }
    } catch (e) {
      if (e instanceof DuplicateMessageError) throw e
    }
  }

  const signedPreKey = await store.loadSignedPreKey(initial.signedPreKeyId)
  if (!signedPreKey) {
    throw new Error(`Signed pre-key ${initial.signedPreKeyId} not found`)
  }

  let oneTimePreKeyPair = null
  if (initial.oneTimePreKeyId !== null) {
    const otpk = await store.loadPreKey(initial.oneTimePreKeyId)
    if (!otpk) {
      throw new Error(`One-time pre-key ${initial.oneTimePreKeyId} not found`)
    }
    oneTimePreKeyPair = { publicKey: otpk.publicKey, privateKey: otpk.privateKey }
  }

  const x3dh = await x3dhRespond(
    identity,
    { publicKey: signedPreKey.publicKey, privateKey: signedPreKey.privateKey },
    oneTimePreKeyPair,
    initial.identityDhKey,
    initial.ephemeralKey
  )

  const ratchetState = await initReceiver(x3dh.sharedSecret, {
    publicKey: signedPreKey.publicKey,
    privateKey: signedPreKey.privateKey,
    publicKeyBase64: signedPreKey.publicKeyBase64,
  })

  const { state, plaintext } = await ratchetDecrypt(ratchetState, initial.message, x3dh.associatedData)

  if (initial.oneTimePreKeyId !== null) {
    await store.removePreKey(initial.oneTimePreKeyId)
  }

  const record = makeRecord(
    senderUuid, senderDeviceId,
    {
      state,
      associatedData: uint8ToBase64(x3dh.associatedData),
      peerIdentityDhKey: initial.identityDhKey,
      baseKey: initial.ephemeralKey,
    },
    states,
    existing?.createdAt,
  )
  return { record, plaintext, newHandshake: true }
}

async function decryptWithRecord(
  senderUuid: string,
  senderDeviceId: string,
  existing: StoredSession | null,
  encMsg: EncryptedMessage,
): Promise<{ record: StoredSession; plaintext: Uint8Array }> {
  if (!existing) {
    throw new NoSessionError(senderUuid, senderDeviceId)
  }
  const states = allStates(existing)
  for (let i = 0; i < states.length; i++) {
    const candidate = states[i]
    try {
      const { state, plaintext } = await ratchetDecrypt(
        candidate.state, encMsg, base64ToUint8(candidate.associatedData),
      )
      const record = makeRecord(
        senderUuid, senderDeviceId,
        { ...candidate, state, pendingPreKey: undefined },
        states.filter((_, j) => j !== i),
        existing.createdAt,
      )
      return { record, plaintext }
    } catch (e) {
      if (e instanceof DuplicateMessageError) throw e
    }
  }
  throw new SessionMismatchError(senderUuid, senderDeviceId)
}

export async function processIncomingMessage(
  senderDeviceId: string,
  envelope: SealedEnvelope,
  myUuid: string,
  rowSenderId?: string,
): Promise<{ plaintext: string; senderUuid: string; identityKeyChanged?: boolean }> {
  const identity = await ensureLocalIdentity()

  const { inner, senderUuid, cert } = await unseal(
    envelope,
    myUuid,
    identity.dhPrivateKey,
    identity.dhPublicKeyBase64
  )

  return withSessionLock(makeSessionKey(senderUuid, senderDeviceId), async () => {
    await verifySenderIdentity(senderUuid, senderDeviceId, cert, rowSenderId)

    const existing = await getSession(senderUuid, senderDeviceId)
    let record: StoredSession
    let plaintext: Uint8Array

    if ('identitySigningKey' in inner) {
      const initial = inner as unknown as InitialMessage
      if (
        initial.identityDhKey !== cert.senderIdentityDhKey ||
        initial.identitySigningKey !== cert.senderIdentitySigningKey
      ) {
        throw new Error('Initial message identity does not match sender certificate')
      }
      const opened = await decryptInitial(identity, senderUuid, senderDeviceId, existing, initial)
      record = opened.record
      plaintext = opened.plaintext
      if (opened.newHandshake) {
        replenishPreKeysIfNeeded(myUuid).catch(() => {})
        logger.info(`Inbound session created with peer ${senderUuid} device ${senderDeviceId}`)
      }
    } else {
      const opened = await decryptWithRecord(senderUuid, senderDeviceId, existing, inner as unknown as EncryptedMessage)
      record = opened.record
      plaintext = opened.plaintext
    }

    await persistSession(record)

    const trustStatus = await storePeerIdentity(
      senderUuid,
      senderDeviceId,
      cert.senderIdentitySigningKey,
      cert.senderIdentityDhKey
    )
    const identityKeyChanged = trustStatus === 'changed'
    if (identityKeyChanged) {
      logger.warn(
        `WARNING: Identity key changed for peer ${senderUuid} device ${senderDeviceId} ` +
        `during incoming message processing. The peer may have reinstalled or this ` +
        `could indicate a security issue.`
      )
    }

    return { plaintext: new TextDecoder().decode(plaintext), senderUuid, identityKeyChanged }
  })
}


export interface VaultDecryptKeys {
  dhPrivateKey: CryptoKey
  dhPublicKeyBase64: string
  signedPreKeys: Array<{ keyId: number; publicKey: CryptoKey; privateKey: CryptoKey; publicKeyBase64: string }>
  preKeys: Array<{ keyId: number; publicKey: CryptoKey; privateKey: CryptoKey }>
}

const legacyVaultSessions = new Map<string, { state: StoredSession['state']; ad: Uint8Array }>()

export async function openVaultEnvelope(
  senderDeviceId: string,
  envelope: SealedEnvelope,
  myUuid: string,
  keys: VaultDecryptKeys,
  rowSenderId?: string,
): Promise<{ plaintext: string; senderUuid: string }> {
  const { inner, senderUuid, cert } = await unseal(
    envelope,
    myUuid,
    keys.dhPrivateKey,
    keys.dhPublicKeyBase64,
    { skipExpiry: true },
  )
  await verifySenderIdentity(senderUuid, senderDeviceId, cert, rowSenderId)
  const legacyKey = makeSessionKey(senderUuid, senderDeviceId)

  if (!('identitySigningKey' in inner)) {
    const legacy = legacyVaultSessions.get(legacyKey)
    if (!legacy) throw new NoSessionError(senderUuid, senderDeviceId)
    const { state, plaintext } = await ratchetDecrypt(legacy.state, inner as unknown as EncryptedMessage, legacy.ad)
    legacyVaultSessions.set(legacyKey, { state, ad: legacy.ad })
    return { plaintext: new TextDecoder().decode(plaintext), senderUuid }
  }

  const initial = inner as unknown as InitialMessage
  if (
    initial.identityDhKey !== cert.senderIdentityDhKey ||
    initial.identitySigningKey !== cert.senderIdentitySigningKey
  ) {
    throw new Error('Initial message identity does not match sender certificate')
  }

  const spk = keys.signedPreKeys.find(s => s.keyId === initial.signedPreKeyId)
  if (!spk) throw new Error(`Vault signed pre-key ${initial.signedPreKeyId} not found`)

  let otpk = null
  if (initial.oneTimePreKeyId !== null) {
    otpk = keys.preKeys.find(k => k.keyId === initial.oneTimePreKeyId) ?? null
    if (!otpk) throw new Error(`Vault one-time pre-key ${initial.oneTimePreKeyId} not found`)
  }

  const vaultIdentity = {
    dhPrivateKey: keys.dhPrivateKey,
    dhPublicKeyBase64: keys.dhPublicKeyBase64,
  } as StoredLocalIdentity
  const x3dh = await x3dhRespond(
    vaultIdentity,
    { publicKey: spk.publicKey, privateKey: spk.privateKey },
    otpk ? { publicKey: otpk.publicKey, privateKey: otpk.privateKey } : null,
    initial.identityDhKey,
    initial.ephemeralKey,
  )
  const ratchetState = await initReceiver(x3dh.sharedSecret, {
    publicKey: spk.publicKey,
    privateKey: spk.privateKey,
    publicKeyBase64: spk.publicKeyBase64,
  })
  const { state, plaintext } = await ratchetDecrypt(ratchetState, initial.message, x3dh.associatedData)
  legacyVaultSessions.set(legacyKey, { state, ad: x3dh.associatedData })

  await storePeerIdentity(senderUuid, senderDeviceId, cert.senderIdentitySigningKey, cert.senderIdentityDhKey)
  return { plaintext: new TextDecoder().decode(plaintext), senderUuid }
}


export async function hasSession(peerId: string, peerDeviceId: string): Promise<boolean> {
  return (await getSession(peerId, peerDeviceId)) !== null
}

export async function deleteSession(peerId: string, peerDeviceId: string): Promise<void> {
  const key = makeSessionKey(peerId, peerDeviceId)
  sessionCache.delete(key)
  await store.deleteSession(key)
  logger.info(`Deleted session with peer ${peerId} device ${peerDeviceId}`)
}

export async function deleteSessionsForPeer(peerId: string): Promise<void> {
  const sessions = await store.loadSessionsForPeer(peerId)
  for (const session of sessions) {
    sessionCache.delete(session.sessionKey)
    await store.deleteSession(session.sessionKey)
  }
  logger.info(`Deleted ${sessions.length} session(s) for peer ${peerId}`)
}

export async function clearAllSessions(): Promise<void> {
  sessionCache.clear()
}
