
import { createLogger } from '../../Utilities/Logger'
import { uint8ToBase64, base64ToUint8 } from '../base64Utils'
import { SIGNAL } from '../constants'
import { performDh, importDhPublicKey } from './keyPrimitives'
import { kdfRootKey, kdfChainKey } from './kdf'
import { concat } from './cryptoUtils'
import type { RatchetState, RatchetKeyPair, MessageHeader, EncryptedMessage } from './types'

const logger = createLogger('SignalRatchet')


const MAX_TOTAL_SKIPPED = 1024

const SKIPPED_KEY_TTL_MS = 7 * 24 * 60 * 60 * 1000

const MAX_PREVIOUS_RECEIVING_DH = 5


export class DuplicateMessageError extends Error {
  constructor(message = 'Duplicate message: key already consumed') {
    super(message)
    this.name = 'DuplicateMessageError'
  }
}


function resolveSkippedKey(entry: string | { key: string; ts: number }): string | null {
  if (typeof entry === 'string') {
    return entry
  }
  if (Date.now() - entry.ts > SKIPPED_KEY_TTL_MS) {
    return null
  }
  return entry.key
}

function pruneSkippedKeys(
  skipped: Record<string, string | { key: string; ts: number }>
): Record<string, string | { key: string; ts: number }> {
  const pruned: Record<string, string | { key: string; ts: number }> = {}
  const now = Date.now()

  for (const [k, v] of Object.entries(skipped)) {
    if (typeof v === 'string') {
      pruned[k] = v
    } else if (now - v.ts <= SKIPPED_KEY_TTL_MS) {
      pruned[k] = v
    }
  }

  const keys = Object.keys(pruned)
  if (keys.length <= MAX_TOTAL_SKIPPED) {
    return pruned
  }

  const sorted = keys.sort((a, b) => {
    const va = pruned[a]
    const vb = pruned[b]
    const tsA = typeof va === 'string' ? 0 : va.ts
    const tsB = typeof vb === 'string' ? 0 : vb.ts
    return tsA - tsB
  })

  const toKeep = new Set(sorted.slice(sorted.length - MAX_TOTAL_SKIPPED))
  const capped: Record<string, string | { key: string; ts: number }> = {}
  for (const k of toKeep) {
    capped[k] = pruned[k]
  }

  const evicted = keys.length - MAX_TOTAL_SKIPPED
  if (evicted > 0) {
    logger.warn(`Evicted ${evicted} skipped message key(s) to enforce global cap of ${MAX_TOTAL_SKIPPED}`)
  }

  return capped
}

async function generateRatchetKeyPair(): Promise<RatchetKeyPair> {
  const pair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: SIGNAL.CURVE } as EcKeyGenParams,
    true,
    ['deriveKey', 'deriveBits']
  )
  const exported = await crypto.subtle.exportKey('raw', pair.publicKey)
  return {
    publicKey: pair.publicKey,
    privateKey: pair.privateKey,
    publicKeyBase64: uint8ToBase64(new Uint8Array(exported)),
  }
}


function encodeHeader(header: MessageHeader): Uint8Array {
  const dh = base64ToUint8(header.dh)
  const nums = new ArrayBuffer(8)
  const view = new DataView(nums)
  view.setUint32(0, header.pn, false)
  view.setUint32(4, header.n, false)
  return concat(dh, new Uint8Array(nums))
}


async function aeadEncrypt(
  messageKey: Uint8Array,
  plaintext: Uint8Array,
  associatedData: Uint8Array
): Promise<string> {
  const aesKey = await crypto.subtle.importKey(
    'raw', messageKey as BufferSource, { name: 'AES-GCM', length: 256 }, false, ['encrypt']
  )
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: associatedData as BufferSource },
    aesKey,
    plaintext as BufferSource
  )
  const combined = new Uint8Array(iv.length + ciphertext.byteLength)
  combined.set(iv)
  combined.set(new Uint8Array(ciphertext), iv.length)
  return uint8ToBase64(combined)
}

async function aeadDecrypt(
  messageKey: Uint8Array,
  ciphertextBase64: string,
  associatedData: Uint8Array
): Promise<Uint8Array> {
  const combined = base64ToUint8(ciphertextBase64)
  const iv = combined.slice(0, 12)
  const ciphertext = combined.slice(12)
  const aesKey = await crypto.subtle.importKey(
    'raw', messageKey as BufferSource, { name: 'AES-GCM', length: 256 }, false, ['decrypt']
  )
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv, additionalData: associatedData as BufferSource },
    aesKey,
    ciphertext as BufferSource
  )
  return new Uint8Array(plaintext)
}


export async function initSender(
  sharedSecret: Uint8Array,
  peerSignedPreKey: CryptoKey,
  peerSignedPreKeyBase64: string
): Promise<RatchetState> {
  const dhSending = await generateRatchetKeyPair()

  const dhOutput = await performDh(dhSending.privateKey, peerSignedPreKey)
  const { rootKey, chainKey } = await kdfRootKey(
    uint8ToBase64(sharedSecret),
    dhOutput
  )

  return {
    dhSending,
    dhReceiving: peerSignedPreKey,
    dhReceivingBase64: peerSignedPreKeyBase64,
    rootKey,
    sendingChainKey: chainKey,
    receivingChainKey: null,
    sendingCount: 0,
    receivingCount: 0,
    previousSendingCount: 0,
    skippedKeys: {},
  }
}

export async function initReceiver(
  sharedSecret: Uint8Array,
  signedPreKeyPair: RatchetKeyPair
): Promise<RatchetState> {
  return {
    dhSending: signedPreKeyPair,
    dhReceiving: null,
    dhReceivingBase64: null,
    rootKey: uint8ToBase64(sharedSecret),
    sendingChainKey: null,
    receivingChainKey: null,
    sendingCount: 0,
    receivingCount: 0,
    previousSendingCount: 0,
    skippedKeys: {},
  }
}


async function skipMessageKeys(
  state: RatchetState,
  until: number
): Promise<RatchetState> {
  if (state.receivingChainKey === null || state.receivingCount >= until) {
    return state
  }

  const toSkip = until - state.receivingCount
  if (toSkip > SIGNAL.MAX_SKIP) {
    throw new Error(
      `Cannot skip ${toSkip} messages (max: ${SIGNAL.MAX_SKIP})`
    )
  }

  let ck = state.receivingChainKey
  let nr = state.receivingCount
  const newSkipped: Record<string, string | { key: string; ts: number }> = { ...state.skippedKeys }
  const now = Date.now()

  while (nr < until) {
    const result = await kdfChainKey(ck)
    ck = result.chainKey
    newSkipped[`${state.dhReceivingBase64}:${nr}`] = {
      key: uint8ToBase64(result.messageKey),
      ts: now,
    }
    nr++
  }

  const prunedSkipped = pruneSkippedKeys(newSkipped)

  return {
    ...state,
    receivingChainKey: ck,
    receivingCount: nr,
    skippedKeys: prunedSkipped,
  }
}


async function dhRatchetStep(
  state: RatchetState,
  header: MessageHeader
): Promise<RatchetState> {
  const peerDhKey = await importDhPublicKey(header.dh)

  const dh1 = await performDh(state.dhSending.privateKey, peerDhKey)
  const { rootKey: rk1, chainKey: ckr } = await kdfRootKey(state.rootKey, dh1)

  const newDhSending = await generateRatchetKeyPair()

  const dh2 = await performDh(newDhSending.privateKey, peerDhKey)
  const { rootKey: rk2, chainKey: cks } = await kdfRootKey(rk1, dh2)

  const previousReceivingDh = state.dhReceivingBase64
    ? [state.dhReceivingBase64, ...(state.previousReceivingDh ?? [])].slice(0, MAX_PREVIOUS_RECEIVING_DH)
    : state.previousReceivingDh

  return {
    ...state,
    previousReceivingDh,
    previousSendingCount: state.sendingCount,
    sendingCount: 0,
    receivingCount: 0,
    dhSending: newDhSending,
    dhReceiving: peerDhKey,
    dhReceivingBase64: header.dh,
    rootKey: rk2,
    sendingChainKey: cks,
    receivingChainKey: ckr,
  }
}


export async function ratchetEncrypt(
  state: RatchetState,
  plaintext: Uint8Array,
  ad: Uint8Array
): Promise<{ state: RatchetState; message: EncryptedMessage }> {
  if (!state.sendingChainKey) {
    throw new Error('No sending chain key — ratchet not initialized for sending')
  }

  const { chainKey, messageKey } = await kdfChainKey(state.sendingChainKey)

  const header: MessageHeader = {
    dh: state.dhSending.publicKeyBase64,
    pn: state.previousSendingCount,
    n: state.sendingCount,
  }

  const headerBytes = encodeHeader(header)
  const fullAd = concat(ad, headerBytes)
  const ciphertext = await aeadEncrypt(messageKey, plaintext, fullAd)

  const newState: RatchetState = {
    ...state,
    sendingChainKey: chainKey,
    sendingCount: state.sendingCount + 1,
  }

  return {
    state: newState,
    message: { header, ciphertext },
  }
}


export async function ratchetDecrypt(
  state: RatchetState,
  message: EncryptedMessage,
  ad: Uint8Array
): Promise<{ state: RatchetState; plaintext: Uint8Array }> {
  const { header, ciphertext } = message

  const skipKey = `${header.dh}:${header.n}`
  const skippedEntry = state.skippedKeys[skipKey]
  if (skippedEntry !== undefined) {
    const resolvedMk = resolveSkippedKey(skippedEntry)
    if (resolvedMk) {
      const headerBytes = encodeHeader(header)
      const fullAd = concat(ad, headerBytes)
      const mk = base64ToUint8(resolvedMk)
      const plaintext = await aeadDecrypt(mk, ciphertext, fullAd)

      const newSkipped = { ...state.skippedKeys }
      delete newSkipped[skipKey]

      return {
        state: { ...state, skippedKeys: newSkipped },
        plaintext,
      }
    }
    const newSkipped = { ...state.skippedKeys }
    delete newSkipped[skipKey]
    state = { ...state, skippedKeys: newSkipped }
  }

  if (
    (header.dh === state.dhReceivingBase64 && header.n < state.receivingCount) ||
    state.previousReceivingDh?.includes(header.dh)
  ) {
    throw new DuplicateMessageError()
  }

  let newState = { ...state, skippedKeys: { ...state.skippedKeys } }

  if (header.dh !== state.dhReceivingBase64) {
    newState = await skipMessageKeys(newState, header.pn)
    newState = await dhRatchetStep(newState, header)
  }

  newState = await skipMessageKeys(newState, header.n)

  if (!newState.receivingChainKey) {
    throw new Error('No receiving chain key after ratchet step')
  }
  const { chainKey, messageKey } = await kdfChainKey(newState.receivingChainKey)
  newState = {
    ...newState,
    receivingChainKey: chainKey,
    receivingCount: newState.receivingCount + 1,
  }

  const headerBytes = encodeHeader(header)
  const fullAd = concat(ad, headerBytes)
  const plaintext = await aeadDecrypt(messageKey, ciphertext, fullAd)

  logger.debug(`Decrypted message n=${header.n} from DH key ${header.dh.slice(0, 8)}…`)
  return { state: newState, plaintext }
}
