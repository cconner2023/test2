
import { createLogger } from '../../Utilities/Logger'
import { uint8ToBase64, base64ToUint8 } from '../../Utilities/textCodec'
import { supabase } from '../supabase'
import { SIGNAL } from '../constants'
import { ok, err, asJson, callRpc, type Result } from '../result'
import {
  generateDhKeyPair,
  generateSigningKeyPair,
  exportPublicKey,
  signBytes,
} from './keyPrimitives'
import { x3dhRespond } from './x3dh'
import { initReceiver, ratchetDecrypt } from './ratchet'
import { unseal, type SealedEnvelope } from './sealedSender'
import { encryptAsSystemWith } from './systemSender'
import { saveMessage, getTombstone, deleteMessagesByOriginId } from './messageStore'
import { useMessagingStore } from '../../stores/useMessagingStore'
import { parseMessageContent } from './messageContent'
import { isCalendarEvent, routeCalendarEvent } from '../calendarRouting'
import { isMapOverlay, isMapFeature, routeMapOverlay, routeMapFeature } from '../mapOverlayRouting'
import type {
  PublicKeyBundle,
  StoredLocalIdentity,
  InitialMessage,
  EncryptedMessage,
  RatchetState,
} from './types'
import type { DecryptedSignalMessage, SignalMessageRow } from './transportTypes'

const logger = createLogger('SystemIdentity')


import { SYSTEM_USER_ID, SYSTEM_DEVICE_ID, SYSTEM_PEER_PROFILE } from './systemConstants'
import { serverNowIso } from '../serverClock'
export { SYSTEM_USER_ID, SYSTEM_DEVICE_ID, SYSTEM_PEER_PROFILE }

const SYSTEM_KDF_ITERATIONS = 600_000

const SYSTEM_OTP_BATCH_SIZE = 500



interface SystemPreKeyJwk {
  keyId: number
  privateKey: JsonWebKey
  publicKey: JsonWebKey
  publicKeyBase64: string
}

interface SystemSignedPreKeyJwk {
  keyId: number
  privateKey: JsonWebKey
  publicKey: JsonWebKey
  publicKeyBase64: string
  signature: string
  createdAt: string
}

interface SystemBlobPlaintext {
  signingPrivateKey: JsonWebKey
  signingPublicKey: JsonWebKey
  dhPrivateKey: JsonWebKey
  dhPublicKey: JsonWebKey
  signingPublicKeyBase64: string
  dhPublicKeyBase64: string
  signedPreKey: SystemSignedPreKeyJwk
  preKeys: SystemPreKeyJwk[]
  nextPreKeyId: number
}

interface SystemImportedKeys {
  signingPublicKey: CryptoKey
  signingPrivateKey: CryptoKey
  dhPublicKey: CryptoKey
  dhPrivateKey: CryptoKey
  signingPublicKeyBase64: string
  dhPublicKeyBase64: string
  signedPreKey: {
    keyId: number
    privateKey: CryptoKey
    publicKey: CryptoKey
    publicKeyBase64: string
    signature: string
    createdAt: string
  }
  preKeys: Array<{
    keyId: number
    privateKey: CryptoKey
    publicKey: CryptoKey
    publicKeyBase64: string
  }>
  nextPreKeyId: number
}

interface SystemSharedResult {
  initialized: boolean
  has_shared: boolean
  dev_key?: string
  encrypted_blob?: string | null
  salt?: string | null
  iv?: string | null
  kdf_iterations?: number | null
  version?: number
}


let _cachedWrappingKey: CryptoKey | null = null
let _cachedSystemKeys: SystemImportedKeys | null = null
let _bootstrapInFlight: Promise<Result<void>> | null = null
let _drainInFlight: Promise<number> | null = null



const _systemMessageListeners = new Set<(msg: DecryptedSignalMessage) => void>()

export function onSystemMessage(cb: (msg: DecryptedSignalMessage) => void): () => void {
  _systemMessageListeners.add(cb)
  return () => { _systemMessageListeners.delete(cb) }
}

export function clearSystemIdentity(): void {
  _cachedWrappingKey = null
  _cachedSystemKeys = null
  _bootstrapInFlight = null
  _drainInFlight = null
  _systemMessageListeners.clear()
}


async function deriveWrappingKey(
  password: string,
  salt: Uint8Array,
  iterations: number,
): Promise<CryptoKey> {
  const km = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    km,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}


async function encryptBlob(
  plaintext: SystemBlobPlaintext,
  wrappingKey: CryptoKey,
): Promise<{ encryptedBlob: string; iv: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ptBytes = new TextEncoder().encode(JSON.stringify(plaintext))
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    wrappingKey,
    ptBytes,
  )
  return {
    encryptedBlob: uint8ToBase64(new Uint8Array(ct)),
    iv: uint8ToBase64(iv),
  }
}

async function decryptBlob(
  encryptedBlob: string,
  iv: string,
  wrappingKey: CryptoKey,
): Promise<SystemBlobPlaintext> {
  const ct = base64ToUint8(encryptedBlob)
  const ivBytes = base64ToUint8(iv)
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: ivBytes },
    wrappingKey,
    ct,
  )
  return JSON.parse(new TextDecoder().decode(pt)) as SystemBlobPlaintext
}


async function importSystemKeys(blob: SystemBlobPlaintext): Promise<SystemImportedKeys> {
  const [signingPriv, signingPub, dhPriv, dhPub] = await Promise.all([
    crypto.subtle.importKey('jwk', blob.signingPrivateKey,
      { name: 'ECDSA', namedCurve: SIGNAL.CURVE }, true, ['sign']),
    crypto.subtle.importKey('jwk', blob.signingPublicKey,
      { name: 'ECDSA', namedCurve: SIGNAL.CURVE }, true, ['verify']),
    crypto.subtle.importKey('jwk', blob.dhPrivateKey,
      { name: 'ECDH', namedCurve: SIGNAL.CURVE }, true, ['deriveKey', 'deriveBits']),
    crypto.subtle.importKey('jwk', blob.dhPublicKey,
      { name: 'ECDH', namedCurve: SIGNAL.CURVE }, true, []),
  ])

  const [spkPriv, spkPub] = await Promise.all([
    crypto.subtle.importKey('jwk', blob.signedPreKey.privateKey,
      { name: 'ECDH', namedCurve: SIGNAL.CURVE }, true, ['deriveKey', 'deriveBits']),
    crypto.subtle.importKey('jwk', blob.signedPreKey.publicKey,
      { name: 'ECDH', namedCurve: SIGNAL.CURVE }, true, []),
  ])

  const preKeys = await Promise.all(blob.preKeys.map(async pk => ({
    keyId: pk.keyId,
    privateKey: await crypto.subtle.importKey('jwk', pk.privateKey,
      { name: 'ECDH', namedCurve: SIGNAL.CURVE }, true, ['deriveKey', 'deriveBits']),
    publicKey: await crypto.subtle.importKey('jwk', pk.publicKey,
      { name: 'ECDH', namedCurve: SIGNAL.CURVE }, true, []),
    publicKeyBase64: pk.publicKeyBase64,
  })))

  return {
    signingPrivateKey: signingPriv,
    signingPublicKey: signingPub,
    dhPrivateKey: dhPriv,
    dhPublicKey: dhPub,
    signingPublicKeyBase64: blob.signingPublicKeyBase64,
    dhPublicKeyBase64: blob.dhPublicKeyBase64,
    signedPreKey: {
      keyId: blob.signedPreKey.keyId,
      privateKey: spkPriv,
      publicKey: spkPub,
      publicKeyBase64: blob.signedPreKey.publicKeyBase64,
      signature: blob.signedPreKey.signature,
      createdAt: blob.signedPreKey.createdAt,
    },
    preKeys,
    nextPreKeyId: blob.nextPreKeyId,
  }
}


async function generateFreshSystemBlob(): Promise<{
  blob: SystemBlobPlaintext
  publicBundle: Omit<PublicKeyBundle, 'userId' | 'deviceId'>
}> {
  const [signingPair, dhPair] = await Promise.all([
    generateSigningKeyPair(),
    generateDhKeyPair(),
  ])
  const [signingPubBase64, dhPubBase64] = await Promise.all([
    exportPublicKey(signingPair.publicKey, 'spki'),
    exportPublicKey(dhPair.publicKey, 'raw'),
  ])

  const spkPair = await generateDhKeyPair()
  const spkPubBase64 = await exportPublicKey(spkPair.publicKey, 'raw')
  const spkSig = await signBytes(signingPair.privateKey, base64ToUint8(spkPubBase64))

  const preKeys: SystemPreKeyJwk[] = []
  for (let i = 1; i <= SYSTEM_OTP_BATCH_SIZE; i++) {
    const pair = await generateDhKeyPair()
    const pubB64 = await exportPublicKey(pair.publicKey, 'raw')
    preKeys.push({
      keyId: i,
      privateKey: await crypto.subtle.exportKey('jwk', pair.privateKey),
      publicKey: await crypto.subtle.exportKey('jwk', pair.publicKey),
      publicKeyBase64: pubB64,
    })
  }

  const blob: SystemBlobPlaintext = {
    signingPrivateKey: await crypto.subtle.exportKey('jwk', signingPair.privateKey),
    signingPublicKey: await crypto.subtle.exportKey('jwk', signingPair.publicKey),
    dhPrivateKey: await crypto.subtle.exportKey('jwk', dhPair.privateKey),
    dhPublicKey: await crypto.subtle.exportKey('jwk', dhPair.publicKey),
    signingPublicKeyBase64: signingPubBase64,
    dhPublicKeyBase64: dhPubBase64,
    signedPreKey: {
      keyId: 1,
      privateKey: await crypto.subtle.exportKey('jwk', spkPair.privateKey),
      publicKey: await crypto.subtle.exportKey('jwk', spkPair.publicKey),
      publicKeyBase64: spkPubBase64,
      signature: spkSig,
      createdAt: serverNowIso(),
    },
    preKeys,
    nextPreKeyId: SYSTEM_OTP_BATCH_SIZE + 1,
  }

  const publicBundle: Omit<PublicKeyBundle, 'userId' | 'deviceId'> = {
    identitySigningKey: signingPubBase64,
    identityDhKey: dhPubBase64,
    signedPreKey: { keyId: 1, publicKey: spkPubBase64, signature: spkSig },
    oneTimePreKeys: preKeys.map(pk => ({ keyId: pk.keyId, publicKey: pk.publicKeyBase64 })),
  }

  return { blob, publicBundle }
}


async function bootstrapInternal(): Promise<Result<void>> {
  if (_cachedSystemKeys) return ok(undefined)

  const sharedRes = await callRpc<SystemSharedResult>(
    () => supabase.rpc('get_system_shared'),
    'get_system_shared', logger,
  )
  if (!sharedRes.ok) return err(sharedRes.error)
  const shared = sharedRes.data

  if (shared.has_shared && shared.dev_key && shared.encrypted_blob && shared.salt && shared.iv) {
    try {
      const saltBytes = base64ToUint8(shared.salt)
      const wrappingKey = await deriveWrappingKey(
        shared.dev_key, saltBytes, shared.kdf_iterations ?? SYSTEM_KDF_ITERATIONS,
      )
      const blob = await decryptBlob(shared.encrypted_blob, shared.iv, wrappingKey)
      _cachedSystemKeys = await importSystemKeys(blob)
      _cachedWrappingKey = wrappingKey
      logger.info('System identity unwrapped from shared dev key')
      return ok(undefined)
    } catch (e) {
      logger.error('Failed to decrypt shared system blob:', e)
      return err('Shared system blob decrypt failed')
    }
  }

  const devKey = uint8ToBase64(crypto.getRandomValues(new Uint8Array(32)))
  const saltBytes = crypto.getRandomValues(new Uint8Array(32))
  const saltB64 = uint8ToBase64(saltBytes)
  const wrappingKey = await deriveWrappingKey(devKey, saltBytes, SYSTEM_KDF_ITERATIONS)

  const { blob, publicBundle } = await generateFreshSystemBlob()
  const { encryptedBlob, iv } = await encryptBlob(blob, wrappingKey)

  const setRes = await callRpc<{ ok: true }>(
    () => supabase.rpc('set_system_shared', {
      p_bundle: publicBundle,
      p_dev_key: devKey,
      p_encrypted_blob: encryptedBlob,
      p_salt: saltB64,
      p_iv: iv,
      p_kdf_iterations: SYSTEM_KDF_ITERATIONS,
    }),
    'set_system_shared', logger,
  )
  if (!setRes.ok) return err(setRes.error)

  _cachedSystemKeys = await importSystemKeys(blob)
  _cachedWrappingKey = wrappingKey
  logger.info('System identity bootstrapped (shared dev key, fresh public+private)')
  return ok(undefined)
}

export async function ensureSystemIdentity(): Promise<Result<void>> {
  if (_cachedSystemKeys) return ok(undefined)
  if (_bootstrapInFlight) return _bootstrapInFlight
  _bootstrapInFlight = bootstrapInternal().finally(() => {
    _bootstrapInFlight = null
  })
  return _bootstrapInFlight
}


export async function encryptAsSystem(
  recipientId: string,
  recipientDeviceId: string,
  recipientBundle: PublicKeyBundle,
  serialized: string,
): Promise<Result<SealedEnvelope>> {
  const ensure = await ensureSystemIdentity()
  if (!ensure.ok) return err(ensure.error)
  const keys = _cachedSystemKeys
  if (!keys) return err('System keys not cached after ensure')

  const systemIdentity: StoredLocalIdentity = {
    deviceId: SYSTEM_DEVICE_ID,
    signingPublicKey: keys.signingPublicKey,
    signingPrivateKey: keys.signingPrivateKey,
    dhPublicKey: keys.dhPublicKey,
    dhPrivateKey: keys.dhPrivateKey,
    signingPublicKeyBase64: keys.signingPublicKeyBase64,
    dhPublicKeyBase64: keys.dhPublicKeyBase64,
    nextPreKeyId: 0,
    createdAt: '',
  }

  try {
    const envelope = await encryptAsSystemWith(
      systemIdentity,
      SYSTEM_USER_ID,
      recipientId,
      recipientBundle,
      serialized,
    )

    void recipientDeviceId
    return ok(envelope)
  } catch (e) {
    logger.error('encryptAsSystem failed:', e instanceof Error ? e.message : e)
    return err(e instanceof Error ? e.message : 'encryptAsSystem failed')
  }
}

export async function sendSystemEnvelopeToDevice(
  recipientId: string,
  recipientDeviceId: string,
  envelope: SealedEnvelope,
  groupId?: string,
  originId?: string,
): Promise<Result<string>> {
  const id = crypto.randomUUID()
  return callRpc<string>(
    () => supabase.rpc('send_signal_message_as_system', {
      p_id: id,
      p_recipient_id: recipientId,
      p_recipient_device_id: recipientDeviceId,
      p_payload: asJson(envelope),
      p_group_id: groupId ?? undefined,
      p_origin_id: originId ?? undefined,
    }),
    'send_signal_message_as_system', logger,
  )
}


export async function drainSystemInbox(): Promise<number> {
  if (_drainInFlight) return _drainInFlight
  _drainInFlight = (async () => {
    try {
      return await _drainSystemInboxImpl()
    } finally {
      _drainInFlight = null
    }
  })()
  return _drainInFlight
}

async function _drainSystemInboxImpl(): Promise<number> {
  const ensure = await ensureSystemIdentity()
  if (!ensure.ok) {
    logger.info('drainSystemInbox: system identity unavailable —', ensure.error)
    return 0
  }
  const keys = _cachedSystemKeys
  if (!keys) return 0

  const cursorKey = `adtmc_system_inbox_cursor_${(await supabase.auth.getUser()).data.user?.id ?? 'unknown'}`
  let cursor: string | null = null
  try { cursor = localStorage.getItem(cursorKey) } catch { }

  const rowsRes = await callRpc<SignalMessageRow[]>(
    () => supabase.rpc('drain_system_inbox', { p_after: cursor ?? undefined }),
    'drain_system_inbox', logger,
  )
  if (!rowsRes.ok) {
    logger.warn('drain_system_inbox failed:', rowsRes.error)
    return 0
  }
  const rows = rowsRes.data
  if (!rows || rows.length === 0) return 0

  logger.info(`Draining ${rows.length} system-inbound messages`)

  const systemIdentity: StoredLocalIdentity = {
    deviceId: SYSTEM_DEVICE_ID,
    signingPublicKey: keys.signingPublicKey,
    signingPrivateKey: keys.signingPrivateKey,
    dhPublicKey: keys.dhPublicKey,
    dhPrivateKey: keys.dhPrivateKey,
    signingPublicKeyBase64: keys.signingPublicKeyBase64,
    dhPublicKeyBase64: keys.dhPublicKeyBase64,
    nextPreKeyId: 0,
    createdAt: '',
  }

  const sessionMap = new Map<string, { state: RatchetState; ad: Uint8Array }>()
  const consumedOtpIds = new Set<number>()
  const processedIds: string[] = []

  for (const row of rows) {
    try {
      const maybeIntakePayload = row.payload as Record<string, unknown> | null

      if (
        row.message_type === 'system'
        && maybeIntakePayload
        && maybeIntakePayload.kind === 'intake-delete'
      ) {
        try {
          const rawOrigins = Array.isArray(maybeIntakePayload.origin_ids)
            ? maybeIntakePayload.origin_ids
            : []
          const originIds = rawOrigins.filter((x): x is string => typeof x === 'string')
          if (originIds.length > 0) {
            useMessagingStore.getState().removeMessagesByOriginIds(originIds)
            await deleteMessagesByOriginId(originIds)
          }
          const { error: envErr } = await supabase
            .from('signal_messages')
            .delete()
            .eq('id', row.id)
          if (envErr) logger.warn(`Failed to hard-delete intake-delete envelope ${row.id}:`, envErr.message)
        } catch (e) {
          logger.warn(`Intake-delete process failed for ${row.id}:`, e instanceof Error ? e.message : e)
        }
        processedIds.push(row.id)
        continue
      }

      if (
        row.message_type === 'system'
        && maybeIntakePayload
        && (maybeIntakePayload.kind === 'oncall-ring' || maybeIntakePayload.kind === 'oncall-ring-cancel')
      ) {
        processedIds.push(row.id)
        continue
      }
      if (
        row.message_type === 'system'
        && maybeIntakePayload
        && maybeIntakePayload.kind === 'oncall-call'
      ) {
        processedIds.push(row.id)
        continue
      }

      if (
        row.message_type === 'system'
        && maybeIntakePayload
        && maybeIntakePayload.kind === 'outside-message'
      ) {
        processedIds.push(row.id)
        continue
      }

      if (
        row.message_type === 'system'
        && maybeIntakePayload
        && typeof maybeIntakePayload.kind === 'string'
        && (maybeIntakePayload.kind as string).startsWith('outside-session')
      ) {
        processedIds.push(row.id)
        continue
      }

      if (
        row.message_type === 'sender-key-distribution'
        || row.message_type === 'sender-key-message'
      ) {
        processedIds.push(row.id)
        continue
      }

      const envelope = row.payload as unknown as SealedEnvelope
      const senderDeviceId = row.sender_device_id ?? 'unknown'

      const { inner, senderUuid } = await unseal(
        envelope,
        SYSTEM_USER_ID,
        keys.dhPrivateKey,
        keys.dhPublicKeyBase64,
        { skipExpiry: true },
      )

      const sessionKey = `${senderUuid}:${senderDeviceId}`
      let plaintext: string

      if ('identitySigningKey' in inner) {
        const initial = inner as unknown as InitialMessage

        if (initial.signedPreKeyId !== keys.signedPreKey.keyId) {
          logger.warn(`System SPK ${initial.signedPreKeyId} not current (have ${keys.signedPreKey.keyId}) — skipping row ${row.id}`)
          continue
        }
        const spkPair = {
          publicKey: keys.signedPreKey.publicKey,
          privateKey: keys.signedPreKey.privateKey,
        }

        let otpkPair: { publicKey: CryptoKey; privateKey: CryptoKey } | null = null
        if (initial.oneTimePreKeyId !== null) {
          const otpk = keys.preKeys.find(
            pk => pk.keyId === initial.oneTimePreKeyId && !consumedOtpIds.has(pk.keyId),
          )
          if (otpk) {
            otpkPair = { publicKey: otpk.publicKey, privateKey: otpk.privateKey }
            consumedOtpIds.add(otpk.keyId)
          }
        }

        const x3dh = await x3dhRespond(
          systemIdentity,
          spkPair,
          otpkPair,
          initial.identityDhKey,
          initial.ephemeralKey,
        )

        const ratchetState = await initReceiver(x3dh.sharedSecret, {
          publicKey: spkPair.publicKey,
          privateKey: spkPair.privateKey,
          publicKeyBase64: keys.signedPreKey.publicKeyBase64,
        })

        const { state, plaintext: ptBytes } = await ratchetDecrypt(
          ratchetState, initial.message, x3dh.associatedData,
        )
        plaintext = new TextDecoder().decode(ptBytes)
        sessionMap.set(sessionKey, { state, ad: x3dh.associatedData })
      } else {
        const encMsg = inner as unknown as EncryptedMessage
        const existing = sessionMap.get(sessionKey)
        if (!existing) {
          logger.debug(`Orphaned system-inbound ratchet message from ${sessionKey} — skipping`)
          processedIds.push(row.id)
          continue
        }
        const { state, plaintext: ptBytes } = await ratchetDecrypt(
          existing.state, encMsg, existing.ad,
        )
        plaintext = new TextDecoder().decode(ptBytes)
        sessionMap.set(sessionKey, { state, ad: existing.ad })
      }

      if (row.message_type === 'delete') {
        try {
          const parsed = JSON.parse(plaintext) as { originIds?: unknown }
          const originIds = Array.isArray(parsed.originIds)
            ? parsed.originIds.filter((x): x is string => typeof x === 'string')
            : []
          if (originIds.length > 0) {
            useMessagingStore.getState().removeMessagesByOriginIds(originIds)
            await deleteMessagesByOriginId(originIds)
            const { error: origErr } = await supabase
              .from('signal_messages')
              .delete()
              .eq('recipient_id', SYSTEM_USER_ID)
              .in('origin_id', originIds)
            if (origErr) logger.warn(`Failed to hard-delete originals for ${row.id}:`, origErr.message)
          }
          const { error: envErr } = await supabase
            .from('signal_messages')
            .delete()
            .eq('id', row.id)
          if (envErr) logger.warn(`Failed to hard-delete delete-envelope ${row.id}:`, envErr.message)
        } catch (e) {
          logger.warn(`System delete-envelope process failed for ${row.id}:`, e instanceof Error ? e.message : e)
        }
        processedIds.push(row.id)
        continue
      }

      try {
        const sentCopy = JSON.parse(plaintext) as {
          __systemSentCopy?: boolean
          forPeerId?: string
          serialized?: string
          originalMessageId?: string
          originalTimestamp?: string
        }
        if (sentCopy.__systemSentCopy && sentCopy.forPeerId && sentCopy.serialized) {
          const conversationKey = sentCopy.forPeerId
          const tombstoneAt = await getTombstone(conversationKey)
          if (!tombstoneAt || row.created_at >= tombstoneAt) {
            const { plaintext: outText, content: outContent, replyTo: outReply } =
              parseMessageContent(sentCopy.serialized)
            const msg: DecryptedSignalMessage = {
              id: sentCopy.originalMessageId ?? row.id,
              senderId: senderUuid,
              recipientId: conversationKey,
              plaintext: outText,
              content: outContent,
              messageType: 'system',
              createdAt: sentCopy.originalTimestamp ?? row.created_at,
              readAt: serverNowIso(),
              ...(outReply && { threadId: outReply.messageId, replyPreview: outReply.preview }),
              originId: row.origin_id ?? undefined,
            }
            const { useAuthStore } = await import('../../stores/useAuthStore')
            const devUserId = useAuthStore.getState().user?.id
            if (devUserId) await saveMessage(msg, devUserId)
            useMessagingStore.getState().addMessage(msg)
          }
          processedIds.push(row.id)
          continue
        }
      } catch { }

      const { plaintext: displayText, content, replyTo } = parseMessageContent(plaintext)
      const isCal = isCalendarEvent(content)
      const isOv = isMapOverlay(content)
      const isFt = isMapFeature(content)

      const conversationKey = senderUuid
      const tombstoneAt = await getTombstone(conversationKey)
      if (!tombstoneAt || row.created_at >= tombstoneAt) {
        const msg: DecryptedSignalMessage = {
          id: row.id,
          senderId: senderUuid,
          recipientId: SYSTEM_USER_ID,
          plaintext: displayText,
          content,
          messageType: row.message_type,
          createdAt: row.created_at,
          readAt: (isCal || isOv || isFt) ? serverNowIso() : null,
          ...(replyTo && { threadId: replyTo.messageId, replyPreview: replyTo.preview }),
          originId: row.origin_id ?? undefined,
        }
        const { useAuthStore } = await import('../../stores/useAuthStore')
        const devUserId = useAuthStore.getState().user?.id
        if (devUserId) {
          await saveMessage(msg, devUserId)
        }
        useMessagingStore.getState().addMessage(msg)
        if (isCal) routeCalendarEvent(content)
        else if (isOv) await routeMapOverlay(content).catch(() => {})
        else if (isFt) await routeMapFeature(content).catch(() => {})
        else {
          for (const cb of _systemMessageListeners) {
            try { cb(msg) } catch { }
          }
        }
      }

      processedIds.push(row.id)
    } catch (e) {
      logger.error(`Failed to process system-inbound row ${row.id}:`, e instanceof Error ? e.message : e)
    }
  }

  if (consumedOtpIds.size > 0) {
    await persistConsumedOtps(consumedOtpIds).catch(e =>
      logger.warn('Failed to persist consumed system OTPs:', e instanceof Error ? e.message : e),
    )
  }

  const lastRow = rows[rows.length - 1]
  if (lastRow?.created_at) {
    try { localStorage.setItem(cursorKey, lastRow.created_at) } catch { }
  }

  logger.info(`Drained ${processedIds.length}/${rows.length} system-inbound messages (${consumedOtpIds.size} OTPs consumed)`)
  return processedIds.length
}

async function persistConsumedOtps(consumed: Set<number>): Promise<void> {
  if (!_cachedWrappingKey || !_cachedSystemKeys) return

  const sharedRes = await callRpc<SystemSharedResult>(
    () => supabase.rpc('get_system_shared'),
    'get_system_shared(otp)', logger,
  )
  if (!sharedRes.ok) {
    logger.warn('persistConsumedOtps: cannot read shared row')
    return
  }
  const shared = sharedRes.data
  if (!shared.has_shared || !shared.encrypted_blob || !shared.iv || shared.version == null) {
    logger.warn('persistConsumedOtps: cannot read shared row')
    return
  }

  const latestBlob = await decryptBlob(shared.encrypted_blob, shared.iv, _cachedWrappingKey)
  latestBlob.preKeys = latestBlob.preKeys.filter(pk => !consumed.has(pk.keyId))

  const { encryptedBlob: newBlob, iv: newIv } = await encryptBlob(latestBlob, _cachedWrappingKey)

  const updRes = await callRpc<number>(
    () => supabase.rpc('update_system_shared_blob', {
      p_encrypted_blob: newBlob,
      p_iv: newIv,
      p_expected_version: shared.version!,
    }),
    'update_system_shared_blob', logger,
  )
  if (!updRes.ok || !updRes.data) {
    logger.warn('persistConsumedOtps: OCC conflict — another drain won; skipping')
    return
  }

  _cachedSystemKeys = {
    ..._cachedSystemKeys,
    preKeys: _cachedSystemKeys.preKeys.filter(pk => !consumed.has(pk.keyId)),
  }

  const remainingPublicOtps = latestBlob.preKeys.map(pk => ({
    keyId: pk.keyId, publicKey: pk.publicKeyBase64,
  }))
  await supabase
    .from('signal_key_bundles')
    .update({
      one_time_pre_keys: remainingPublicOtps,
      updated_at: serverNowIso(),
    })
    .eq('user_id', SYSTEM_USER_ID)
    .eq('device_id', SYSTEM_DEVICE_ID)
    .then(({ error }) => {
      if (error) logger.warn('system public bundle OTP update failed:', error.message)
    })
}


export async function decryptToSystem(_envelope: unknown): Promise<{ ok: false; reason: 'use-drainSystemInbox' }> {
  return { ok: false, reason: 'use-drainSystemInbox' }
}
