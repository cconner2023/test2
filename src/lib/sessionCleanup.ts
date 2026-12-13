
import { isPWA, supabase } from './supabase'
import { secureRemove } from './secureStorage'
import { createLogger } from '../Utilities/Logger'

const logger = createLogger('SessionCleanup')

const UNLOAD_MARKER = '_session_unloading'
const CLEANUP_STASH  = '_session_cleanup_data'

let cachedAccessToken: string | null = null
let cachedDeviceId: string | null = null
let isPrimaryDevice = false
let cachedClinicDeviceId: string | null = null
let registered = false

export function updateCleanupToken(accessToken: string | null): void {
  cachedAccessToken = accessToken
}

export function updateCleanupDeviceId(deviceId: string | null): void {
  cachedDeviceId = deviceId
}

export function updateCleanupIsPrimary(primary: boolean): void {
  isPrimaryDevice = primary
}

export function updateCleanupClinicDeviceId(clinicDeviceId: string | null): void {
  cachedClinicDeviceId = clinicDeviceId
}

function performCleanup(token: string, deviceId: string | null, clinicDeviceId?: string | null): void {
  const url = import.meta.env.VITE_SUPABASE_URL as string
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string
  const headers = {
    'Content-Type': 'application/json',
    'apikey': anonKey,
    'Authorization': `Bearer ${token}`,
  }

  if (deviceId) {
    fetch(`${url}/rest/v1/rpc/self_cleanup_device`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ p_device_id: deviceId }),
      keepalive: true,
    }).catch(() => {})
  }

  if (clinicDeviceId) {
    fetch(`${url}/rest/v1/rpc/self_cleanup_clinic_device`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ p_clinic_device_id: clinicDeviceId }),
      keepalive: true,
    }).catch(() => {})
  }

  fetch(`${url}/auth/v1/logout`, {
    method: 'POST',
    headers,
    keepalive: true,
  }).catch(() => {})
}

function handlePageHide(event: PageTransitionEvent): void {
  if (isPrimaryDevice) return
  if (event.persisted) return
  if (!cachedAccessToken) return

  try { sessionStorage.setItem(UNLOAD_MARKER, '1') } catch { }

  try {
    localStorage.setItem(CLEANUP_STASH, JSON.stringify({
      deviceId: cachedDeviceId,
      clinicDeviceId: cachedClinicDeviceId,
      ts: Date.now(),
    }))
  } catch { }
}

function removeSupabaseSessionFromIdb(): void {
  try {
    const url = import.meta.env.VITE_SUPABASE_URL as string
    const hostname = new URL(url).hostname
    const projectRef = hostname.split('.')[0]
    const storageKey = `sb-${projectRef}-auth-token`
    secureRemove(storageKey).catch(() => {})
    secureRemove(`${storageKey}-user`).catch(() => {})
  } catch { }
}

export function registerSessionCleanup(): void {
  if (registered || isPWA) return
  registered = true

  const wasRefresh = sessionStorage.getItem(UNLOAD_MARKER)

  if (wasRefresh) {
    sessionStorage.removeItem(UNLOAD_MARKER)
    localStorage.removeItem(CLEANUP_STASH)
    logger.info('Page refresh detected — session preserved')
  } else {
    const raw = localStorage.getItem(CLEANUP_STASH)
    if (raw) {
      localStorage.removeItem(CLEANUP_STASH)
      try {
        const { deviceId, clinicDeviceId, ts } = JSON.parse(raw) as {
          deviceId: string | null; clinicDeviceId: string | null; ts: number
        }
        const age = Date.now() - ts
        if (age < 5 * 60 * 1000) {
          logger.info(`Executing deferred session cleanup (stale by ${Math.round(age / 1000)}s)`)
          void supabase.auth.getSession().then(({ data }) => {
            const token = data.session?.access_token
            if (token) performCleanup(token, deviceId, clinicDeviceId)
            removeSupabaseSessionFromIdb()
          }).catch(() => removeSupabaseSessionFromIdb())
        } else {
          logger.info('Stale cleanup data discarded (too old)')
        }
      } catch {
      }
    }
  }

  window.addEventListener('pagehide', handlePageHide)
  logger.info('Browser mode: session cleanup registered (deferred on close)')
}
