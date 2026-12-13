
import { uint8ToBase64, base64ToUint8 } from '../base64Utils'
import { importDhPublicKey, importSigningPublicKey, verifySignature, performDh } from './keyPrimitives'
import type { StoredLocalIdentity } from './types'


async function hkdf(rawSecret: ArrayBuffer, info: string, length = 32): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    rawSecret,
    'HKDF',
    false,
    ['deriveKey']
  )
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(0),
      info: new TextEncoder().encode(info),
    },
    baseKey,
    { name: 'AES-GCM', length: length * 8 },
    false,
    ['encrypt', 'decrypt']
  )
}

async function aesGcmEncrypt(key: CryptoKey, plaintext: Uint8Array): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext as BufferSource)
  return new Uint8Array([...iv, ...new Uint8Array(ct)])
}

async function aesGcmDecrypt(key: CryptoKey, ivAndCt: Uint8Array): Promise<Uint8Array> {
  const iv = ivAndCt.slice(0, 12)
  const ct = ivAndCt.slice(12)
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct)
  return new Uint8Array(pt)
}


export interface SenderCertificate {
  senderUuid: string
  senderIdentitySigningKey: string
  senderIdentityDhKey: string
  recipientUuid: string
  recipientIdentityDhKey: string
  issuedAt: string
  expires: string
  signature: string
}

export interface SealedEnvelope {
  v: 1
  ephemeralKey: string
  ciphertext: string
}


interface SealedPayload {
  cert: SenderCertificate
  inner: Record<string, unknown>
}


export async function seal(
  inner: Record<string, unknown>,
  senderUuid: string,
  myIdentity: StoredLocalIdentity,
  recipientUuid: string,
  recipientDhKeyBase64: string
): Promise<SealedEnvelope> {
  const issuedAt = new Date().toISOString()
  const expires = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()

  const canonicalObj = {
    senderUuid,
    senderIdentitySigningKey: myIdentity.signingPublicKeyBase64,
    senderIdentityDhKey: myIdentity.dhPublicKeyBase64,
    recipientUuid,
    recipientIdentityDhKey: recipientDhKeyBase64,
    issuedAt,
    expires,
  }
  const canonicalJson = JSON.stringify(canonicalObj)

  const canonicalBytes = new TextEncoder().encode(canonicalJson)
  const signatureBuffer = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    myIdentity.signingPrivateKey,
    canonicalBytes
  )
  const signature = uint8ToBase64(new Uint8Array(signatureBuffer))

  const cert: SenderCertificate = {
    ...canonicalObj,
    signature,
  }

  const payload: SealedPayload = { cert, inner }

  const ptBytes = new TextEncoder().encode(JSON.stringify(payload))

  const ephemeralPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  )

  const recipientPubKey = await importDhPublicKey(recipientDhKeyBase64)

  const rawShared = await performDh(ephemeralPair.privateKey, recipientPubKey)

  const aesKey = await hkdf(rawShared, 'sealed-sender-v1')

  const ivAndCt = await aesGcmEncrypt(aesKey, ptBytes)

  const ephemeralPubRaw = await crypto.subtle.exportKey('raw', ephemeralPair.publicKey)
  const ephemeralKey = uint8ToBase64(new Uint8Array(ephemeralPubRaw))

  return {
    v: 1,
    ephemeralKey,
    ciphertext: uint8ToBase64(ivAndCt),
  }
}

export interface UnsealOptions {
  skipExpiry?: boolean
}

export async function unseal(
  envelope: SealedEnvelope,
  _myUuid: string,
  myDhPrivKey: CryptoKey,
  myDhPubKeyBase64: string,
  options?: UnsealOptions
): Promise<{ inner: Record<string, unknown>; senderUuid: string; cert: SenderCertificate }> {
  const ephemeralPubKey = await importDhPublicKey(envelope.ephemeralKey)

  const rawShared = await performDh(myDhPrivKey, ephemeralPubKey)

  const aesKey = await hkdf(rawShared, 'sealed-sender-v1')

  const ivAndCt = base64ToUint8(envelope.ciphertext)

  const ptBytes = await aesGcmDecrypt(aesKey, ivAndCt)

  const payload = JSON.parse(new TextDecoder().decode(ptBytes)) as SealedPayload
  const { cert, inner } = payload

  const canonicalObj = {
    senderUuid: cert.senderUuid,
    senderIdentitySigningKey: cert.senderIdentitySigningKey,
    senderIdentityDhKey: cert.senderIdentityDhKey,
    recipientUuid: cert.recipientUuid,
    recipientIdentityDhKey: cert.recipientIdentityDhKey,
    issuedAt: cert.issuedAt,
    expires: cert.expires,
  }
  const canonicalJson = JSON.stringify(canonicalObj)

  const signingKey = await importSigningPublicKey(cert.senderIdentitySigningKey)

  const valid = await verifySignature(
    signingKey,
    cert.signature,
    new TextEncoder().encode(canonicalJson)
  )
  if (!valid) {
    throw new Error('Sealed sender: invalid cert signature')
  }

  if (!options?.skipExpiry && new Date(cert.expires).getTime() < Date.now()) {
    throw new Error('Sealed sender: sender certificate has expired')
  }

  if (cert.recipientIdentityDhKey !== myDhPubKeyBase64) {
    throw new Error('Sealed sender: cert recipient mismatch')
  }

  return { inner, senderUuid: cert.senderUuid, cert }
}
