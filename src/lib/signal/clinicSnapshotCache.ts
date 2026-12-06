import { type DBSchema } from 'idb'
import { createLogger } from '../../Utilities/Logger'
import { createIdbSingleton } from '../idbFactory'

const logger = createLogger('ClinicSnapshotCache')

export interface CachedClinicSnapshot {
  clinicId: string
  snapshotId: string
  version: number
  ciphertext: string
}

interface ClinicSnapshotCacheDB extends DBSchema {
  snapshots: {
    key: string
    value: CachedClinicSnapshot
  }
}

const { getDb } = createIdbSingleton<ClinicSnapshotCacheDB>(
  'adtmc-clinic-snapshot-cache',
  1,
  {
    upgrade(db) {
      db.createObjectStore('snapshots', { keyPath: 'clinicId' })
    },
  },
)

export async function getCachedClinicSnapshot(clinicId: string): Promise<CachedClinicSnapshot | null> {
  try {
    const db = await getDb()
    return (await db.get('snapshots', clinicId)) ?? null
  } catch (e) {
    logger.warn('Clinic snapshot cache read failed:', e)
    return null
  }
}

export async function putCachedClinicSnapshot(entry: CachedClinicSnapshot): Promise<void> {
  try {
    const db = await getDb()
    await db.put('snapshots', entry)
  } catch (e) {
    logger.warn('Clinic snapshot cache write failed:', e)
  }
}

export async function clearCachedClinicSnapshot(clinicId?: string): Promise<void> {
  try {
    const db = await getDb()
    if (clinicId) await db.delete('snapshots', clinicId)
    else await db.clear('snapshots')
  } catch (e) {
    logger.warn('Clinic snapshot cache clear failed:', e)
  }
}
