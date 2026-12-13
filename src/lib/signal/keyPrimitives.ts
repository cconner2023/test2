
import { uint8ToBase64, base64ToUint8 } from '../base64Utils'
import { SIGNAL } from '../constants'


export const ECDH_PARAMS: EcKeyGenParams = { name: 'ECDH', namedCurve: SIGNAL.CURVE }
export const ECDSA_PARAMS: EcKeyGenParams = { name: 'ECDSA', namedCurve: SIGNAL.CURVE }
export const ECDSA_SIGN_PARAMS: EcdsaParams = { name: 'ECDSA', hash: 'SHA-256' }


export async function generateDhKeyPair(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey(ECDH_PARAMS, true, ['deriveKey', 'deriveBits'])
}

export async function generateSigningKeyPair(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey(ECDSA_PARAMS, true, ['sign', 'verify'])
}


export async function exportPublicKey(
  key: CryptoKey,
  format: 'raw' | 'spki' = 'raw'
): Promise<string> {
  const exported = await crypto.subtle.exportKey(format, key)
  return uint8ToBase64(new Uint8Array(exported))
}

export async function importDhPublicKey(base64: string): Promise<CryptoKey> {
  const keyBytes = base64ToUint8(base64)
  return crypto.subtle.importKey(
    'raw',
    keyBytes.buffer as ArrayBuffer,
    ECDH_PARAMS,
    true,
    []
  )
}

export async function importSigningPublicKey(base64: string): Promise<CryptoKey> {
  const keyBytes = base64ToUint8(base64)
  return crypto.subtle.importKey(
    'spki',
    keyBytes.buffer as ArrayBuffer,
    ECDSA_PARAMS,
    true,
    ['verify']
  )
}


export async function signBytes(privateKey: CryptoKey, data: Uint8Array): Promise<string> {
  const signature = await crypto.subtle.sign(ECDSA_SIGN_PARAMS, privateKey, data as BufferSource)
  return uint8ToBase64(new Uint8Array(signature))
}

export async function verifySignature(
  publicKey: CryptoKey,
  signatureBase64: string,
  data: Uint8Array
): Promise<boolean> {
  const sigBytes = base64ToUint8(signatureBase64)
  return crypto.subtle.verify(ECDSA_SIGN_PARAMS, publicKey, sigBytes as BufferSource, data as BufferSource)
}


export async function performDh(
  privateKey: CryptoKey,
  peerPublicKey: CryptoKey
): Promise<ArrayBuffer> {
  return crypto.subtle.deriveBits(
    { name: 'ECDH', public: peerPublicKey },
    privateKey,
    256
  )
}


export function makePeerIdentityKey(userId: string, deviceId: string): string {
  return `${userId}:${deviceId}`
}
