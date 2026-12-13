import { aesGcmEncrypt, aesGcmDecrypt } from '../aesGcm'
import { bytesToBase64, base64ToBytes } from '../base64Utils'
import { getDb } from './keyStore'
import { createLogger } from '../../Utilities/Logger'

const logger = createLogger('GroupNameCrypto')

const ENC_PREFIX = 'genc:'
const enc = new TextEncoder()


export interface GroupSecretMeta {
  secret: string
  epoch: number
}

export async function getGroupSecret(groupId: string): Promise<string | null> {
  try {
    const db = await getDb()
    const row = await db.get('groupSecrets', groupId)
    return row?.secret ?? null
  } catch (err) {
    logger.warn('Failed to load group secret:', err)
    return null
  }
}

export async function getGroupSecretMeta(groupId: string): Promise<GroupSecretMeta | null> {
  try {
    const db = await getDb()
    const row = await db.get('groupSecrets', groupId)
    if (!row?.secret) return null
    return { secret: row.secret, epoch: row.epoch ?? 0 }
  } catch (err) {
    logger.warn('Failed to load group secret meta:', err)
    return null
  }
}

export async function setGroupSecret(groupId: string, secret: string, epoch = 0): Promise<void> {
  try {
    const db = await getDb()
    await db.put('groupSecrets', { groupId, secret, epoch }, groupId)
  } catch (err) {
    logger.warn('Failed to save group secret:', err)
  }
}

export async function deleteGroupSecret(groupId: string): Promise<void> {
  try {
    const db = await getDb()
    await db.delete('groupSecrets', groupId)
  } catch (err) {
    logger.warn('Failed to delete group secret:', err)
  }
}

export function generateGroupSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return bytesToBase64(bytes)
}


async function deriveKey(secret: string): Promise<CryptoKey> {
  const ikm = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HKDF' },
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: enc.encode('adtmc-group-name-v1'),
      info: enc.encode('group-name-encryption'),
    },
    ikm,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

async function resolveKey(groupId: string): Promise<CryptoKey> {
  const secret = await getGroupSecret(groupId)
  if (secret) {
    return deriveKey(secret)
  }
  logger.warn(`No group secret found for ${groupId} — falling back to legacy groupId derivation`)
  return deriveKey(groupId)
}


export async function encryptGroupName(groupId: string, name: string): Promise<string> {
  const key = await resolveKey(groupId)
  const combined = await aesGcmEncrypt(key, enc.encode(name))
  return ENC_PREFIX + bytesToBase64(combined)
}

export async function decryptGroupName(groupId: string, encryptedName: string): Promise<string> {
  if (!encryptedName.startsWith(ENC_PREFIX)) return encryptedName
  try {
    const combined = base64ToBytes(encryptedName.slice(ENC_PREFIX.length))
    const key = await resolveKey(groupId)
    const plain = await aesGcmDecrypt(key, combined)
    return new TextDecoder().decode(plain)
  } catch {
    return encryptedName
  }
}
