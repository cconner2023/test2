import { createLogger } from '../Utilities/Logger'
import {
  fetchPeerDevices,
  sendMessageFanOut,
  fetchPeerBundleForDevice,
  fetchPeerBundlePublic,
} from './signal/signalService'
import {
  hasClinicSession,
  createClinicOutboundSession,
  encryptClinicMessage,
  deleteClinicSession,
  pruneClinicSessions,
} from './signal/clinicSession'
import type { PeerDevice, FanOutMessageInput, PeerBundleRpcResult } from './signal/transportTypes'
import type { PublicKeyBundle } from './signal/types'

const logger = createLogger('ClinicFanOut')

export const VAULT_DEVICE_ID = 'vault'

const SEND_LOCK_MAX_WAIT_MS = 30_000
const clinicSendLocks = new Map<string, Promise<void>>()

export async function withClinicSendLock<T>(clinicId: string, fn: () => Promise<T>): Promise<T> {
  const prior = clinicSendLocks.get(clinicId)
  let release!: () => void
  const held = new Promise<void>((resolve) => { release = resolve })
  clinicSendLocks.set(clinicId, held)
  try {
    if (prior) {
      let timer: ReturnType<typeof setTimeout> | undefined
      await Promise.race([
        prior,
        new Promise<void>((resolve) => { timer = setTimeout(resolve, SEND_LOCK_MAX_WAIT_MS) }),
      ])
      clearTimeout(timer)
    }
    return await fn()
  } finally {
    if (clinicSendLocks.get(clinicId) === held) clinicSendLocks.delete(clinicId)
    release()
  }
}

export interface ClinicEncryptResult {
  inputs: FanOutMessageInput[]
  missingDeviceIds: string[]
}

export function rpcResultToBundle(rpc: PeerBundleRpcResult): PublicKeyBundle {
  return {
    userId: rpc.userId,
    deviceId: rpc.deviceId,
    identitySigningKey: rpc.identitySigningKey,
    identityDhKey: rpc.identityDhKey,
    signedPreKey: {
      keyId: rpc.signedPreKeyId,
      publicKey: rpc.signedPreKey,
      signature: rpc.signedPreKeySig,
    },
    oneTimePreKeys: rpc.oneTimePreKey ? [rpc.oneTimePreKey] : [],
  }
}

export async function encryptForAllClinicDevices(
  clinicId: string,
  peerDevices: PeerDevice[],
  serialized: string,
  senderUuid: string,
): Promise<ClinicEncryptResult> {
  const results: FanOutMessageInput[] = []
  const missingDeviceIds: string[] = []
  for (const device of peerDevices) {
    const isVault = device.deviceId === VAULT_DEVICE_ID
    try {
      if (isVault) {
        await deleteClinicSession(clinicId, VAULT_DEVICE_ID)
      }
      const sessionExists = await hasClinicSession(clinicId, device.deviceId)
      if (!sessionExists) {
        const bundleResult = isVault
          ? await fetchPeerBundlePublic(clinicId, device.deviceId)
          : await fetchPeerBundleForDevice(clinicId, device.deviceId)
        if (!bundleResult.ok) {
          logger.warn(`No bundle for clinic device ${clinicId}:${device.deviceId}, skipping`)
          missingDeviceIds.push(device.deviceId)
          continue
        }
        const bundle = rpcResultToBundle(bundleResult.data)
        const sealedEnvelope = await createClinicOutboundSession(clinicId, device.deviceId, bundle, serialized, senderUuid)
        results.push({
          recipientDeviceId: device.deviceId,
          payload: sealedEnvelope as unknown as Record<string, unknown>,
          messageType: 'initial',
        })
      } else {
        const sealedEnvelope = await encryptClinicMessage(clinicId, device.deviceId, serialized, senderUuid)
        results.push({
          recipientDeviceId: device.deviceId,
          payload: sealedEnvelope as unknown as Record<string, unknown>,
          messageType: 'message',
        })
      }
    } catch (e) {
      logger.warn(`Failed to encrypt for clinic device ${clinicId}:${device.deviceId}:`, e instanceof Error ? e.message : e)
      missingDeviceIds.push(device.deviceId)
    }
  }
  return { inputs: results, missingDeviceIds }
}

export interface FanOutOutcome {
  landed: string[]
  failed: string[]
}

export async function fanOutToClinics(
  userId: string,
  clinicDeviceId: string,
  targetClinics: string[],
  serialized: string,
  originId: string,
  what: string,
): Promise<FanOutOutcome> {
  const landed: string[] = []
  const failed: string[] = []
  for (const targetClinicId of targetClinics) {
    await withClinicSendLock(targetClinicId, async () => {
      try {
        const devicesResult = await fetchPeerDevices(targetClinicId)
        if (!devicesResult.ok || devicesResult.data.length === 0) {
          logger.warn(`No clinic devices found for ${what} fan-out to ${targetClinicId}`)
          failed.push(targetClinicId)
          return
        }
        await pruneClinicSessions(targetClinicId, new Set(devicesResult.data.map(d => d.deviceId)))
        const targetDevices = devicesResult.data.filter(d => d.deviceId !== clinicDeviceId)
        if (targetDevices.length === 0) {
          logger.warn(`No peer devices for ${what} fan-out to ${targetClinicId}`)
          failed.push(targetClinicId)
          return
        }
        const { inputs, missingDeviceIds } = await encryptForAllClinicDevices(targetClinicId, targetDevices, serialized, userId)
        if (inputs.length === 0) {
          failed.push(targetClinicId)
          return
        }
        const vaultMissing =
          targetDevices.some(d => d.deviceId === VAULT_DEVICE_ID) && missingDeviceIds.includes(VAULT_DEVICE_ID)
        const res = await sendMessageFanOut(userId, clinicDeviceId, targetClinicId, inputs, targetClinicId, originId, true)
        if (res.ok && vaultMissing) {
          logger.warn(`Fan-out of ${what} to ${targetClinicId} reached members but not the clinic vault`)
          failed.push(targetClinicId)
        } else if (res.ok) {
          landed.push(targetClinicId)
        } else {
          logger.warn(`Fan-out of ${what} to ${targetClinicId} failed:`, res.error)
          failed.push(targetClinicId)
        }
      } catch (e) {
        logger.warn(`Failed to send ${what} to ${targetClinicId}:`, e instanceof Error ? e.message : e)
        failed.push(targetClinicId)
      }
    })
  }
  return { landed, failed }
}
