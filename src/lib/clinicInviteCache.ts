
import { type DBSchema } from 'idb'
import { createLogger } from '../Utilities/Logger'
import { createIdbSingleton } from './idbFactory'
import type { ClinicInvite } from './clinicAssociationService'

const logger = createLogger('ClinicInviteCache')


interface ClinicInviteDB extends DBSchema {
  invites: {
    key: string
    value: ClinicInvite
  }
}

const DB_NAME = 'adtmc-clinic-invites'
const DB_VERSION = 1

const { getDb } = createIdbSingleton<ClinicInviteDB>(DB_NAME, DB_VERSION, {
  upgrade(db) {
    db.createObjectStore('invites', { keyPath: 'id' })
  },
})


export async function loadCachedInvites(): Promise<ClinicInvite[]> {
  try {
    const db = await getDb()
    return await db.getAll('invites')
  } catch (err) {
    logger.warn('Failed to load cached invites:', err)
    return []
  }
}


export async function saveCachedInvites(invites: ClinicInvite[]): Promise<void> {
  try {
    const db = await getDb()
    const tx = db.transaction('invites', 'readwrite')
    await tx.store.clear()
    await Promise.all(invites.map(i => tx.store.put(i)))
    await tx.done
  } catch (err) {
    logger.warn('Failed to save cached invites:', err)
  }
}


export async function clearInviteCache(): Promise<void> {
  try {
    const db = await getDb()
    await db.clear('invites')
  } catch (err) {
    logger.warn('Failed to clear invite cache:', err)
  }
}
