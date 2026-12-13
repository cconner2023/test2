
import { type DBSchema } from 'idb'
import { createLogger } from '../Utilities/Logger'
import { createIdbSingleton } from './idbFactory'
import type { ClinicMedic } from '../Types/SupervisorTestTypes'

const logger = createLogger('ClinicUsersCache')


interface ClinicUsersDB extends DBSchema {
  users: {
    key: string
    value: ClinicMedic
  }
}

const DB_NAME = 'adtmc-clinic-users'
const DB_VERSION = 1

const { getDb } = createIdbSingleton<ClinicUsersDB>(DB_NAME, DB_VERSION, {
  upgrade(db) {
    db.createObjectStore('users', { keyPath: 'id' })
  },
})


export async function loadCachedClinicUsers(): Promise<ClinicMedic[]> {
  try {
    const db = await getDb()
    return await db.getAll('users')
  } catch (err) {
    logger.warn('Failed to load cached clinic users:', err)
    return []
  }
}


export async function upsertCachedClinicUser(medic: ClinicMedic): Promise<void> {
  try {
    const db = await getDb()
    await db.put('users', medic)
  } catch (err) {
    logger.warn('Failed to upsert cached clinic user:', err)
  }
}

export async function saveCachedClinicUsers(medics: ClinicMedic[]): Promise<void> {
  try {
    const db = await getDb()
    const tx = db.transaction('users', 'readwrite')
    await tx.store.clear()
    await Promise.all(medics.map(m => tx.store.put(m)))
    await tx.done
  } catch (err) {
    logger.warn('Failed to save cached clinic users:', err)
  }
}


export async function clearClinicUsersCache(): Promise<void> {
  try {
    const db = await getDb()
    await db.clear('users')
    logger.info('Cleared clinic users cache')
  } catch (err) {
    logger.warn('Failed to clear clinic users cache:', err)
  }
}
