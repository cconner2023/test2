
import { createLogger } from '../../Utilities/Logger'
import { SIGNAL } from '../constants'
import {
  ensureClinicDeviceIdentity,
  generateClinicPreKeys,
  generateClinicSignedPreKey,
  assembleClinicBundle,
  getClinicPreKeyCount,
  makeClinicDeviceId,
} from './clinicKeyManager'
import { loadLatestSignedPreKey } from './clinicKeyStore'
import { uploadKeyBundle, registerDevice } from './signalService'

const logger = createLogger('ClinicDeviceInit')

export interface ClinicDeviceInitResult {
  clinicDeviceId: string
}

export async function initClinicDeviceBundle(
  userId: string,
  clinicId: string,
  personalDeviceId: string,
): Promise<ClinicDeviceInitResult> {
  const clinicDeviceId = makeClinicDeviceId(userId, personalDeviceId)

  logger.info(`Initializing clinic device bundle: ${clinicDeviceId}`)

  await ensureClinicDeviceIdentity(userId, clinicId, personalDeviceId)

  const existingSpk = await loadLatestSignedPreKey()
  if (!existingSpk) {
    await generateClinicSignedPreKey()
  } else {
    const ageMs = Date.now() - new Date(existingSpk.createdAt).getTime()
    const maxAgeMs = SIGNAL.SIGNED_PREKEY_ROTATION_DAYS * 24 * 60 * 60 * 1000
    if (ageMs >= maxAgeMs) {
      await generateClinicSignedPreKey()
    }
  }

  const preKeyCount = await getClinicPreKeyCount()
  if (preKeyCount < Math.floor(SIGNAL.PREKEY_BATCH_SIZE / 2)) {
    const needed = SIGNAL.PREKEY_BATCH_SIZE - preKeyCount
    await generateClinicPreKeys(needed)
  }

  const bundle = await assembleClinicBundle(clinicId, userId, personalDeviceId)
  if (bundle) {
    const uploadResult = await uploadKeyBundle(bundle)
    if (!uploadResult.ok) {
      logger.warn('Failed to upload clinic device bundle:', uploadResult.error)
    }
  }

  const registerResult = await registerDevice(clinicId, clinicDeviceId, 'Clinic Device')
  if (!registerResult.ok) {
    logger.warn('Failed to register clinic device:', registerResult.error)
  }

  logger.info(`Clinic device bundle initialized: ${clinicDeviceId}`)
  return { clinicDeviceId }
}
