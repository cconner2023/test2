
import { supabase } from './supabase'
import { createLogger } from '../Utilities/Logger'

const logger = createLogger('ActivityHeartbeat')

const HEARTBEAT_INTERVAL_MS = 5 * 60 * 1000
const MIN_ELAPSED_MS = 10 * 60 * 1000
const REAP_INTERVAL_MS = 30 * 60 * 1000

const ACTIVITY_TRACKING_KEY = 'adtmc_activity_tracking_enabled'

let intervalId: ReturnType<typeof setInterval> | null = null
let lastSentAt = 0

const lastSentKey = (userId: string) => `adtmc_heartbeat_at:${userId}`

function readLastSent(userId: string): number {
  const v = Number(localStorage.getItem(lastSentKey(userId)))
  return Number.isFinite(v) ? v : 0
}
let lastReapAt = 0
let currentUserId: string | null = null
let currentDeviceId: string | null = null
const currentClinicDevices = new Map<string, string>()

export function isActivityTrackingEnabled(): boolean {
  const stored = localStorage.getItem(ACTIVITY_TRACKING_KEY)
  return stored !== 'false'
}

export function setActivityTrackingEnabled(enabled: boolean) {
  localStorage.setItem(ACTIVITY_TRACKING_KEY, String(enabled))
  if (!enabled) stopHeartbeat()
}

export function updateHeartbeatClinicDevice(clinicId: string, clinicDeviceId: string): void {
  currentClinicDevices.set(clinicId, clinicDeviceId)
}

export function clearHeartbeatClinicDevice(clinicId: string): void {
  currentClinicDevices.delete(clinicId)
}

async function sendHeartbeat() {
  if (!currentUserId) return
  if (!isActivityTrackingEnabled()) return
  const now = Date.now()
  if (now - lastSentAt < MIN_ELAPSED_MS) return

  try {
    const ts = new Date().toISOString()

    const { error } = await supabase
      .from('profiles')
      .update({ last_active_at: ts })
      .eq('id', currentUserId)

    if (!error) {
      lastSentAt = now
      try { localStorage.setItem(lastSentKey(currentUserId), String(now)) } catch { }
    }
    else logger.warn('Heartbeat update failed:', error.message)

    if (currentDeviceId) {
      supabase
        .from('user_devices')
        .update({ last_active_at: ts })
        .eq('user_id', currentUserId)
        .eq('device_id', currentDeviceId)
        .then(({ error: devErr }) => {
          if (devErr) logger.warn('Device heartbeat update failed:', devErr.message)
        })
    }

    for (const [clinicId, clinicDeviceId] of currentClinicDevices) {
      supabase
        .from('user_devices')
        .update({ last_active_at: ts })
        .eq('user_id', clinicId)
        .eq('device_id', clinicDeviceId)
        .then(({ error: clinicErr }) => {
          if (clinicErr) logger.warn(`Clinic device heartbeat update failed (${clinicId}):`, clinicErr.message)
        })
    }

    if (currentClinicDevices.size > 0 && now - lastReapAt >= REAP_INTERVAL_MS) {
      lastReapAt = now
      const clinicIds = Array.from(currentClinicDevices.keys())
      import('./signal/signalService')
        .then(({ cleanupStaleClinicDevices }) => {
          for (const cId of clinicIds) cleanupStaleClinicDevices(cId).catch(() => {})
        })
        .catch(() => {})
    }

    if (currentUserId && currentClinicDevices.size > 0) {
      const uid = currentUserId
      const clinicIds = Array.from(currentClinicDevices.keys())
      import('./echelonVault')
        .then(({ publishReadinessSummary }) => {
          for (const cId of clinicIds) publishReadinessSummary(uid, cId).catch(() => {})
        })
        .catch(() => {})
    }
  } catch {
  }
}

let lastSentAtResume = 0

export function heartbeatGapAtResumeMs(): number {
  return lastSentAtResume ? Date.now() - lastSentAtResume : Infinity
}

function handleVisibilityChange() {
  if (document.visibilityState === 'visible') {
    lastSentAtResume = lastSentAt
    sendHeartbeat()
  }
}

export function startHeartbeat(userId: string, deviceId?: string) {
  if (intervalId && currentUserId === userId) {
    if (deviceId) currentDeviceId = deviceId
    return
  }
  stopHeartbeat()
  if (!isActivityTrackingEnabled()) return
  currentUserId = userId
  currentDeviceId = deviceId ?? null
  lastSentAt = readLastSent(userId)
  lastSentAtResume = Date.now()
  lastReapAt = Date.now()

  sendHeartbeat()

  intervalId = setInterval(sendHeartbeat, HEARTBEAT_INTERVAL_MS)

  document.addEventListener('visibilitychange', handleVisibilityChange)
}

export function stopHeartbeat() {
  if (intervalId) {
    clearInterval(intervalId)
    intervalId = null
  }
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  currentUserId = null
  currentDeviceId = null
  lastSentAtResume = 0
  currentClinicDevices.clear()
  lastReapAt = 0
}
