import type { DBSchema } from 'idb'
import { createIdbSingleton } from './idbFactory'
import { encryptString, decryptString } from './secureStorage'
import { getAllTombstones } from './signal/messageStore'
import { createLogger } from '../Utilities/Logger'

const logger = createLogger('OutsideEntityChannelStore')

export interface OutsideEntityChannel {
  entity_id: string
  from_label: string
  recipient_email: string
  medic_pub: string
  medic_priv_jwk: JsonWebKey
  outside_pub: string
  created_at: string
  expires_at: string
}

type StoredChannel = Omit<OutsideEntityChannel, 'medic_priv_jwk'> & { medic_priv_jwk: string }

interface ChannelDB extends DBSchema {
  channels: {
    key: string
    value: StoredChannel
  }
}

const CHANNEL_DB_NAME = 'adtmc-outside-entity-channels'
const CHANNEL_DB_VERSION = 1

const { getDb, destroy: destroyChannelDb } = createIdbSingleton<ChannelDB>(
  CHANNEL_DB_NAME,
  CHANNEL_DB_VERSION,
  {
    upgrade(db) {
      if (!db.objectStoreNames.contains('channels')) {
        db.createObjectStore('channels', { keyPath: 'entity_id' })
      }
    },
  },
)

async function toStored(c: OutsideEntityChannel): Promise<StoredChannel> {
  return { ...c, medic_priv_jwk: await encryptString(JSON.stringify(c.medic_priv_jwk)) }
}

async function fromStored(s: StoredChannel): Promise<OutsideEntityChannel | null> {
  try {
    return { ...s, medic_priv_jwk: JSON.parse(await decryptString(s.medic_priv_jwk)) as JsonWebKey }
  } catch (e) {
    logger.warn('Channel record could not be decrypted:', e instanceof Error ? e.message : e)
    return null
  }
}

export async function putOutsideEntityChannel(channel: OutsideEntityChannel): Promise<void> {
  const db = await getDb()
  await db.put('channels', await toStored(channel))
}

export async function getOutsideEntityChannel(entityId: string): Promise<OutsideEntityChannel | null> {
  const db = await getDb()
  const row = await db.get('channels', entityId)
  if (!row) return null
  if (new Date(row.expires_at).getTime() <= Date.now()) return null
  return fromStored(row)
}

export async function getAllOutsideEntityChannels(): Promise<OutsideEntityChannel[]> {
  const db = await getDb()
  const rows = await db.getAll('channels')
  const tombstones = await getAllTombstones().catch(() => ({} as Record<string, string>))
  const now = Date.now()
  const live: OutsideEntityChannel[] = []
  const dead: string[] = []
  for (const row of rows) {
    if (new Date(row.expires_at).getTime() <= now) { dead.push(row.entity_id); continue }
    if (tombstones[row.entity_id]) { dead.push(row.entity_id); continue }
    const c = await fromStored(row)
    if (c) live.push(c)
  }
  if (dead.length > 0) {
    const tx = db.transaction('channels', 'readwrite')
    await Promise.all([...dead.map(id => tx.store.delete(id)), tx.done])
  }
  return live
}

export async function removeOutsideEntityChannel(entityId: string): Promise<void> {
  const db = await getDb()
  await db.delete('channels', entityId)
}

export async function destroyOutsideEntityChannels(): Promise<void> {
  await destroyChannelDb()
}

interface LegacyKeyBearingCard {
  type: string
  entity_id?: string
  from_label?: string
  recipient_email?: string
  medic_pub?: string
  medic_priv_jwk?: JsonWebKey
  outside_pub?: string
  created_at?: string
  expires_at?: string
}

export async function migrateLegacyChannelKeys(
  conversations: Record<string, { content?: unknown }[]>,
): Promise<number> {
  const now = Date.now()
  let migrated = 0
  for (const msgs of Object.values(conversations)) {
    for (const m of msgs) {
      const c = m.content as LegacyKeyBearingCard | undefined
      if (c?.type !== 'outside_entity' || !c.medic_priv_jwk || !c.entity_id) continue
      if (!c.expires_at || new Date(c.expires_at).getTime() <= now) continue
      const db = await getDb()
      if (await db.get('channels', c.entity_id)) continue
      try {
        await putOutsideEntityChannel({
          entity_id: c.entity_id,
          from_label: c.from_label ?? 'Medical section',
          recipient_email: c.recipient_email ?? '',
          medic_pub: c.medic_pub ?? '',
          medic_priv_jwk: c.medic_priv_jwk,
          outside_pub: c.outside_pub ?? '',
          created_at: c.created_at ?? new Date().toISOString(),
          expires_at: c.expires_at,
        })
        migrated++
      } catch (e) {
        logger.warn(`Could not migrate legacy channel ${c.entity_id}:`, e instanceof Error ? e.message : e)
      }
    }
  }
  if (migrated > 0) logger.info(`Migrated ${migrated} legacy outbound channel key(s) out of message content`)
  return migrated
}
