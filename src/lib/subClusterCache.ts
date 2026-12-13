
import { type DBSchema } from 'idb'
import { createLogger } from '../Utilities/Logger'
import { createIdbSingleton } from './idbFactory'
import type { SubCluster } from './subClusterService'

const logger = createLogger('SubClusterCache')

interface SubClustersDB extends DBSchema {
  subClusters: {
    key: string
    value: SubCluster
  }
}

const DB_NAME = 'adtmc-sub-clusters'
const DB_VERSION = 1

const { getDb } = createIdbSingleton<SubClustersDB>(DB_NAME, DB_VERSION, {
  upgrade(db) {
    db.createObjectStore('subClusters', { keyPath: 'id' })
  },
})

export async function loadCachedSubClusters(): Promise<SubCluster[]> {
  try {
    const db = await getDb()
    const rows = await db.getAll('subClusters')
    return rows.sort((a, b) => a.name.localeCompare(b.name))
  } catch (err) {
    logger.warn('Failed to load cached sub-clusters:', err)
    return []
  }
}

export async function saveCachedSubClusters(subClusters: SubCluster[]): Promise<void> {
  try {
    const db = await getDb()
    const tx = db.transaction('subClusters', 'readwrite')
    await tx.store.clear()
    await Promise.all(subClusters.map(s => tx.store.put(s)))
    await tx.done
  } catch (err) {
    logger.warn('Failed to save cached sub-clusters:', err)
  }
}

export async function clearSubClusterCache(): Promise<void> {
  try {
    const db = await getDb()
    await db.clear('subClusters')
    logger.info('Cleared sub-cluster cache')
  } catch (err) {
    logger.warn('Failed to clear sub-cluster cache:', err)
  }
}
