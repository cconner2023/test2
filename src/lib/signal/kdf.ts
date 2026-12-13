
import { uint8ToBase64, base64ToUint8 } from '../base64Utils'


const RATCHET_INFO = new TextEncoder().encode('adtmc-ratchet')
const X3DH_INFO = new TextEncoder().encode('adtmc-x3dh')


async function hkdf(
  ikm: BufferSource,
  salt: Uint8Array,
  info: Uint8Array,
  lengthBytes: number
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw', ikm, 'HKDF', false, ['deriveBits']
  )
  const derived = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: salt as BufferSource, info: info as BufferSource },
    key,
    lengthBytes * 8
  )
  return new Uint8Array(derived)
}


export async function kdfRootKey(
  rootKey: string,
  dhOutput: ArrayBuffer
): Promise<{ rootKey: string; chainKey: string }> {
  const salt = base64ToUint8(rootKey)
  const derived = await hkdf(dhOutput, salt, RATCHET_INFO, 64)
  return {
    rootKey: uint8ToBase64(derived.slice(0, 32)),
    chainKey: uint8ToBase64(derived.slice(32, 64)),
  }
}


export async function kdfChainKey(
  chainKey: string
): Promise<{ chainKey: string; messageKey: Uint8Array }> {
  const ckBytes = base64ToUint8(chainKey)
  const hmacKey = await crypto.subtle.importKey(
    'raw', ckBytes as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  )

  const [mkBuffer, ckBuffer] = await Promise.all([
    crypto.subtle.sign('HMAC', hmacKey, new Uint8Array([0x01])),
    crypto.subtle.sign('HMAC', hmacKey, new Uint8Array([0x02])),
  ])

  return {
    messageKey: new Uint8Array(mkBuffer),
    chainKey: uint8ToBase64(new Uint8Array(ckBuffer)),
  }
}


export async function kdfX3dh(dhOutputs: Uint8Array): Promise<Uint8Array> {
  const zeroSalt = new Uint8Array(32)
  return hkdf(dhOutputs as BufferSource, zeroSalt, X3DH_INFO, 32)
}
