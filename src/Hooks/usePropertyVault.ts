import { useEffect } from 'react'
import { useAuth } from './useAuth'
import { createLogger } from '../Utilities/Logger'
import { resolvePropertyTargetClinics, fanPropertyEvent } from '../lib/propertyVault'
import { stampPropertyOriginId } from '../lib/propertyService'
import {
  loadPendingPropertySends, clearPendingPropertySend, patchPendingPropertySend,
  clearExpiredItemTombstones, clearExpiredZoneTombstones, clearExpiredCustodyTombstones,
} from '../lib/propertyEventStore'

const logger = createLogger('usePropertyVault')

export function usePropertyVault(): void {
  const { clinicId, user } = useAuth()
  const userId = user?.id ?? null

  useEffect(() => {
    if (!clinicId || !userId) return
    clearExpiredItemTombstones().catch(() => {})
    clearExpiredZoneTombstones().catch(() => {})
    clearExpiredCustodyTombstones().catch(() => {})
    const drain = async () => {
      const pending = await loadPendingPropertySends()
      for (const item of pending) {
        try {
          const remaining = item.remainingTargets?.length ? item.remainingTargets : undefined
          const targets = remaining
            ? (item.payload.target_clinic_ids ?? remaining)
            : item.action === 'd'
              ? (item.payload.target_clinic_ids ?? (item.authoringClinicId ? [item.authoringClinicId] : []))
              : await resolvePropertyTargetClinics(item.authoringClinicId, item.holderIds)
          const payload = { ...item.payload, target_clinic_ids: targets }
          const r = await fanPropertyEvent(userId, item.action, item.entity, payload, remaining)
          if (!r || r.outcome.landed.length === 0) continue
          if (item.action !== 'd') await stampPropertyOriginId(item.entity, item.payload.id, r.originId)
          if (r.outcome.failed.length === 0) await clearPendingPropertySend(item.key, item.queuedAt)
          else await patchPendingPropertySend(item, { remainingTargets: r.outcome.failed, payload: { ...payload, originId: r.originId } })
        } catch (e) {
          logger.warn('property drain item failed:', e instanceof Error ? e.message : e)
        }
      }
    }
    drain()
    window.addEventListener('online', drain)
    return () => window.removeEventListener('online', drain)
  }, [clinicId, userId])
}
