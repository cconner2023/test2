
import { createLogger } from '../../Utilities/Logger'
import type { MeshAdapter, MeshAdapterEvents } from './types'

const logger = createLogger('AdapterFactory')

export type Platform = 'pwa' | 'tauri' | 'capacitor'

export function detectPlatform(): Platform {
  if (
    typeof window !== 'undefined' &&
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__
  ) {
    return 'tauri'
  }
  if (
    typeof window !== 'undefined' &&
    (window as unknown as Record<string, unknown>).Capacitor
  ) {
    return 'capacitor'
  }
  return 'pwa'
}

export async function createMeshAdapter(
  events: MeshAdapterEvents,
): Promise<MeshAdapter> {
  const platform = detectPlatform()

  if (platform === 'tauri') {
    logger.warn('Tauri native adapter not yet implemented — falling back to Web Bluetooth')
  } else if (platform === 'capacitor') {
    logger.warn('Capacitor native adapter not yet implemented — falling back to Web Bluetooth')
  }

  const { BleAdapter } = await import('./bleAdapter')
  return new BleAdapter(events)
}
