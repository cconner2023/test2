
import { type DBSchema } from 'idb'
import { createLogger } from '../../Utilities/Logger'
import { createIdbSingleton } from '../idbFactory'
import type {
  StoredLocalIdentity,
  StoredPreKey,
  StoredSignedPreKey,
  StoredPeerIdentity,
  StoredSession,
  SenderKeyState,
} from './types'

const logger = createLogger('SignalKeyStore')


interface SignalDB extends DBSchema {
  localIdentity: {
    key: string
    value: StoredLocalIdentity
  }
  preKeys: {
    key: number
    value: StoredPreKey
  }
  signedPreKeys: {
    key: number
    value: StoredSignedPreKey
  }
  peerIdentities: {
    key: string
    value: StoredPeerIdentity
  }
  sessions: {
    key: string
    value: StoredSession
    indexes: { 'by-peerId': string }
  }
  senderKeys: {
    key: string
    value: SenderKeyState
    indexes: {
      'by-groupId': string
      'by-memberId': string
    }
  }
  groupSecrets: {
    key: string
    value: { groupId: string; secret: string; epoch?: number }
  }
}

const SIGNAL_DB_NAME = 'adtmc-signal-store'
const SIGNAL_DB_VERSION = 5
const LOCAL_IDENTITY_KEY = 'self'

export const { getDb, destroy: destroySignalDb } = createIdbSingleton<SignalDB>(
  SIGNAL_DB_NAME,
  SIGNAL_DB_VERSION,
  {
    upgrade(db, oldVersion, _newVersion, tx) {
      if (oldVersion < 1) {
        db.createObjectStore('localIdentity')
        db.createObjectStore('preKeys')
        db.createObjectStore('signedPreKeys')
        db.createObjectStore('peerIdentities')
      }
      if (oldVersion < 2) {
        if (!db.objectStoreNames.contains('sessions')) {
          db.createObjectStore('sessions')
        }
      }
      if (oldVersion < 3) {
        const store = tx.objectStore('sessions')
        if (!store.indexNames.contains('by-peerId')) {
          store.createIndex('by-peerId', 'peerId')
        }
      }
      if (oldVersion < 4) {
        if (!db.objectStoreNames.contains('senderKeys')) {
          const senderKeyStore = db.createObjectStore('senderKeys')
          senderKeyStore.createIndex('by-groupId', 'groupId')
          senderKeyStore.createIndex('by-memberId', 'memberId')
        }
      }
      if (oldVersion < 5) {
        if (!db.objectStoreNames.contains('groupSecrets')) {
          db.createObjectStore('groupSecrets')
        }
      }
    },
  },
)


export async function loadLocalIdentity(): Promise<StoredLocalIdentity | null> {
  try {
    const db = await getDb()
    const identity = await db.get('localIdentity', LOCAL_IDENTITY_KEY)
    return identity ?? null
  } catch (err) {
    logger.warn('Failed to load local identity:', err)
    return null
  }
}

export async function saveLocalIdentity(identity: StoredLocalIdentity): Promise<void> {
  const db = await getDb()
  await db.put('localIdentity', identity, LOCAL_IDENTITY_KEY)
}


export async function loadPreKey(keyId: number): Promise<StoredPreKey | null> {
  try {
    const db = await getDb()
    const preKey = await db.get('preKeys', keyId)
    return preKey ?? null
  } catch (err) {
    logger.warn(`Failed to load pre-key ${keyId}:`, err)
    return null
  }
}

export async function savePreKeys(preKeys: StoredPreKey[]): Promise<void> {
  const db = await getDb()
  const tx = db.transaction('preKeys', 'readwrite')
  await Promise.all([
    ...preKeys.map((pk) => tx.store.put(pk, pk.keyId)),
    tx.done,
  ])
}

export async function removePreKey(keyId: number): Promise<void> {
  try {
    const db = await getDb()
    await db.delete('preKeys', keyId)
  } catch (err) {
    logger.warn(`Failed to remove pre-key ${keyId}:`, err)
  }
}

export async function consumePreKeyAtomic(keyId: number): Promise<StoredPreKey | null> {
  try {
    const db = await getDb()
    const tx = db.transaction('preKeys', 'readwrite')
    const preKey = await tx.store.get(keyId)
    if (!preKey) {
      await tx.done
      return null
    }
    await tx.store.delete(keyId)
    await tx.done
    return preKey
  } catch (err) {
    logger.warn(`Failed to atomically consume pre-key ${keyId}:`, err)
    return null
  }
}

export async function getAllPreKeyIds(): Promise<number[]> {
  try {
    const db = await getDb()
    return await db.getAllKeys('preKeys')
  } catch (err) {
    logger.warn('Failed to get pre-key IDs:', err)
    return []
  }
}


export async function loadSignedPreKey(keyId: number): Promise<StoredSignedPreKey | null> {
  try {
    const db = await getDb()
    const spk = await db.get('signedPreKeys', keyId)
    return spk ?? null
  } catch (err) {
    logger.warn(`Failed to load signed pre-key ${keyId}:`, err)
    return null
  }
}

export async function saveSignedPreKey(spk: StoredSignedPreKey): Promise<void> {
  const db = await getDb()
  await db.put('signedPreKeys', spk, spk.keyId)
}

export async function getLatestSignedPreKeyId(): Promise<number> {
  try {
    const db = await getDb()
    const keys = await db.getAllKeys('signedPreKeys')
    return keys.length > 0 ? Math.max(...keys) : 0
  } catch (err) {
    logger.warn('Failed to get latest signed pre-key ID:', err)
    return 0
  }
}

export async function loadLatestSignedPreKey(): Promise<StoredSignedPreKey | null> {
  try {
    const latestId = await getLatestSignedPreKeyId()
    if (latestId === 0) return null
    return await loadSignedPreKey(latestId)
  } catch (err) {
    logger.warn('Failed to load latest signed pre-key:', err)
    return null
  }
}

export async function pruneOldSignedPreKeys(maxAgeDays: number): Promise<number> {
  try {
    const db = await getDb()
    const all = await db.getAll('signedPreKeys')
    if (all.length <= 1) return 0

    const latestId = Math.max(...all.map(s => s.keyId))
    const cutoff = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000
    const toDelete = all.filter(
      s => s.keyId !== latestId && new Date(s.createdAt).getTime() < cutoff
    )

    if (toDelete.length === 0) return 0

    const tx = db.transaction('signedPreKeys', 'readwrite')
    await Promise.all([
      ...toDelete.map(s => tx.store.delete(s.keyId)),
      tx.done,
    ])

    logger.info(`Pruned ${toDelete.length} old signed pre-key(s)`)
    return toDelete.length
  } catch (err) {
    logger.warn('Failed to prune old signed pre-keys:', err)
    return 0
  }
}


export async function loadPeerIdentity(identityKey: string): Promise<StoredPeerIdentity | null> {
  try {
    const db = await getDb()
    const peer = await db.get('peerIdentities', identityKey)
    return peer ?? null
  } catch (err) {
    logger.warn(`Failed to load peer identity for ${identityKey}:`, err)
    return null
  }
}

export async function savePeerIdentity(peer: StoredPeerIdentity): Promise<void> {
  const db = await getDb()
  await db.put('peerIdentities', peer, peer.identityKey)
}

export async function getAllPeerIdentities(): Promise<StoredPeerIdentity[]> {
  try {
    const db = await getDb()
    return await db.getAll('peerIdentities')
  } catch (err) {
    logger.warn('Failed to get peer identities:', err)
    return []
  }
}


export async function loadSession(sessionKey: string): Promise<StoredSession | null> {
  try {
    const db = await getDb()
    const session = await db.get('sessions', sessionKey)
    return session ?? null
  } catch (err) {
    logger.warn(`Failed to load session for ${sessionKey}:`, err)
    return null
  }
}

export async function saveSession(session: StoredSession): Promise<void> {
  const db = await getDb()
  await db.put('sessions', session, session.sessionKey)
}

export async function deleteSession(sessionKey: string): Promise<void> {
  try {
    const db = await getDb()
    await db.delete('sessions', sessionKey)
  } catch (err) {
    logger.warn(`Failed to delete session for ${sessionKey}:`, err)
  }
}

export async function loadSessionsForPeer(peerId: string): Promise<StoredSession[]> {
  try {
    const db = await getDb()
    const tx = db.transaction('sessions', 'readonly')
    const sessions = await tx.objectStore('sessions').index('by-peerId').getAll(peerId)
    return sessions
  } catch (err) {
    logger.warn(`Failed to load sessions for peer ${peerId}:`, err)
    return []
  }
}


export async function clearSignalStore(): Promise<void> {
  try {
    const db = await getDb()
    const tx = db.transaction(
      ['localIdentity', 'preKeys', 'signedPreKeys', 'peerIdentities', 'sessions', 'senderKeys', 'groupSecrets'],
      'readwrite'
    )
    await Promise.all([
      tx.objectStore('localIdentity').clear(),
      tx.objectStore('preKeys').clear(),
      tx.objectStore('signedPreKeys').clear(),
      tx.objectStore('peerIdentities').clear(),
      tx.objectStore('sessions').clear(),
      tx.objectStore('senderKeys').clear(),
      tx.objectStore('groupSecrets').clear(),
      tx.done,
    ])
    logger.info('Cleared signal key store')
  } catch (err) {
    logger.warn('Failed to clear signal key store:', err)
  }
}

export async function destroySignalStore(): Promise<void> {
  logger.info('Destroyed signal key store database')
  await destroySignalDb()
}
