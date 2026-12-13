
import { aesGcmEncrypt, aesGcmDecrypt } from './aesGcm'
import { base64ToBytes, bytesToBase64 } from './base64Utils'

export interface SealedPayload {
  epk: string
  ct: string
}

const HKDF_INFO = new TextEncoder().encode('beacon-outside-session-v1')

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

export async function sealToOutsidePub(outsidePubB64: string, plaintext: string): Promise<SealedPayload> {
  const recipientPub = await importSpkiPub(outsidePubB64)
  const eph = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const aesKey = await deriveAesKey(eph.privateKey, recipientPub)
  const ct = await aesGcmEncrypt(aesKey, new TextEncoder().encode(plaintext))
  const epk = await crypto.subtle.exportKey('spki', eph.publicKey)
  return { epk: bytesToBase64(new Uint8Array(epk)), ct: bytesToBase64(ct) }
}

export async function openSealed(privateKey: CryptoKey, sealed: SealedPayload): Promise<string> {
  const epk = await importSpkiPub(sealed.epk)
  const aesKey = await deriveAesKey(privateKey, epk)
  const pt = await aesGcmDecrypt(aesKey, base64ToBytes(sealed.ct))
  return new TextDecoder().decode(pt)
}
