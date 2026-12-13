
import { createLogger } from '../../Utilities/Logger'
import { uint8ToBase64, base64ToUint8 } from '../base64Utils'
import { SIGNAL } from '../constants'
import { performDh, importDhPublicKey, importSigningPublicKey, verifySignature } from './keyPrimitives'
import { kdfX3dh } from './kdf'
import { concat } from './cryptoUtils'
import type { StoredLocalIdentity, PublicKeyBundle } from './types'

const logger = createLogger('SignalX3DH')


export interface X3dhInitiatorResult {
  sharedSecret: Uint8Array
  associatedData: Uint8Array
  ephemeralPublicKeyBase64: string
  signedPreKeyId: number
  oneTimePreKeyId: number | null
}

export interface X3dhResponderResult {
  sharedSecret: Uint8Array
  associatedData: Uint8Array
}


export async function x3dhInitiate(
  ourIdentity: StoredLocalIdentity,
  peerBundle: PublicKeyBundle
): Promise<X3dhInitiatorResult> {
  const [peerIdentityDhKey, peerSignedPreKey, peerSigningKey] = await Promise.all([
    importDhPublicKey(peerBundle.identityDhKey),
    importDhPublicKey(peerBundle.signedPreKey.publicKey),
    importSigningPublicKey(peerBundle.identitySigningKey),
  ])

  const spkBytes = base64ToUint8(peerBundle.signedPreKey.publicKey)
  const valid = await verifySignature(peerSigningKey, peerBundle.signedPreKey.signature, spkBytes)
  if (!valid) {
    throw new Error('Signed pre-key signature verification failed')
  }

  const ephemeralPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: SIGNAL.CURVE } as EcKeyGenParams,
    true,
    ['deriveKey', 'deriveBits']
  )
  const ephemeralPubExported = await crypto.subtle.exportKey('raw', ephemeralPair.publicKey)
  const ephemeralPubBase64 = uint8ToBase64(new Uint8Array(ephemeralPubExported))

  const [dh1, dh2, dh3] = await Promise.all([
    performDh(ourIdentity.dhPrivateKey, peerSignedPreKey),
    performDh(ephemeralPair.privateKey, peerIdentityDhKey),
    performDh(ephemeralPair.privateKey, peerSignedPreKey),
  ])

  let dhConcat: Uint8Array
  let usedOtpkId: number | null = null

  if (peerBundle.oneTimePreKeys.length > 0) {
    const otpk = peerBundle.oneTimePreKeys[0]
    const peerOtpk = await importDhPublicKey(otpk.publicKey)
    const dh4 = await performDh(ephemeralPair.privateKey, peerOtpk)
    dhConcat = concat(
      new Uint8Array(dh1), new Uint8Array(dh2),
      new Uint8Array(dh3), new Uint8Array(dh4)
    )
    usedOtpkId = otpk.keyId
  } else {
    dhConcat = concat(
      new Uint8Array(dh1), new Uint8Array(dh2), new Uint8Array(dh3)
    )
  }

  const sharedSecret = await kdfX3dh(dhConcat)

  const associatedData = concat(
    base64ToUint8(ourIdentity.dhPublicKeyBase64),
    base64ToUint8(peerBundle.identityDhKey)
  )

  logger.info('X3DH initiation complete')
  return {
    sharedSecret,
    associatedData,
    ephemeralPublicKeyBase64: ephemeralPubBase64,
    signedPreKeyId: peerBundle.signedPreKey.keyId,
    oneTimePreKeyId: usedOtpkId,
  }
}


export async function x3dhRespond(
  ourIdentity: StoredLocalIdentity,
  signedPreKeyPair: { publicKey: CryptoKey; privateKey: CryptoKey },
  oneTimePreKeyPair: { publicKey: CryptoKey; privateKey: CryptoKey } | null,
  peerIdentityDhKeyBase64: string,
  peerEphemeralKeyBase64: string
): Promise<X3dhResponderResult> {
  const [peerIdentityDhKey, peerEphemeralKey] = await Promise.all([
    importDhPublicKey(peerIdentityDhKeyBase64),
    importDhPublicKey(peerEphemeralKeyBase64),
  ])

  const [dh1, dh2, dh3] = await Promise.all([
    performDh(signedPreKeyPair.privateKey, peerIdentityDhKey),
    performDh(ourIdentity.dhPrivateKey, peerEphemeralKey),
    performDh(signedPreKeyPair.privateKey, peerEphemeralKey),
  ])

  let dhConcat: Uint8Array

  if (oneTimePreKeyPair) {
    const dh4 = await performDh(oneTimePreKeyPair.privateKey, peerEphemeralKey)
    dhConcat = concat(
      new Uint8Array(dh1), new Uint8Array(dh2),
      new Uint8Array(dh3), new Uint8Array(dh4)
    )
  } else {
    dhConcat = concat(
      new Uint8Array(dh1), new Uint8Array(dh2), new Uint8Array(dh3)
    )
  }

  const sharedSecret = await kdfX3dh(dhConcat)

  const associatedData = concat(
    base64ToUint8(peerIdentityDhKeyBase64),
    base64ToUint8(ourIdentity.dhPublicKeyBase64)
  )

  logger.info('X3DH response complete')
  return { sharedSecret, associatedData }
}
