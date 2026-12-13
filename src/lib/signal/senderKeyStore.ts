
import { createLogger } from '../../Utilities/Logger'
import { getDb } from './keyStore'
import type { SenderKeyState } from './types'

const logger = createLogger('SenderKeyStore')


function makeSenderKeyId(groupId: string, memberId: string, deviceId: string): string {
  return `${groupId}:${memberId}:${deviceId}`
}


export async function saveSenderKey(key: SenderKeyState): Promise<void> {
  try {
    const db = await getDb()
    await db.put('senderKeys', key, key.senderKeyId)
  } catch (err) {
    logger.warn(`Failed to save sender key ${key.senderKeyId}:`, err)
    throw err
  }
}

export async function loadSenderKey(
  groupId: string,
  memberId: string,
  deviceId: string
): Promise<SenderKeyState | null> {
  try {
    const db = await getDb()
    const record = await db.get('senderKeys', makeSenderKeyId(groupId, memberId, deviceId))
    return record ?? null
  } catch (err) {
    logger.warn(`Failed to load sender key for ${groupId}:${memberId}:${deviceId}:`, err)
    return null
  }
}

export async function loadSenderKeysForGroup(groupId: string): Promise<SenderKeyState[]> {
  try {
    const db = await getDb()
    const tx = db.transaction('senderKeys', 'readonly')
    const results = await tx.objectStore('senderKeys').index('by-groupId').getAll(groupId)
    return results
  } catch (err) {
    logger.warn(`Failed to load sender keys for group ${groupId}:`, err)
    return []
  }
}

export async function loadSenderKeysForMember(memberId: string): Promise<SenderKeyState[]> {
  try {
    const db = await getDb()
    const tx = db.transaction('senderKeys', 'readonly')
    const results = await tx.objectStore('senderKeys').index('by-memberId').getAll(memberId)
    return results
  } catch (err) {
    logger.warn(`Failed to load sender keys for member ${memberId}:`, err)
    return []
  }
}

export async function deleteSenderKey(
  groupId: string,
  memberId: string,
  deviceId: string
): Promise<void> {
  try {
    const db = await getDb()
    await db.delete('senderKeys', makeSenderKeyId(groupId, memberId, deviceId))
  } catch (err) {
    logger.warn(`Failed to delete sender key for ${groupId}:${memberId}:${deviceId}:`, err)
  }
}

export async function deleteSenderKeysForGroup(groupId: string): Promise<void> {
  try {
    const db = await getDb()
    const tx = db.transaction('senderKeys', 'readwrite')
    const store = tx.objectStore('senderKeys')
    const keys = await store.index('by-groupId').getAllKeys(groupId)
    await Promise.all([
      ...keys.map((k) => store.delete(k)),
      tx.done,
    ])
    logger.info(`Deleted ${keys.length} sender key(s) for group ${groupId}`)
  } catch (err) {
    logger.warn(`Failed to delete sender keys for group ${groupId}:`, err)
  }
}

export async function clearAllSenderKeys(): Promise<void> {
  try {
    const db = await getDb()
    await db.clear('senderKeys')
    logger.info('Cleared all sender keys')
  } catch (err) {
    logger.warn('Failed to clear sender keys:', err)
  }
}
