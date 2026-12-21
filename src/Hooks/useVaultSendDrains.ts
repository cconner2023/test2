import { useEffect } from 'react'
import { useAuthStore } from '../stores/useAuthStore'
import { useMessagingStore } from '../stores/useMessagingStore'
import { useCalendarStore } from '../stores/useCalendarStore'
import { purgeExpiredTracking } from '../lib/calendarRouting'
import { drainPendingVaultSends } from './useCalendarVault'
import { drainPendingOverlaySends } from './useMapOverlayVault'
import { drainAuditSends } from '../lib/auditService'
import { clearExpiredAuditTombstones } from '../lib/propertyEventStore'

const TRACKING_PURGE_INTERVAL_MS = 60 * 60 * 1000

export function useVaultSendDrains(): void {
  const userId = useAuthStore(s => s.user?.id ?? null)
  const clinicId = useAuthStore(s => s.clinicId)
  const supervisingClinicId = useAuthStore(s => s.supervisingClinicId)
  const localDeviceId = useMessagingStore(s => s.localDeviceId)
  const clinicDeviceId = useMessagingStore(s => s.clinicDeviceId)
  const calendarHydrated = useCalendarStore(s => s.hydrated)

  useEffect(() => {
    if (!calendarHydrated) return
    const purge = () => { void purgeExpiredTracking().catch(() => {}) }
    purge()
    const timer = window.setInterval(purge, TRACKING_PURGE_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [calendarHydrated])

  useEffect(() => {
    if (!userId || !localDeviceId || !clinicDeviceId) return
    if (!clinicId && !supervisingClinicId) return
    void clearExpiredAuditTombstones()
    const drain = () => {
      void drainPendingVaultSends()
      void drainPendingOverlaySends()
      void drainAuditSends(userId)
    }
    drain()
    window.addEventListener('online', drain)
    return () => window.removeEventListener('online', drain)
  }, [userId, clinicId, supervisingClinicId, localDeviceId, clinicDeviceId])

  useEffect(() => {
    if (!userId || !clinicId || !clinicDeviceId) return
    const host = window as unknown as { __migrateClinicAudit?: (opts?: { dryRun?: boolean }) => Promise<unknown> }
    host.__migrateClinicAudit = async (opts) => {
      const { migrateClinicAuditToVault } = await import('../lib/auditVaultMigration')
      return migrateClinicAuditToVault(clinicId, userId, opts)
    }
    return () => { delete host.__migrateClinicAudit }
  }, [userId, clinicId, clinicDeviceId])
}
