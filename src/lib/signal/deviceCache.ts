
import { createLogger } from '../../Utilities/Logger'
import type { DeviceWithRole } from './deviceService'

const logger = createLogger('DeviceCache')

const LS_PREFIX = 'adtmc_device_cache_v1'
const lsKey = (userId: string) => `${LS_PREFIX}:${userId}`

export function loadCachedDevices(userId: string): DeviceWithRole[] {
  try {
    const raw = localStorage.getItem(lsKey(userId))
    if (!raw) return []
    const rows = JSON.parse(raw) as unknown
    return Array.isArray(rows) ? (rows as DeviceWithRole[]) : []
  } catch (err) {
    logger.warn('Failed to load cached devices:', err)
    return []
  }
}

export function saveCachedDevices(userId: string, devices: DeviceWithRole[]): void {
  try {
    localStorage.setItem(lsKey(userId), JSON.stringify(devices))
  } catch (err) {
    logger.warn('Failed to save cached devices:', err)
  }
}

export function clearDeviceCache(): void {
  try {
    const p = `${LS_PREFIX}:`
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i)
      if (k && k.startsWith(p)) localStorage.removeItem(k)
    }
  } catch (err) {
    logger.warn('Failed to clear device cache:', err)
  }
}
