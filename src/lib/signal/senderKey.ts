
import { createLogger } from '../../Utilities/Logger'
import { uint8ToBase64, base64ToUint8 } from '../../Utilities/textCodec'
import { SIGNAL } from '../constants'
import { kdfChainKey } from './kdf'
import {
  saveSenderKey,
  loadSenderKey,
} from './senderKeyStore'
import type { SenderKeyState, SenderKeyDistribution, SenderKeyMessage } from './types'

const logger = createLogger('SenderKey')


const senderKeyLocks = new Map<string, Promise<void>>()

function withSenderKeyLock<T>(senderKeyId: string, fn: () => Promise<T>): Promise<T> {
  const prev = senderKeyLocks.get(senderKeyId) ?? Promise.resolve()
  let release!: () => void
  const next = new Promise<void>((resolve) => { release = resolve })
  senderKeyLocks.set(senderKeyId, next)
  return prev.then(() => fn()).finally(() => {
    if (senderKeyLocks.get(senderKeyId) === next) senderKeyLocks.delete(senderKeyId)
    release()
  })
}


const ECDSA_PARAMS: EcKeyGenParams = { name: 'ECDSA', namedCurve: SIGNAL.CURVE }
const ECDSA_SIGN_PARAMS: EcdsaParams = { name: 'ECDSA', hash: 'SHA-256' }

const SKIPPED_KEY_TTL_MS = 7 * 24 * 60 * 60 * 1000


export class SenderKeyMissingError extends Error {
  readonly senderKeyId: string

  constructor(senderKeyId: string, reason: string) {
    super(`No sender key for ${senderKeyId} (${reason}) — request re-distribution from this sender`)
    this.senderKeyId = senderKeyId
    this.name = 'SenderKeyMissingError'
  }
}


type SkippedKeys = NonNullable<SenderKeyState['skippedKeys']>

function pruneSkippedKeys(senderKeyId: string, skipped: SkippedKeys): SkippedKeys {
  const now = Date.now()
  const live = Object.entries(skipped)
    .filter(([, e]) => now - e.ts <= SKIPPED_KEY_TTL_MS)
    .sort(([a], [b]) => Number(a) - Number(b))
  const evictCount = Math.max(0, live.length - SIGNAL.MAX_SKIP)
  if (evictCount > 0) {
    logger.warn(`Evicted ${evictCount} skipped sender-key message(s) for ${senderKeyId} to enforce MAX_SKIP cap`)
  }
  return Object.fromEntries(live.slice(evictCount))
}



async function aeadEncrypt(messageKey: Uint8Array, plaintext: Uint8Array): Promise<string> {
  const aesKey = await crypto.subtle.importKey(
    'raw', messageKey as BufferSource, { name: 'AES-GCM', length: 256 }, false, ['encrypt']
  )
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    plaintext as BufferSource
  )
  const combined = new Uint8Array(iv.length + ciphertext.byteLength)
  combined.set(iv)
  combined.set(new Uint8Array(ciphertext), iv.length)
  return uint8ToBase64(combined)
}

async function aeadDecrypt(messageKey: Uint8Array, ciphertextBase64: string): Promise<Uint8Array> {
  const combined = base64ToUint8(ciphertextBase64)
  const iv = combined.slice(0, 12)
  const ciphertext = combined.slice(12)
  const aesKey = await crypto.subtle.importKey(
    'raw', messageKey as BufferSource, { name: 'AES-GCM', length: 256 }, false, ['decrypt']
  )
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    ciphertext as BufferSource
  )
  return new Uint8Array(plaintext)
}


function buildSignedPayload(
  groupId: string,
  senderId: string,
  deviceId: string,
  iteration: number,
  ciphertext: Uint8Array
): Uint8Array {
  const enc = new TextEncoder()
  const iterBytes = new Uint8Array(4)
  new DataView(iterBytes.buffer).setUint32(0, iteration, false)

  const fields: Uint8Array[] = [
    enc.encode(groupId),
    enc.encode(senderId),
    enc.encode(deviceId),
    iterBytes,
    ciphertext,
  ]

  let totalLen = 0
  for (const f of fields) totalLen += 4 + f.length
  const buf = new Uint8Array(totalLen)
  const view = new DataView(buf.buffer)
  let offset = 0
  for (const f of fields) {
    view.setUint32(offset, f.length, false)
    offset += 4
    buf.set(f, offset)
    offset += f.length
  }
  return buf
}


export async function generateSenderKey(
  groupId: string,
  memberId: string,
  deviceId: string,
  epoch = 0
): Promise<SenderKeyState> {
  const chainKeyBytes = crypto.getRandomValues(new Uint8Array(32))
  const chainKey = uint8ToBase64(chainKeyBytes)

  const signingPair = await crypto.subtle.generateKey(
    ECDSA_PARAMS, true, ['sign', 'verify']
  )

  const signingPubRaw = await crypto.subtle.exportKey('spki', signingPair.publicKey)
  const signingPublicKey = uint8ToBase64(new Uint8Array(signingPubRaw))

  const privRaw = await crypto.subtle.exportKey('pkcs8', signingPair.privateKey)
  const nonExtractablePrivate = await crypto.subtle.importKey(
    'pkcs8', privRaw, ECDSA_PARAMS, false, ['sign']
  )
  new Uint8Array(privRaw).fill(0)

  const senderKeyId = `${groupId}:${memberId}:${deviceId}`
  const state: SenderKeyState = {
    groupId,
    memberId,
    deviceId,
    senderKeyId,
    chainKey,
    iteration: 0,
    signingPublicKey,
    signingPrivateKey: nonExtractablePrivate,
    epoch,
    keyId: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
  }

  await saveSenderKey(state)
  logger.info(`Generated sender key for group ${groupId} member ${memberId} device ${deviceId}`)
  return state
}

export function createDistribution(key: SenderKeyState): SenderKeyDistribution {
  return {
    type: 'sender-key-distribution',
    groupId: key.groupId,
    memberId: key.memberId,
    deviceId: key.deviceId,
    chainKey: key.chainKey,
    iteration: key.iteration,
    signingPublicKey: key.signingPublicKey,
    keyId: key.keyId,
  }
}

export async function processSenderKeyDistribution(
  dist: SenderKeyDistribution,
  groupMembers: string[],
  sender: { userId: string; deviceId: string },
): Promise<boolean> {
  if (dist.memberId !== sender.userId || dist.deviceId !== sender.deviceId) {
    logger.warn(
      `Rejected sender key distribution for ${dist.memberId}:${dist.deviceId} ` +
      `delivered by ${sender.userId}:${sender.deviceId}`
    )
    return false
  }
  if (!groupMembers.includes(dist.memberId)) {
    logger.warn(`Rejected sender key distribution: ${dist.memberId} is not a member of group ${dist.groupId}`)
    return false
  }

  const senderKeyId = `${dist.groupId}:${dist.memberId}:${dist.deviceId}`
  return withSenderKeyLock(senderKeyId, async () => {
    const existing = await loadSenderKey(dist.groupId, dist.memberId, dist.deviceId)
    if (
      existing &&
      (existing.keyId ?? null) === (dist.keyId ?? null) &&
      existing.signingPublicKey === dist.signingPublicKey &&
      existing.iteration >= dist.iteration
    ) {
      logger.debug(`Ignoring stale/duplicate sender key distribution for ${senderKeyId}`)
      return true
    }

    const state: SenderKeyState = {
      groupId: dist.groupId,
      memberId: dist.memberId,
      deviceId: dist.deviceId,
      senderKeyId,
      chainKey: dist.chainKey,
      iteration: dist.iteration,
      signingPublicKey: dist.signingPublicKey,
      keyId: dist.keyId,
      createdAt: new Date().toISOString(),
    }

    await saveSenderKey(state)
    logger.info(`Stored sender key distribution from ${dist.memberId}:${dist.deviceId} for group ${dist.groupId}`)
    return true
  })
}

export async function senderKeyEncrypt(
  groupId: string,
  memberId: string,
  deviceId: string,
  plaintext: string
): Promise<SenderKeyMessage> {
  const senderKeyId = `${groupId}:${memberId}:${deviceId}`
  return withSenderKeyLock(senderKeyId, async () => {
  const state = await loadSenderKey(groupId, memberId, deviceId)
  if (!state) {
    throw new Error(
      `No sender key for group ${groupId} member ${memberId} device ${deviceId} — ` +
      'call generateSenderKey() first'
    )
  }
  if (!state.signingPrivateKey) {
    throw new Error(
      `Sender key for ${groupId}:${memberId}:${deviceId} has no signing private key — ` +
      'can only encrypt with our own sender key'
    )
  }

  const currentIteration = state.iteration

  const { messageKey, chainKey: nextChainKey } = await kdfChainKey(state.chainKey)

  const plaintextBytes = new TextEncoder().encode(plaintext)
  const ciphertext = await aeadEncrypt(messageKey, plaintextBytes)

  const ciphertextBytes = base64ToUint8(ciphertext)
  const sigData = buildSignedPayload(groupId, memberId, deviceId, currentIteration, ciphertextBytes)
  const sigBuf = await crypto.subtle.sign(ECDSA_SIGN_PARAMS, state.signingPrivateKey, sigData as BufferSource)
  const signature = uint8ToBase64(new Uint8Array(sigBuf))


  const updatedState: SenderKeyState = {
    ...state,
    chainKey: nextChainKey,
    iteration: currentIteration + 1,
  }
  await saveSenderKey(updatedState)

  logger.info(`Encrypted group message for ${groupId} at iteration ${currentIteration}`)

  return {
    groupId,
    senderId: memberId,
    senderDeviceId: deviceId,
    iteration: currentIteration,
    ...(state.keyId ? { keyId: state.keyId } : {}),
    ciphertext,
    signature,
  }
  })
}

export async function senderKeyDecrypt(message: SenderKeyMessage): Promise<string> {
  const { groupId, senderId, senderDeviceId, iteration, ciphertext, signature } = message
  const senderKeyId = `${groupId}:${senderId}:${senderDeviceId}`

  return withSenderKeyLock(senderKeyId, async () => {
  const state = await loadSenderKey(groupId, senderId, senderDeviceId)
  if (!state) {
    throw new SenderKeyMissingError(senderKeyId, 'never received')
  }
  if (message.keyId && state.keyId && message.keyId !== state.keyId) {
    throw new SenderKeyMissingError(senderKeyId, 'sender is on a newer key')
  }

  const skipped: SkippedKeys = { ...(state.skippedKeys ?? {}) }

  const skippedEntry = skipped[iteration]
  if (skippedEntry && Date.now() - skippedEntry.ts <= SKIPPED_KEY_TTL_MS) {
    await verifySenderSignature(state.signingPublicKey, groupId, senderId, senderDeviceId, iteration, ciphertext, signature)
    const plaintext = await aeadDecrypt(base64ToUint8(skippedEntry.key), ciphertext)
    delete skipped[iteration]
    await saveSenderKey({ ...state, skippedKeys: skipped })
    logger.info(`Decrypted out-of-order group message from ${senderKeyId} at iteration ${iteration}`)
    return new TextDecoder().decode(plaintext)
  }

  if (iteration < state.iteration) {
    if (!message.keyId || !state.keyId) {
      throw new SenderKeyMissingError(senderKeyId, `iteration ${iteration} behind chain position ${state.iteration}`)
    }
    throw new Error(
      `Cannot decrypt group message from ${senderKeyId}: ` +
      `iteration ${iteration} is behind current chain position ${state.iteration} ` +
      'and was not found in the skipped key cache'
    )
  }

  let ck = state.chainKey
  if (iteration > state.iteration) {
    const toSkip = iteration - state.iteration
    if (toSkip > SIGNAL.MAX_SKIP) {
      throw new Error(
        `Cannot skip ${toSkip} sender key messages for ${senderKeyId} (max: ${SIGNAL.MAX_SKIP})`
      )
    }
    const now = Date.now()
    for (let i = state.iteration; i < iteration; i++) {
      const { messageKey: skippedMk, chainKey: nextCk } = await kdfChainKey(ck)
      skipped[i] = { key: uint8ToBase64(skippedMk), ts: now }
      ck = nextCk
    }
  }

  await verifySenderSignature(state.signingPublicKey, groupId, senderId, senderDeviceId, iteration, ciphertext, signature)

  const { messageKey, chainKey: nextChainKey } = await kdfChainKey(ck)

  const plaintext = await aeadDecrypt(messageKey, ciphertext)

  await saveSenderKey({
    ...state,
    chainKey: nextChainKey,
    iteration: iteration + 1,
    skippedKeys: pruneSkippedKeys(senderKeyId, skipped),
  })

  logger.info(`Decrypted group message from ${senderKeyId} at iteration ${iteration}`)
  return new TextDecoder().decode(plaintext)
  })
}

export async function rotateSenderKey(
  groupId: string,
  memberId: string,
  deviceId: string,
  epoch = 0
): Promise<SenderKeyState> {
  const newKey = await generateSenderKey(groupId, memberId, deviceId, epoch)
  logger.info(`Rotated sender key for group ${groupId} member ${memberId} device ${deviceId} at epoch ${epoch}`)
  return newKey
}


async function verifySenderSignature(
  signingPublicKeyBase64: string,
  groupId: string,
  senderId: string,
  deviceId: string,
  iteration: number,
  ciphertext: string,
  signature: string
): Promise<void> {
  const keyBytes = base64ToUint8(signingPublicKeyBase64)
  const publicKey = await crypto.subtle.importKey(
    'spki',
    keyBytes.buffer as ArrayBuffer,
    ECDSA_PARAMS,
    true,
    ['verify']
  )

  const ciphertextBytes = base64ToUint8(ciphertext)
  const sigData = buildSignedPayload(groupId, senderId, deviceId, iteration, ciphertextBytes)
  const sigBytes = base64ToUint8(signature)

  const valid = await crypto.subtle.verify(
    ECDSA_SIGN_PARAMS,
    publicKey,
    sigBytes as BufferSource,
    sigData as BufferSource
  )

  if (!valid) {
    throw new Error(
      `Sender key signature verification failed for group ${groupId} sender ${senderId}:${deviceId} ` +
      `at iteration ${iteration} — potential message tampering`
    )
  }
}
