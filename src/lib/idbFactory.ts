
import { openDB, type DBSchema, type IDBPDatabase, type OpenDBCallbacks } from 'idb'
import { createLogger } from '../Utilities/Logger'
import { dbName } from './idbEnv'

const logger = createLogger('IdbFactory')

export interface IdbSingleton<T extends DBSchema> {
  getDb: () => Promise<IDBPDatabase<T>>
  destroy: () => Promise<void>
  reset: () => void
}

export function createIdbSingleton<T extends DBSchema>(
  name: string,
  version: number,
  callbacks: OpenDBCallbacks<T>,
): IdbSingleton<T> {
  let instance: IDBPDatabase<T> | null = null
  const scopedName = dbName(name)

  async function getDb(): Promise<IDBPDatabase<T>> {
    if (instance) return instance
    const db = await openDB<T>(scopedName, version, {
      ...callbacks,
      terminated() {
        if (instance === db) instance = null
        callbacks.terminated?.()
      },
    })
    instance = db
    return instance
  }

  async function destroy(): Promise<void> {
    try {
      if (instance) {
        instance.close()
        instance = null
      }
      await new Promise<void>((resolve) => {
        const req = indexedDB.deleteDatabase(scopedName)
        req.onsuccess = () => resolve()
        req.onerror = () => resolve()
        req.onblocked = () => resolve()
      })
      logger.info(`Destroyed IDB database: ${scopedName}`)
    } catch (err) {
      logger.warn(`Failed to destroy IDB database ${name}:`, err)
    }
  }

  function reset(): void {
    try { instance?.close() } catch { }
    instance = null
  }

  return { getDb, destroy, reset }
}

export function dropLegacyStore(db: unknown, name: string): void {
  const host = db as { objectStoreNames: DOMStringList; deleteObjectStore(storeName: string): void }
  if (host.objectStoreNames.contains(name)) host.deleteObjectStore(name)
}
