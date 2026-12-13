
import { useEffect } from 'react'
import { initOverlayTombstones } from '../lib/mapOverlayRouting'
import { clearExpiredOverlayTombstones } from '../lib/mapOverlayEventStore'
import { createLogger } from '../Utilities/Logger'

const logger = createLogger('MapOverlaySync')

export function useMapOverlaySync(): void {
  useEffect(() => {
    ;(async () => {
      try {
        await initOverlayTombstones()
        clearExpiredOverlayTombstones().catch(() => {})
      } catch (e) {
        logger.warn('Failed to init overlay tombstones:', e)
      }
    })()
  }, [])
}
