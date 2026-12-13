
import { secureSet, secureGet, secureRemove } from './secureStorage'

export const encryptedStorageAdapter = {
  async getItem(key: string): Promise<string | null> {
    return secureGet(key)
  },
  async setItem(key: string, value: string): Promise<void> {
    await secureSet(key, value)
  },
  async removeItem(key: string): Promise<void> {
    await secureRemove(key)
  },
}
