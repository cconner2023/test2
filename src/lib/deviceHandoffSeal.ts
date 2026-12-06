import { aesGcmEncrypt, aesGcmDecrypt } from './aesGcm'
import { base64ToBytes, bytesToBase64 } from './base64Utils'

export interface HandoffSealed {

  epk: string

  ct: string
}

export interface HandoffKeypair {

  publicKeyB64: string

  privateKey: CryptoKey
}

const HKDF_INFO = new TextEncoder().encode('beacon-device-handoff-v1')

function importSpkiPub(b64: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('spki', base64ToBytes(b64) as BufferSource, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
}

async function deriveAesKey(privateKey: CryptoKey, publicKey: CryptoKey): Promise<CryptoKey> {
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: publicKey }, privateKey, 256)
  const hkdf = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0) as BufferSource, info: HKDF_INFO as BufferSource },
    hkdf,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function generateHandoffKeypair(): Promise<HandoffKeypair> {
  const pair = (await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits'],
  )) as CryptoKeyPair
  const spki = await crypto.subtle.exportKey('spki', pair.publicKey)
  return { publicKeyB64: bytesToBase64(new Uint8Array(spki)), privateKey: pair.privateKey }
}

export async function sealToHandoffPub(linkeePubB64: string, plaintext: string): Promise<HandoffSealed> {
  const recipientPub = await importSpkiPub(linkeePubB64)
  const eph = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const aesKey = await deriveAesKey(eph.privateKey, recipientPub)
  const ct = await aesGcmEncrypt(aesKey, new TextEncoder().encode(plaintext))
  const epk = await crypto.subtle.exportKey('spki', eph.publicKey)
  return { epk: bytesToBase64(new Uint8Array(epk)), ct: bytesToBase64(ct) }
}

export async function openHandoffSealed(privateKey: CryptoKey, sealed: HandoffSealed): Promise<string> {
  const epk = await importSpkiPub(sealed.epk)
  const aesKey = await deriveAesKey(privateKey, epk)
  const pt = await aesGcmDecrypt(aesKey, base64ToBytes(sealed.ct))
  return new TextDecoder().decode(pt)
}
