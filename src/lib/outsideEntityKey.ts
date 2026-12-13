
import { aesGcmEncrypt, aesGcmDecrypt } from './aesGcm'
import { base64ToBytes, bytesToBase64 } from './base64Utils'

export interface WrappedOutsidePriv {
  v: 1
  blob: string
}

const WRAP_INFO = new TextEncoder().encode('beacon-outside-entity-wrap-v1')

async function deriveWrapKey(fragmentSecret: string, code: string): Promise<CryptoKey> {
  const ikm = new TextEncoder().encode(fragmentSecret)
  const salt = new TextEncoder().encode(code)
  const base = await crypto.subtle.importKey('raw', ikm as BufferSource, 'HKDF', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: salt as BufferSource, info: WRAP_INFO as BufferSource },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export interface OutsideKeypair {
  privateKey: CryptoKey
  publicKeyB64: string
}

export async function generateOutsideKeypair(): Promise<OutsideKeypair> {
  const pair = (await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  )) as CryptoKeyPair
  const spki = await crypto.subtle.exportKey('spki', pair.publicKey)
  return { privateKey: pair.privateKey, publicKeyB64: bytesToBase64(new Uint8Array(spki)) }
}

export async function wrapOutsidePriv(
  privateKey: CryptoKey,
  fragmentSecret: string,
  code: string,
): Promise<WrappedOutsidePriv> {
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', privateKey))
  const W = await deriveWrapKey(fragmentSecret, code)
  const sealed = await aesGcmEncrypt(W, pkcs8)
  return { v: 1, blob: bytesToBase64(sealed) }
}

export async function unwrapOutsidePriv(
  wrapped: WrappedOutsidePriv,
  fragmentSecret: string,
  code: string,
): Promise<CryptoKey> {
  const W = await deriveWrapKey(fragmentSecret, code)
  const pkcs8 = await aesGcmDecrypt(W, base64ToBytes(wrapped.blob))
  return crypto.subtle.importKey('pkcs8', pkcs8 as BufferSource, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits'])
}
