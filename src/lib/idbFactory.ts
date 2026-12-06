/**
 * IDB Singleton Factory
 *
 * Eliminates the boilerplate singleton getter + destroy pattern that was
 * duplicated across 6+ IndexedDB modules (keyStore.ts, messageStore.ts,
 * outboundQueue.ts, loraDb.ts, clinicUsersCache.ts, offlineDb.ts).
 *
 * Each module defines its schema and upgrade function once, then delegates
 * open/close/delete lifecycle to these helpers.
 */

import { openDB, type DBSchema, type IDBPDatabase, type OpenDBCallbacks } from 'idb'
import { createLogger } from '../Utilities/Logger'
import { dbName } from './idbEnv'

const logger = createLogger('IdbFactory')

export interface IdbSingleton<T extends DBSchema> {
  /** Open and return the database (cached after first open). */
  getDb: () => Promise<IDBPDatabase<T>>
  /**
   * Destroy the database: close the connection, delete the database file,
   * and reset internal state. Safe to call even if never opened.
   */
  destroy: () => Promise<void>
  /**
   * Close and forget the cached connection without deleting data. For callers
   * whose request hung (WebKit can wedge a handle with no `terminated` event) —
   * the next getDb() opens a fresh connection.
   */
  reset: () => void
}

/**
 * Create a self-contained IDB singleton for a given schema.
 *
 * Returns `{ getDb, destroy }` where:
 * - `getDb()` opens the database on first call and returns the cached instance.
 * - `destroy()` closes the connection, deletes the database, and resets state.
 *
 * Usage:
 * ```ts
 * const { getDb, destroy } = createIdbSingleton<MySchema>('my-db', 1, {
 *   upgrade(db) { ... }
 * })
 *
 * // In cleanup / logout:
 * await destroy()
 * ```
 */
export function createIdbSingleton<T extends DBSchema>(
  name: string,
  version: number,
  callbacks: OpenDBCallbacks<T>,
): IdbSingleton<T> {
  let instance: IDBPDatabase<T> | null = null
  // Environment-scoped actual database name — see idbEnv.dbName. Callers pass a
  // bare base name; open AND delete both go through the scoped name so a dev
  // session can never share a database with prod (or another dev backend).
  const scopedName = dbName(name)

  async function getDb(): Promise<IDBPDatabase<T>> {
    if (instance) return instance
    const db = await openDB<T>(scopedName, version, {
      ...callbacks,
      // Browser closed the connection abnormally (iOS does this on background).
      // Drop the cached handle so the next call reopens instead of throwing
      // InvalidStateError on every transaction until reload.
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
        req.onerror = () => resolve()   // best effort
        req.onblocked = () => resolve()
      })
      logger.info(`Destroyed IDB database: ${scopedName}`)
    } catch (err) {
      logger.warn(`Failed to destroy IDB database ${name}:`, err)
    }
  }

  function reset(): void {
    try { instance?.close() } catch { /* already closed */ }
    instance = null
  }

  return { getDb, destroy, reset }
}

export function dropLegacyStore(db: unknown, name: string): void {
  const host = db as { objectStoreNames: DOMStringList; deleteObjectStore(storeName: string): void }
  if (host.objectStoreNames.contains(name)) host.deleteObjectStore(name)
}
