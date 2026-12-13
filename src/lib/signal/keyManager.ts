
import { createLogger } from '../../Utilities/Logger'
import { base64ToUint8 } from '../../Utilities/textCodec'
import { SIGNAL } from '../constants'
import * as store from './keyStore'
import {
  generateDhKeyPair,
  generateSigningKeyPair,
  exportPublicKey,
  importDhPublicKey,
  importSigningPublicKey,
  signBytes,
  verifySignature,
  performDh,
  makePeerIdentityKey,
} from './keyPrimitives'
import type {
  StoredLocalIdentity,
  StoredPreKey,
  StoredSignedPreKey,
  StoredPeerIdentity,
  PublicKeyBundle,
} from './types'

const logger = createLogger('SignalKeyManager')


let cachedIdentity: StoredLocalIdentity | null = null

export { importDhPublicKey, importSigningPublicKey, verifySignature, performDh }


export async function getLocalIdentity(): Promise<StoredLocalIdentity | null> {
  if (cachedIdentity) return cachedIdentity

  const stored = await store.loadLocalIdentity()
  if (stored) {
    cachedIdentity = stored
  }
  return stored
}

export async function generateLocalIdentity(): Promise<StoredLocalIdentity> {
  logger.info('Generating new local identity key pair')

  const [signingPair, dhPair] = await Promise.all([
    generateSigningKeyPair(),
    generateDhKeyPair(),
  ])

  const [signingPubBase64, dhPubBase64] = await Promise.all([
    exportPublicKey(signingPair.publicKey, 'spki'),
    exportPublicKey(dhPair.publicKey, 'raw'),
  ])

  const identity: StoredLocalIdentity = {
    deviceId: crypto.randomUUID(),
    signingPublicKey: signingPair.publicKey,
    signingPrivateKey: signingPair.privateKey,
    dhPublicKey: dhPair.publicKey,
    dhPrivateKey: dhPair.privateKey,
    signingPublicKeyBase64: signingPubBase64,
    dhPublicKeyBase64: dhPubBase64,
    nextPreKeyId: 1,
    createdAt: new Date().toISOString(),
  }

  await store.saveLocalIdentity(identity)
  cachedIdentity = identity

  try { localStorage.setItem('adtmc_device_id', identity.deviceId) } catch { }

  logger.info('Local identity generated and stored')
  return identity
}

async function generateLocalIdentityWithDeviceId(deviceId: string): Promise<StoredLocalIdentity> {
  logger.info('Generating new identity keys with recovered deviceId')

  const [signingPair, dhPair] = await Promise.all([
    generateSigningKeyPair(),
    generateDhKeyPair(),
  ])

  const [signingPubBase64, dhPubBase64] = await Promise.all([
    exportPublicKey(signingPair.publicKey, 'spki'),
    exportPublicKey(dhPair.publicKey, 'raw'),
  ])

  const identity: StoredLocalIdentity = {
    deviceId,
    signingPublicKey: signingPair.publicKey,
    signingPrivateKey: signingPair.privateKey,
    dhPublicKey: dhPair.publicKey,
    dhPrivateKey: dhPair.privateKey,
    signingPublicKeyBase64: signingPubBase64,
    dhPublicKeyBase64: dhPubBase64,
    nextPreKeyId: 1,
    createdAt: new Date().toISOString(),
  }

  await store.saveLocalIdentity(identity)
  cachedIdentity = identity

  logger.info('Identity regenerated with recovered deviceId')
  return identity
}

export async function ensureLocalIdentity(): Promise<StoredLocalIdentity> {
  const existing = await getLocalIdentity()
  if (existing) {
    if (!existing.deviceId) {
      existing.deviceId = crypto.randomUUID()
      await store.saveLocalIdentity(existing)
      cachedIdentity = existing
      try { localStorage.setItem('adtmc_device_id', existing.deviceId) } catch { }
      logger.info('Backfilled deviceId on existing identity')
    }
    try {
      if (localStorage.getItem('adtmc_device_id') !== existing.deviceId) {
        localStorage.setItem('adtmc_device_id', existing.deviceId)
      }
    } catch { }
    return existing
  }

  const fallbackDeviceId = localStorage.getItem('adtmc_device_id')
  if (fallbackDeviceId) {
    logger.info('IDB identity lost — recovering deviceId from localStorage backup')
    const recovered = await generateLocalIdentityWithDeviceId(fallbackDeviceId)
    return recovered
  }

  return generateLocalIdentity()
}

export async function getLocalDeviceId(): Promise<string | null> {
  const identity = await getLocalIdentity()
  if (identity?.deviceId) return identity.deviceId
  return localStorage.getItem('adtmc_device_id')
}


export async function generatePreKeys(
  count: number = SIGNAL.PREKEY_BATCH_SIZE
): Promise<StoredPreKey[]> {
  const identity = await ensureLocalIdentity()
  const startId = identity.nextPreKeyId

  logger.info(`Generating ${count} pre-keys starting at ID ${startId}`)

  const preKeys: StoredPreKey[] = []
  const now = new Date().toISOString()

  for (let i = 0; i < count; i++) {
    const keyId = startId + i
    const keyPair = await generateDhKeyPair()
    const publicKeyBase64 = await exportPublicKey(keyPair.publicKey, 'raw')

    preKeys.push({
      keyId,
      publicKey: keyPair.publicKey,
      privateKey: keyPair.privateKey,
      publicKeyBase64,
      createdAt: now,
    })
  }

  await store.savePreKeys(preKeys)

  identity.nextPreKeyId = startId + count
  await store.saveLocalIdentity(identity)
  cachedIdentity = identity

  logger.info(`Generated and stored ${count} pre-keys`)
  return preKeys
}

export async function consumePreKey(keyId: number): Promise<StoredPreKey | null> {
  const preKey = await store.consumePreKeyAtomic(keyId)
  if (!preKey) {
    logger.warn(`Pre-key ${keyId} not found (already consumed or never existed)`)
  }
  return preKey
}

export async function getPreKeyCount(): Promise<number> {
  const ids = await store.getAllPreKeyIds()
  return ids.length
}


export async function generateSignedPreKey(keyId?: number): Promise<StoredSignedPreKey> {
  const identity = await ensureLocalIdentity()
  const id = keyId ?? (await store.getLatestSignedPreKeyId()) + 1

  logger.info(`Generating signed pre-key with ID ${id}`)

  const keyPair = await generateDhKeyPair()
  const publicKeyBase64 = await exportPublicKey(keyPair.publicKey, 'raw')

  const publicKeyBytes = base64ToUint8(publicKeyBase64)
  const signatureBase64 = await signBytes(identity.signingPrivateKey, publicKeyBytes)

  const spk: StoredSignedPreKey = {
    keyId: id,
    publicKey: keyPair.publicKey,
    privateKey: keyPair.privateKey,
    publicKeyBase64,
    signatureBase64,
    createdAt: new Date().toISOString(),
  }

  await store.saveSignedPreKey(spk)
  logger.info(`Signed pre-key ${id} generated and stored`)

  return spk
}


export async function assemblePublicKeyBundle(
  userId: string,
  deviceId?: string
): Promise<PublicKeyBundle | null> {
  const identity = await getLocalIdentity()
  if (!identity) {
    logger.warn('Cannot assemble bundle: no local identity')
    return null
  }

  const latestSpkId = await store.getLatestSignedPreKeyId()
  if (latestSpkId === 0) {
    logger.warn('Cannot assemble bundle: no signed pre-key')
    return null
  }

  const spk = await store.loadSignedPreKey(latestSpkId)
  if (!spk) {
    logger.warn('Cannot assemble bundle: signed pre-key not found')
    return null
  }

  const preKeyIds = await store.getAllPreKeyIds()
  const oneTimePreKeys: PublicKeyBundle['oneTimePreKeys'] = []

  for (const keyId of preKeyIds) {
    const pk = await store.loadPreKey(keyId)
    if (pk) {
      oneTimePreKeys.push({
        keyId: pk.keyId,
        publicKey: pk.publicKeyBase64,
      })
    }
  }

  return {
    userId,
    deviceId: deviceId ?? identity.deviceId,
    identitySigningKey: identity.signingPublicKeyBase64,
    identityDhKey: identity.dhPublicKeyBase64,
    signedPreKey: {
      keyId: spk.keyId,
      publicKey: spk.publicKeyBase64,
      signature: spk.signatureBase64,
    },
    oneTimePreKeys,
  }
}


export async function storePeerIdentity(
  userId: string,
  deviceId: string,
  signingPublicKeyBase64: string,
  dhPublicKeyBase64: string
): Promise<'new' | 'trusted' | 'changed'> {
  const identityKey = makePeerIdentityKey(userId, deviceId)
  const existing = await store.loadPeerIdentity(identityKey)

  if (!existing) {
    await store.savePeerIdentity({
      userId,
      deviceId,
      identityKey,
      signingPublicKeyBase64,
      dhPublicKeyBase64,
      firstSeen: new Date().toISOString(),
      verified: false,
    })
    return 'new'
  }

  if (
    existing.signingPublicKeyBase64 !== signingPublicKeyBase64 ||
    existing.dhPublicKeyBase64 !== dhPublicKeyBase64
  ) {
    logger.warn(`Identity key change detected for peer ${userId} device ${deviceId}`)
    await store.savePeerIdentity({
      userId,
      deviceId,
      identityKey,
      signingPublicKeyBase64,
      dhPublicKeyBase64,
      firstSeen: new Date().toISOString(),
      verified: false,
    })
    return 'changed'
  }

  return 'trusted'
}

export async function getPeerIdentity(
  userId: string,
  deviceId: string
): Promise<StoredPeerIdentity | null> {
  const identityKey = makePeerIdentityKey(userId, deviceId)
  return store.loadPeerIdentity(identityKey)
}

export async function markPeerVerified(userId: string, deviceId: string): Promise<boolean> {
  const identityKey = makePeerIdentityKey(userId, deviceId)
  const peer = await store.loadPeerIdentity(identityKey)
  if (!peer) {
    logger.warn(`Cannot verify peer ${userId}:${deviceId}: identity not found`)
    return false
  }

  await store.savePeerIdentity({ ...peer, verified: true })
  return true
}


export async function clearSignalKeys(): Promise<void> {
  cachedIdentity = null
  await store.clearSignalStore()
  logger.info('Cleared all signal key material')
}

export async function destroySignalKeys(): Promise<void> {
  cachedIdentity = null
  await store.destroySignalStore()
  try { localStorage.removeItem('adtmc_device_id') } catch { }
  logger.info('Destroyed all signal key material')
}
