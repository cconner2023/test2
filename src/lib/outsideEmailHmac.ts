
import { base64ToBytes } from './base64Utils'

const enc = (s: string) => new TextEncoder().encode(s)

function bytesToHex(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0')
  return out
}

export async function computeEmailHmac(email: string, clinicRawKeyBase64: string): Promise<string> {
  const normalized = email.trim().toLowerCase()
  const ikm = base64ToBytes(clinicRawKeyBase64)
  const base = await crypto.subtle.importKey('raw', ikm as BufferSource, 'HKDF', false, ['deriveBits'])
  const pepperBits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: enc('beacon-outside-entity-email-pepper') as BufferSource,
      info: enc('v1') as BufferSource,
    },
    base,
    256,
  )
  const hmacKey = await crypto.subtle.importKey(
    'raw',
    pepperBits,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const sig = await crypto.subtle.sign('HMAC', hmacKey, enc(normalized) as BufferSource)
  return bytesToHex(new Uint8Array(sig))
}
