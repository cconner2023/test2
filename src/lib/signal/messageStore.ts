
import { type DBSchema } from 'idb'
import { createLogger } from '../../Utilities/Logger'
import { createIdbSingleton } from '../idbFactory'
import { encryptString, decryptString } from '../secureStorage'
import type { DecryptedSignalMessage } from './transportTypes'
import type { ClinicMedic } from '../../Types/SupervisorTestTypes'
import { serverNowIso } from '../serverClock'

const logger = createLogger('MessageStore')


export interface StoredMessage extends DecryptedSignalMessage {
  peerId: string
}


interface MessageDB extends DBSchema {
  messages: {
    key: string
    value: StoredMessage
    indexes: {
      'by-peer': string
      'by-peer-time': [string, string]
    }
  }
  conversationTombstones: {
    key: string
    value: {
      conversationKey: string
      deletedAt: string
      recordedAt?: string
    }
  }
  originTombstones: {
    key: string
    value: {
      originId: string
      deletedAt: string
    }
  }
  peerProfiles: {
    key: string
    value: ClinicMedic
  }
}

const MESSAGE_DB_NAME = 'adtmc-message-store'
const MESSAGE_DB_VERSION = 5

const { getDb, destroy: destroyMessageDb } = createIdbSingleton<MessageDB>(
  MESSAGE_DB_NAME,
  MESSAGE_DB_VERSION,
  {
    upgrade(db, oldVersion, _newVersion, transaction) {
      if (oldVersion < 2) {
        const store = db.objectStoreNames.contains('messages')
          ? transaction.objectStore('messages')
          : db.createObjectStore('messages', { keyPath: 'id' })
        if (!store.indexNames.contains('by-peer')) {
          store.createIndex('by-peer', 'peerId')
        }
        if (!store.indexNames.contains('by-peer-time')) {
          store.createIndex('by-peer-time', ['peerId', 'createdAt'])
        }
      }
      if (oldVersion < 3) {
        if (!db.objectStoreNames.contains('conversationTombstones')) {
          db.createObjectStore('conversationTombstones', { keyPath: 'conversationKey' })
        }
      }
      if (oldVersion < 4) {
        if (!db.objectStoreNames.contains('originTombstones')) {
          db.createObjectStore('originTombstones', { keyPath: 'originId' })
        }
      }
      if (oldVersion < 5) {
        if (!db.objectStoreNames.contains('peerProfiles')) {
          db.createObjectStore('peerProfiles', { keyPath: 'id' })
        }
      }
    },
  },
)


async function encryptMessage(msg: StoredMessage): Promise<StoredMessage> {
  const encrypted = { ...msg }
  if (encrypted.plaintext) {
    encrypted.plaintext = await encryptString(encrypted.plaintext)
  }
  if (encrypted.content) {
    ;(encrypted as Record<string, unknown>).content =
      await encryptString(JSON.stringify(encrypted.content))
  }
  return encrypted
}

async function decryptMessage(msg: StoredMessage): Promise<StoredMessage> {
  const decrypted = { ...msg }
  if (decrypted.plaintext) {
    decrypted.plaintext = await decryptString(decrypted.plaintext)
  }
  if (decrypted.content) {
    const raw = decrypted.content as unknown
    if (typeof raw === 'string') {
      try {
        decrypted.content = JSON.parse(await decryptString(raw))
      } catch { }
    }
  }
  return decrypted
}


let _onMessageSaved: ((localUserId: string) => void) | null = null

export function setOnMessageSaved(cb: ((localUserId: string) => void) | null): void {
  _onMessageSaved = cb
}


export async function saveTombstone(
  conversationKey: string,
  deletedAt: string,
  recordedAt: string = serverNowIso(),
): Promise<void> {
  try {
    const db = await getDb()
    await db.put('conversationTombstones', { conversationKey, deletedAt, recordedAt })
  } catch (err) {
    logger.warn('Failed to save tombstone:', err)
  }
}

export async function getTombstone(conversationKey: string): Promise<string | null> {
  try {
    const db = await getDb()
    const row = await db.get('conversationTombstones', conversationKey)
    return row?.deletedAt ?? null
  } catch (err) {
    logger.warn('Failed to get tombstone:', err)
    return null
  }
}

export async function getAllTombstones(): Promise<Record<string, string>> {
  try {
    const db = await getDb()
    const all = await db.getAll('conversationTombstones')
    const result: Record<string, string> = {}
    for (const row of all) {
      result[row.conversationKey] = row.deletedAt
    }
    return result
  } catch (err) {
    logger.warn('Failed to load tombstones:', err)
    return {}
  }
}

export async function deleteTombstone(conversationKey: string): Promise<void> {
  try {
    const db = await getDb()
    await db.delete('conversationTombstones', conversationKey)
  } catch (err) {
    logger.warn('Failed to delete tombstone:', err)
  }
}

export async function cleanExpiredTombstones(): Promise<void> {
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
  try {
    const db = await getDb()
    const convoAll = await db.getAll('conversationTombstones')
    const convoTx = db.transaction('conversationTombstones', 'readwrite')
    await Promise.all(
      convoAll
        .filter(row => (row.recordedAt ?? row.deletedAt) < cutoff)
        .map(row => convoTx.store.delete(row.conversationKey)),
    )
    await convoTx.done
  } catch (err) {
    logger.warn('Failed to clean expired conversation tombstones:', err)
  }
  try {
    const db = await getDb()
    const originAll = await db.getAll('originTombstones')
    const originTx = db.transaction('originTombstones', 'readwrite')
    await Promise.all(
      originAll
        .filter(row => row.deletedAt < cutoff)
        .map(row => originTx.store.delete(row.originId)),
    )
    await originTx.done
  } catch (err) {
    logger.warn('Failed to clean expired origin tombstones:', err)
  }
}


export async function saveOriginTombstones(originIds: string[], deletedAt: string): Promise<void> {
  if (originIds.length === 0) return
  try {
    const db = await getDb()
    const tx = db.transaction('originTombstones', 'readwrite')
    await Promise.all(originIds.map(originId => tx.store.put({ originId, deletedAt })))
    await tx.done
  } catch (err) {
    logger.warn('Failed to save origin tombstones:', err)
  }
}

export async function getOriginTombstone(originId: string): Promise<string | null> {
  try {
    const db = await getDb()
    const row = await db.get('originTombstones', originId)
    return row?.deletedAt ?? null
  } catch (err) {
    logger.warn('Failed to get origin tombstone:', err)
    return null
  }
}

export async function getAllOriginTombstones(): Promise<Record<string, string>> {
  try {
    const db = await getDb()
    const all = await db.getAll('originTombstones')
    const result: Record<string, string> = {}
    for (const row of all) {
      result[row.originId] = row.deletedAt
    }
    return result
  } catch (err) {
    logger.warn('Failed to load origin tombstones:', err)
    return {}
  }
}


export async function saveMessage(
  msg: DecryptedSignalMessage,
  localUserId: string,
  _options?: { preserveReadAt?: boolean }
): Promise<void> {
  try {
    const peerId = msg.groupId ?? (msg.senderId === localUserId ? msg.recipientId : msg.senderId)

    const tombstone = await getTombstone(peerId)
    if (tombstone && msg.createdAt < tombstone) {
      return
    }
    if (msg.originId) {
      const originTombstone = await getOriginTombstone(msg.originId)
      if (originTombstone) {
        return
      }
    }

    let stored: StoredMessage = { ...msg, peerId }
    const db = await getDb()

    if (!stored.readAt) {
      const existing = await db.get('messages', stored.id)
      if (existing?.readAt) {
        stored = { ...stored, readAt: existing.readAt }
      }
    }

    const encrypted = await encryptMessage(stored)
    await db.put('messages', encrypted)
    _onMessageSaved?.(localUserId)
  } catch (err) {
    logger.warn('Failed to save message:', err)
  }
}

export async function hasMessage(messageId: string): Promise<boolean> {
  try {
    const db = await getDb()
    return (await db.getKey('messages', messageId)) !== undefined
  } catch {
    return false
  }
}


export async function loadConversation(peerId: string): Promise<DecryptedSignalMessage[]> {
  try {
    const db = await getDb()
    const messages = await db.getAllFromIndex('messages', 'by-peer-time', IDBKeyRange.bound(
      [peerId, ''],
      [peerId, '\uffff'],
    ))
    return Promise.all(messages.map(decryptMessage))
  } catch (err) {
    logger.warn(`Failed to load conversation for ${peerId}:`, err)
    return []
  }
}

export async function loadAllConversations(): Promise<Record<string, DecryptedSignalMessage[]>> {
  try {
    const db = await getDb()
    const all = await db.getAll('messages')
    const decrypted = await Promise.all(all.map(decryptMessage))
    const grouped: Record<string, DecryptedSignalMessage[]> = {}

    for (const msg of decrypted) {
      const peer = (msg as StoredMessage).peerId
      if (!grouped[peer]) grouped[peer] = []
      grouped[peer].push(msg)
    }

    for (const peer of Object.keys(grouped)) {
      grouped[peer].sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
      )
      const seenOrigins = new Set<string>()
      grouped[peer] = grouped[peer].filter(msg => {
        if (msg.originId) {
          if (seenOrigins.has(msg.originId)) return false
          seenOrigins.add(msg.originId)
        }
        return true
      })
    }

    return grouped
  } catch (err) {
    logger.warn('Failed to load all conversations:', err)
    return {}
  }
}

export async function loadUnreadCounts(
  localUserId: string,
): Promise<Record<string, number>> {
  try {
    const db = await getDb()
    const all = await db.getAll('messages')
    const counts: Record<string, number> = {}

    for (const msg of all) {
      if (
        msg.senderId !== localUserId &&
        !msg.readAt &&
        msg.messageType !== 'request-accepted'
      ) {
        counts[msg.peerId] = (counts[msg.peerId] ?? 0) + 1
      }
    }

    return counts
  } catch (err) {
    logger.warn('Failed to load unread counts:', err)
    return {}
  }
}


export async function markDelivered(
  messageIds: string[],
  deliveredBy: string,
): Promise<void> {
  if (messageIds.length === 0) return
  try {
    const db = await getDb()
    const tx = db.transaction('messages', 'readwrite')
    await Promise.all(
      messageIds.map(async (id) => {
        const msg = await tx.store.get(id)
        if (!msg) return
        const deliveredTo = msg.deliveredTo ?? []
        if (deliveredBy && !deliveredTo.includes(deliveredBy)) {
          msg.deliveredTo = [...deliveredTo, deliveredBy]
        }
        msg.status = 'delivered'
        await tx.store.put(msg)
      }),
    )
    await tx.done
  } catch (err) {
    logger.warn('Failed to persist delivery delta:', err)
  }
}

export async function updateReadAt(
  messageIds: string[],
  readAt: string,
): Promise<void> {
  try {
    const db = await getDb()
    const tx = db.transaction('messages', 'readwrite')

    await Promise.all(
      messageIds.map(async (id) => {
        const msg = await tx.store.get(id)
        if (msg) {
          msg.readAt = readAt
          await tx.store.put(msg)
        }
      }),
    )

    await tx.done
  } catch (err) {
    logger.warn('Failed to update readAt:', err)
  }
}

export async function updateMessageStatus(
  messageIds: string[],
  status: 'sending' | 'sent' | 'delivered',
): Promise<void> {
  try {
    const db = await getDb()
    const tx = db.transaction('messages', 'readwrite')
    await Promise.all(
      messageIds.map(async (id) => {
        const msg = await tx.store.get(id)
        if (msg) {
          msg.status = status
          await tx.store.put(msg)
        }
      }),
    )
    await tx.done
  } catch (err) {
    logger.warn('Failed to update message status:', err)
  }
}

export async function updateMessageText(
  messageId: string,
  newText: string,
): Promise<void> {
  try {
    const db = await getDb()
    const msg = await db.get('messages', messageId)
    if (msg) {
      msg.plaintext = await encryptString(newText)
      await db.put('messages', msg)
    }
  } catch (err) {
    logger.warn('Failed to update message text:', err)
  }
}

export async function deleteMessages(messageIds: string[]): Promise<void> {
  try {
    const db = await getDb()
    const tx = db.transaction('messages', 'readwrite')
    await Promise.all(messageIds.map(id => tx.store.delete(id)))
    await tx.done
  } catch (err) {
    logger.warn('Failed to delete messages:', err)
  }
}

export async function deleteMessagesByOriginId(
  originIds: string[],
  deletedAt: string = serverNowIso(),
): Promise<void> {
  if (originIds.length === 0) return
  try {
    const db = await getDb()
    const tx = db.transaction(['messages', 'originTombstones'], 'readwrite')
    const originSet = new Set(originIds)

    await Promise.all(
      originIds.map(originId => tx.objectStore('originTombstones').put({ originId, deletedAt })),
    )

    const messagesStore = tx.objectStore('messages')
    let cursor = await messagesStore.openCursor()
    while (cursor) {
      if (cursor.value.originId && originSet.has(cursor.value.originId)) {
        await cursor.delete()
      }
      cursor = await cursor.continue()
    }

    await tx.done
  } catch (err) {
    logger.warn('Failed to delete messages by originId:', err)
  }
}

export async function deleteConversation(
  conversationKey: string,
  deletedAt: string = serverNowIso(),
  bound?: { through: string; origins?: string[] },
): Promise<string[]> {
  try {
    const db = await getDb()
    const tx = db.transaction(['messages', 'originTombstones'], 'readwrite')
    const messagesStore = tx.objectStore('messages')
    const originStore = tx.objectStore('originTombstones')
    const index = messagesStore.index('by-peer')
    const purgedOrigins: string[] = []
    const throughMs = bound ? Date.parse(bound.through) : NaN
    const boundOrigins = new Set(bound?.origins ?? [])
    let cursor = await index.openCursor(conversationKey)
    while (cursor) {
      const row = cursor.value
      const inBound = !bound
        || (row.originId && boundOrigins.has(row.originId))
        || !(Date.parse(row.createdAt) > throughMs)
      if (inBound) {
        if (row.originId) {
          await originStore.put({ originId: row.originId, deletedAt })
          purgedOrigins.push(row.originId)
        }
        await cursor.delete()
      }
      cursor = await cursor.continue()
    }
    await tx.done
    return purgedOrigins
  } catch (err) {
    logger.warn(`Failed to delete conversation ${conversationKey}:`, err)
    return []
  }
}


export async function savePeerProfile(profile: ClinicMedic): Promise<void> {
  try {
    const db = await getDb()
    await db.put('peerProfiles', profile)
  } catch (err) {
    logger.warn('Failed to save peer profile:', err)
  }
}

export async function loadAllPeerProfiles(): Promise<ClinicMedic[]> {
  try {
    const db = await getDb()
    return await db.getAll('peerProfiles')
  } catch (err) {
    logger.warn('Failed to load peer profiles:', err)
    return []
  }
}

export async function clearPeerProfiles(): Promise<void> {
  try {
    const db = await getDb()
    await db.clear('peerProfiles')
  } catch (err) {
    logger.warn('Failed to clear peer profiles:', err)
  }
}

export async function deletePeerProfile(peerId: string): Promise<void> {
  try {
    const db = await getDb()
    await db.delete('peerProfiles', peerId)
  } catch (err) {
    logger.warn('Failed to delete peer profile:', err)
  }
}


export async function clearMessageStore(): Promise<void> {
  try {
    const db = await getDb()
    await Promise.all([
      db.clear('messages'),
      db.clear('peerProfiles'),
      db.clear('conversationTombstones'),
      db.clear('originTombstones'),
    ])
    logger.info('Cleared message store')
  } catch (err) {
    logger.warn('Failed to clear message store:', err)
  }
}

export async function destroyMessageStore(): Promise<void> {
  _onMessageSaved = null
  logger.info('Destroyed message store database')
  await destroyMessageDb()
}
