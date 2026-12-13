
import { createLogger } from '../../Utilities/Logger'
import { isPWA } from '../supabase'
import { SIGNAL } from '../constants'
import {
  ensureLocalIdentity,
  generateSignedPreKey,
  generatePreKeys,
  getPreKeyCount,
  assemblePublicKeyBundle,
} from './keyManager'
import { loadLatestSignedPreKey, pruneOldSignedPreKeys } from './keyStore'
import { uploadKeyBundle, registerDeviceWithRole, getDeviceLabel, cleanupStaleDevices } from './signalService'
import type { DeviceRole } from './transportTypes'

const logger = createLogger('SignalInit')

export interface SignalInitResult {
  deviceId: string
  role: DeviceRole | null
  hasPrimary: boolean
}

const DEVICE_ROLE_KEY = 'adtmc_device_role'

function persistDeviceRole(role: DeviceRole): void {
  try { localStorage.setItem(DEVICE_ROLE_KEY, role) } catch { }
}

function loadPersistedDeviceRole(): DeviceRole | null {
  try {
    const v = localStorage.getItem(DEVICE_ROLE_KEY)
    return v === 'primary' || v === 'linked' || v === 'provisional' ? v : null
  } catch { return null }
}

export function clearPersistedDeviceRole(): void {
  try { localStorage.removeItem(DEVICE_ROLE_KEY) } catch { }
}

function isSignedPreKeyExpired(createdAt: string): boolean {
  const ageMs = Date.now() - new Date(createdAt).getTime()
  const maxAgeMs = SIGNAL.SIGNED_PREKEY_ROTATION_DAYS * 24 * 60 * 60 * 1000
  return ageMs >= maxAgeMs
}

async function retryUpload(bundle: NonNullable<Awaited<ReturnType<typeof assemblePublicKeyBundle>>>): Promise<boolean> {
  const backoffs = [500, 1500, 4500]
  for (let attempt = 0; attempt < backoffs.length; attempt++) {
    const result = await uploadKeyBundle(bundle)
    if (result.ok) return true
    logger.warn(`Bundle upload attempt ${attempt + 1} failed:`, result.error)
    if (attempt < backoffs.length - 1) {
      await new Promise(r => setTimeout(r, backoffs[attempt]))
    }
  }
  return false
}

export async function initSignalBundle(userId: string): Promise<SignalInitResult | null> {
  logger.info('Initializing Signal key bundle')

  const identity = await ensureLocalIdentity()

  const [regOutcome] = await Promise.all([
    (async () => {
      let regResult = await registerDeviceWithRole(identity.deviceId, getDeviceLabel(), isPWA)

      if (regResult.ok && !regResult.data.registered && isPWA) {
        logger.info('Primary registration rejected — retrying as linked device')
        regResult = await registerDeviceWithRole(identity.deviceId, getDeviceLabel(), false)
      }

      if (!regResult.ok || !regResult.data.registered) {
        const reason = regResult.ok ? regResult.data.error : regResult.error
        logger.warn('Device registration failed:', reason)
      }

      return regResult
    })(),

    (async () => {
      const existingSpk = await loadLatestSignedPreKey()
      if (!existingSpk || isSignedPreKeyExpired(existingSpk.createdAt)) {
        logger.info(existingSpk ? 'Signed pre-key expired, rotating' : 'No signed pre-key, generating')
        await generateSignedPreKey()
      }

      pruneOldSignedPreKeys(SIGNAL.SIGNED_PREKEY_MAX_AGE_DAYS).catch(() => {})

      const currentCount = await getPreKeyCount()
      const threshold = Math.floor(SIGNAL.PREKEY_BATCH_SIZE / 2)

      if (currentCount < threshold) {
        const needed = SIGNAL.PREKEY_BATCH_SIZE - currentCount
        logger.info(`Pre-key count ${currentCount} below threshold ${threshold}, generating ${needed}`)
        await generatePreKeys(needed)
      }
    })(),
  ])

  let role: DeviceRole | null
  let hasPrimary: boolean
  if (regOutcome.ok && regOutcome.data.role) {
    role = regOutcome.data.role
    hasPrimary = regOutcome.data.hasPrimary ?? false
    persistDeviceRole(role)
  } else {
    role = loadPersistedDeviceRole()
    hasPrimary = role === 'primary'
    logger.warn(`Device registration unconfirmed — preserving last-known role=${role ?? 'unknown'} (no provisional downgrade)`)
  }

  cleanupStaleDevices(30).catch(() => {})

  const bundle = await assemblePublicKeyBundle(userId, identity.deviceId)
  if (!bundle) {
    logger.warn('Could not assemble bundle — skipping upload')
    return { deviceId: identity.deviceId, role, hasPrimary }
  }

  const uploaded = await retryUpload(bundle)
  if (!uploaded) {
    logger.warn('Bundle upload failed after all retry attempts')
    return { deviceId: identity.deviceId, role, hasPrimary }
  }

  logger.info(`Signal bundle initialized and uploaded (role=${role})`)
  return { deviceId: identity.deviceId, role, hasPrimary }
}
