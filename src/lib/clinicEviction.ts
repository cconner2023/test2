
import { clearClinicVaultKey } from './signal/clinicVaultDevice'
import { deleteCalendarEventsForClinic } from './calendarEventStore'
import { purgeClinicScopedData } from './offlineDb'
import { clearPendingPropertySendsForClinic, clearPendingAuditSendsForClinic } from './propertyEventStore'
import { destroyOutsideEntityChannels } from './outsideEntityChannelStore'
import { clearHeartbeatClinicDevice } from './activityHeartbeat'
import { clearClinicUsersCache } from './clinicUsersCache'
import { clearSubClusterCache } from './subClusterCache'
import { clearSubClusterSnapshots } from '../Hooks/useSubClusters'
import { useCalendarStore, allCalendarStoreEvents } from '../stores/useCalendarStore'
import { useMapOverlaysStore } from '../stores/useMapOverlaysStore'
import { usePropertyStore } from '../stores/usePropertyStore'
import { invalidate } from '../stores/useInvalidationStore'
import { createLogger } from '../Utilities/Logger'

const logger = createLogger('ClinicEviction')

export async function evictClinicData(clinicId: string): Promise<void> {
  logger.info(`Evicting all local data for removed cluster ${clinicId}`)

  clearClinicVaultKey(clinicId)
  clearHeartbeatClinicDevice(clinicId)

  await Promise.allSettled([
    deleteCalendarEventsForClinic(clinicId),
    purgeClinicScopedData(clinicId),
    clearPendingPropertySendsForClinic(clinicId),
    clearPendingAuditSendsForClinic(clinicId),
    destroyOutsideEntityChannels(),
  ])

  try {
    const cal = useCalendarStore.getState()
    cal.setEvents(allCalendarStoreEvents().filter(e => e.clinic_id !== clinicId))
  } catch (e) {
    logger.warn('Failed to prune in-memory calendar events:', e)
  }

  if (useMapOverlaysStore.getState().clinicId === clinicId) {
    useMapOverlaysStore.getState().clear()
  }

  if (usePropertyStore.getState().clinicId === clinicId) {
    usePropertyStore.setState({
      items: [],
      locations: [],
      holders: new Map(),
      clinicMembers: [],
      clinicId: null,
      rootLocationId: null,
    })
  }

  await clearClinicUsersCache().catch(() => {})
  await clearSubClusterCache().catch(() => {})
  clearSubClusterSnapshots()

  invalidate('calendar', 'mapOverlays', 'properties', 'users', 'clinics', 'subClusters')
}
