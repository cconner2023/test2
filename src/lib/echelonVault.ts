
import { supabase } from './supabase'
import { useMessagingStore } from '../stores/useMessagingStore'
import { createLogger } from '../Utilities/Logger'
import { computeReadinessSummary } from './echelonService'
import { summaryValueKey, type EchelonReadinessSummary } from './echelonSummary'
import { serializeContent } from './signal/messageContent'
import type { ReadinessSummaryContent } from './signal/messageContent'
import { fanOutToClinics } from './clinicFanOut'

const logger = createLogger('echelonVault')

const lastFanKey = (clinicId: string) => `adtmc_echelon_last_fan_${clinicId}`

export async function fanReadinessSummary(
  userId: string,
  parentClinicId: string,
  summary: EchelonReadinessSummary,
): Promise<boolean> {
  const clinicDeviceId = useMessagingStore.getState().clinicDeviceId
  if (!clinicDeviceId) return false

  const content: ReadinessSummaryContent = { type: 'readiness_summary', data: summary }
  const serialized = serializeContent(content)
  const originId = crypto.randomUUID()

  const { landed } = await fanOutToClinics(userId, clinicDeviceId, [parentClinicId], serialized, originId, 'readiness summary')
  return landed.length > 0
}

const PARENT_TTL_MS = 6 * 60 * 60 * 1000
const RECOMPUTE_GATE_MS = 30 * 60 * 1000
const parentKey = (clinicId: string) => `echelon:parent:${clinicId}`
const computedAtKey = (clinicId: string) => `echelon:computedAt:${clinicId}`

async function getParentClinicId(clinicId: string): Promise<string | null> {
  try {
    const cached = JSON.parse(localStorage.getItem(parentKey(clinicId)) ?? 'null') as { id: string; at: number } | null
    if (cached && Date.now() - cached.at < PARENT_TTL_MS) return cached.id
  } catch { }
  const { data, error } = await supabase
    .from('clinics')
    .select('parent_clinic_id')
    .eq('id', clinicId)
    .single()
  if (error) return null
  const id = (data?.parent_clinic_id as string | null) ?? ''
  try { localStorage.setItem(parentKey(clinicId), JSON.stringify({ id, at: Date.now() })) } catch { }
  return id
}

export async function publishReadinessSummary(userId: string, ownClinicId: string): Promise<void> {
  try {
    const parentClinicId = await getParentClinicId(ownClinicId)
    if (!parentClinicId) return

    const lastComputed = Number(localStorage.getItem(computedAtKey(ownClinicId)))
    if (Number.isFinite(lastComputed) && Date.now() - lastComputed < RECOMPUTE_GATE_MS) return

    const summary = await computeReadinessSummary(ownClinicId, parentClinicId)
    if (!summary) {
      localStorage.setItem(computedAtKey(ownClinicId), String(Date.now()))
      return
    }

    const key = summaryValueKey(summary)
    if (localStorage.getItem(lastFanKey(ownClinicId)) === key) {
      localStorage.setItem(computedAtKey(ownClinicId), String(Date.now()))
      return
    }

    const sent = await fanReadinessSummary(userId, parentClinicId, summary)
    if (sent) {
      localStorage.setItem(lastFanKey(ownClinicId), key)
      localStorage.setItem(computedAtKey(ownClinicId), String(Date.now()))
    }
  } catch (e) {
    logger.warn('publishReadinessSummary threw:', e instanceof Error ? e.message : e)
  }
}
