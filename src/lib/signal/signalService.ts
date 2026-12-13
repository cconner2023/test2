
import { supabase } from '../supabase'
import { ok, err, callRpc, type Result } from '../result'
import { createLogger } from '../../Utilities/Logger'
import { TransportManager } from './transport'
import { SupabaseTransport } from './supabaseTransport'
import {
  enqueue,
  enqueueBatch,
  dequeueAll,
  markSent,
  markFailed,
} from './outboundQueue'
import { LORA_MESH_ENABLED } from '../featureFlags'
import type { PublicKeyBundle, EncryptedMessage, InitialMessage } from './types'
import type {
  PeerBundleRpcResult,
  SignalMessageRow,
  PeerDevice,
  FanOutMessageInput,
  DeviceRegistrationResult,
} from './transportTypes'

const logger = createLogger('SignalService')


export const transportManager = new TransportManager()

const supabaseTransport = new SupabaseTransport()
transportManager.setPrimary(supabaseTransport)
transportManager.setQueue({
  enqueue,
  enqueueBatch,
  dequeueAll,
  markSent,
  markFailed,
})


export function getDeviceLabel(): string {
  const ua = navigator.userAgent
  if (/iPhone|iPad|iPod/.test(ua)) return 'iOS'
  if (/Android/.test(ua)) return 'Android'
  if (/Mac/.test(ua)) return 'Mac'
  if (/Windows/.test(ua)) return 'Windows'
  if (/Linux/.test(ua)) return 'Linux'
  return 'Unknown'
}

export async function registerDevice(
  userId: string,
  deviceId: string,
  deviceLabel?: string
): Promise<Result<void>> {
  const result = await callRpc(
    () => supabase
      .from('user_devices')
      .upsert({
        user_id: userId,
        device_id: deviceId,
        device_label: deviceLabel ?? getDeviceLabel(),
        last_active_at: new Date().toISOString(),
      }, { onConflict: 'user_id,device_id' }),
    'registerDevice', logger,
  )
  if (result.ok) logger.info(`Device ${deviceId} registered`)
  return result
}

export async function unregisterDevice(
  userId: string,
  deviceId: string
): Promise<Result<void>> {
  const result = await callRpc(
    () => supabase.from('user_devices').delete().eq('user_id', userId).eq('device_id', deviceId),
    'unregisterDevice', logger,
  )
  if (result.ok) logger.info(`Device ${deviceId} unregistered`)
  return result
}

export async function registerDeviceWithRole(
  deviceId: string,
  deviceLabel: string,
  isPrimary: boolean
): Promise<Result<DeviceRegistrationResult>> {
  return callRpc<DeviceRegistrationResult>(
    () => supabase.rpc('register_device_with_role', {
      p_device_id: deviceId,
      p_device_label: deviceLabel,
      p_is_primary: isPrimary,
    }),
    'registerDeviceWithRole', logger,
  )
}

export async function fetchOwnDevices(
  userId: string
): Promise<Result<PeerDevice[]>> {
  return fetchPeerDevices(userId)
}

export async function primaryLogoutAll(): Promise<Result<{ devicesDeleted: number; bundlesDeleted: number; sessionsDeleted: number }>> {
  return callRpc<{ devicesDeleted: number; bundlesDeleted: number; sessionsDeleted: number }>(
    () => supabase.rpc('primary_logout_all'),
    'primaryLogoutAll', logger,
  )
}

const REAP_GATE_MS = 30 * 60 * 1000

function reapDue(key: string): boolean {
  const now = Date.now()
  try {
    const last = Number(localStorage.getItem(key))
    if (Number.isFinite(last) && now - last < REAP_GATE_MS) return false
    localStorage.setItem(key, String(now))
  } catch { }
  return true
}

const REAP_SKIPPED = { devicesDeleted: 0, bundlesDeleted: 0 }

export async function cleanupStaleDevices(
  staleMinutes: number = 30
): Promise<Result<{ devicesDeleted: number; bundlesDeleted: number }>> {
  if (!reapDue('adtmc_reap_linked')) return ok(REAP_SKIPPED)
  return callRpc<{ devicesDeleted: number; bundlesDeleted: number }>(
    () => supabase.rpc('cleanup_stale_linked_devices', { p_stale_minutes: staleMinutes }),
    'cleanupStaleDevices', logger,
  )
}

export async function cleanupStaleClinicDevices(
  clinicId: string,
  staleMinutes: number = 30
): Promise<Result<{ devicesDeleted: number; bundlesDeleted: number }>> {
  if (!reapDue(`adtmc_reap_clinic:${clinicId}`)) return ok(REAP_SKIPPED)
  return callRpc<{ devicesDeleted: number; bundlesDeleted: number }>(
    () => supabase.rpc('cleanup_stale_clinic_devices', {
      p_clinic_id: clinicId,
      p_stale_minutes: staleMinutes,
    }),
    'cleanupStaleClinicDevices', logger,
  )
}

export async function fetchPeerDevices(
  peerId: string
): Promise<Result<PeerDevice[]>> {
  return callRpc<PeerDevice[]>(
    () => supabase.rpc('fetch_peer_devices', { p_peer_id: peerId }),
    'fetchPeerDevices', logger, [],
  )
}


export async function uploadKeyBundle(
  bundle: PublicKeyBundle
): Promise<Result<void>> {
  const result = await callRpc(
    () => supabase
      .from('signal_key_bundles')
      .upsert({
        user_id: bundle.userId,
        device_id: bundle.deviceId,
        identity_signing_key: bundle.identitySigningKey,
        identity_dh_key: bundle.identityDhKey,
        signed_pre_key_id: bundle.signedPreKey.keyId,
        signed_pre_key: bundle.signedPreKey.publicKey,
        signed_pre_key_sig: bundle.signedPreKey.signature,
        one_time_pre_keys: bundle.oneTimePreKeys,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id,device_id' }),
    'uploadKeyBundle', logger,
  )
  if (result.ok) logger.info('Key bundle uploaded')
  return result
}

export async function fetchPeerBundleForDevice(
  peerId: string,
  deviceId: string
): Promise<Result<PeerBundleRpcResult>> {
  const result = await callRpc<PeerBundleRpcResult | null>(
    () => supabase.rpc('consume_peer_bundle_for_device', {
      p_peer_id: peerId,
      p_device_id: deviceId,
    }),
    'fetchPeerBundleForDevice', logger,
  )
  if (!result.ok) return result
  if (!result.data) return err(`No key bundle found for peer ${peerId} device ${deviceId}`)
  return ok(result.data)
}

export async function fetchPeerBundlePublic(
  peerId: string,
  deviceId: string
): Promise<Result<PeerBundleRpcResult>> {
  const result = await callRpc<{
    identity_signing_key: string
    identity_dh_key: string
    signed_pre_key_id: number
    signed_pre_key: string
    signed_pre_key_sig: string
  } | null>(
    () => supabase
      .from('signal_key_bundles')
      .select('identity_signing_key, identity_dh_key, signed_pre_key_id, signed_pre_key, signed_pre_key_sig')
      .eq('user_id', peerId)
      .eq('device_id', deviceId)
      .maybeSingle(),
    'fetchPeerBundlePublic', logger,
  )
  if (!result.ok) return result
  if (!result.data) return err(`No key bundle found for peer ${peerId} device ${deviceId}`)
  return ok({
    userId: peerId,
    deviceId,
    identitySigningKey: result.data.identity_signing_key,
    identityDhKey: result.data.identity_dh_key,
    signedPreKeyId: result.data.signed_pre_key_id,
    signedPreKey: result.data.signed_pre_key,
    signedPreKeySig: result.data.signed_pre_key_sig,
    oneTimePreKey: null,
  })
}

export async function fetchPublishedIdentities(
  userId: string
): Promise<Result<Array<{ signing: string; dh: string }>>> {
  const result = await callRpc<Array<{ identity_signing_key: string; identity_dh_key: string }>>(
    () => supabase
      .from('signal_identity_log')
      .select('identity_signing_key, identity_dh_key')
      .eq('user_id', userId),
    'fetchPublishedIdentities', logger, [],
  )
  if (!result.ok) return result
  return ok(result.data.map(r => ({ signing: r.identity_signing_key, dh: r.identity_dh_key })))
}

export async function deleteKeyBundle(
  userId: string,
  deviceId: string
): Promise<Result<void>> {
  const result = await callRpc(
    () => supabase.from('signal_key_bundles').delete().eq('user_id', userId).eq('device_id', deviceId),
    'deleteKeyBundle', logger,
  )
  if (result.ok) logger.info(`Key bundle deleted for device ${deviceId}`)
  return result
}


export async function sendMessage(
  senderId: string,
  recipientId: string,
  payload: InitialMessage | EncryptedMessage | { text: string } | Record<string, never>,
  messageType: 'initial' | 'message' | 'request' | 'request-accepted' | 'receipt' | 'system',
  senderDeviceId?: string,
  recipientDeviceId?: string,
  groupId?: string,
  originId?: string
): Promise<Result<string>> {
  return transportManager.send({
    id: crypto.randomUUID(),
    senderId,
    recipientId,
    senderDeviceId,
    recipientDeviceId,
    messageType,
    payload: payload as unknown as Record<string, unknown>,
    groupId,
    originId,
  })
}

export async function sendRawGroupMessage(
  senderId: string,
  recipientId: string,
  payload: Record<string, unknown>,
  messageType: 'sender-key-message' | 'sender-key-distribution',
  senderDeviceId: string,
  groupId: string,
  originId?: string,
  silent?: boolean,
): Promise<Result<string>> {
  return transportManager.send({
    id: crypto.randomUUID(),
    senderId,
    recipientId,
    senderDeviceId,
    messageType,
    payload,
    groupId,
    originId,
    silent,
  })
}

export async function sendMessageFanOut(
  senderId: string,
  senderDeviceId: string,
  recipientId: string,
  messages: FanOutMessageInput[],
  groupId?: string,
  originId?: string,
  silent?: boolean,
): Promise<Result<string[]>> {
  if (messages.length === 0) return ok([])

  return transportManager.sendBatch({
    senderId,
    senderDeviceId,
    recipientId,
    messages: messages.map(m => ({
      id: crypto.randomUUID(),
      ...m,
    })),
    groupId,
    originId,
    silent,
  })
}

export async function fetchUnreadMessages(
  userId: string,
  deviceId?: string
): Promise<Result<SignalMessageRow[]>> {
  return transportManager.fetchUnread(userId, deviceId)
}

export async function markMessagesRead(
  messageIds: string[],
  recipientId?: string,
): Promise<Result<void>> {
  return transportManager.markRead(messageIds, recipientId)
}

export async function deleteMessages(
  messageIds: string[]
): Promise<Result<void>> {
  return transportManager.deleteMessages(messageIds)
}

export async function hardDeleteByOriginId(
  originIds: string[]
): Promise<Result<void>> {
  return transportManager.hardDeleteByOriginId(originIds)
}

export async function hardDeleteRecipientOrigin(
  originIds: string[]
): Promise<Result<void>> {
  return transportManager.hardDeleteRecipientOrigin(originIds)
}

export async function hardDeleteSystemOrigin(
  originIds: string[]
): Promise<Result<void>> {
  return transportManager.hardDeleteSystemOrigin(originIds)
}

export async function fetchVaultTail(
  userId: string,
  since: string | null,
  limit: number,
): Promise<Result<SignalMessageRow[]>> {
  return callRpc<SignalMessageRow[]>(
    () => {
      let q = supabase
        .from('signal_messages')
        .select('*')
        .eq('recipient_id', userId)
        .eq('recipient_device_id', 'vault')
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .limit(limit)
      if (since) q = q.gte('created_at', since)
      return q
    },
    'fetchVaultTail', logger, [],
  )
}

export async function fetchConversation(
  userId: string,
  peerId: string,
  limit: number = 50
): Promise<Result<SignalMessageRow[]>> {
  return transportManager.fetchConversation(userId, peerId, limit)
}

export async function fetchGroupConversation(
  groupId: string,
  limit: number = 50
): Promise<Result<SignalMessageRow[]>> {
  return transportManager.fetchGroupConversation(groupId, limit)
}


import type { MeshAdapter, MeshAdapterState } from '../lora/types'
import type { MeshRouter } from '../lora/meshRouter'
import type { LoRaTransport } from '../lora/loraTransport'

let loraAdapter: MeshAdapter | null = null
let loraMeshRouter: MeshRouter | null = null
let loraTransportInstance: LoRaTransport | null = null
let loraPruneTimer: ReturnType<typeof setInterval> | null = null
let loraFlushTimer: ReturnType<typeof setInterval> | null = null


const loraStateListeners = new Set<(state: MeshAdapterState) => void>()
const loraMessageListeners = new Set<(row: SignalMessageRow) => void>()

export function onLoRaStateChange(cb: (state: MeshAdapterState) => void): () => void {
  loraStateListeners.add(cb)
  return () => { loraStateListeners.delete(cb) }
}

export function onLoRaMessage(cb: (row: SignalMessageRow) => void): () => void {
  loraMessageListeners.add(cb)
  return () => { loraMessageListeners.delete(cb) }
}

export function getLoRaState(): MeshAdapterState {
  return loraAdapter?.state ?? 'disconnected'
}

export async function getLoRaMeshStats(): Promise<{ witnessCount: number; routeCount: number } | null> {
  if (!loraTransportInstance) return null
  try {
    const { countWitnesses, countRoutes } = await import('../lora/loraDb')
    const [witnessCount, routeCount] = await Promise.all([countWitnesses(), countRoutes()])
    return { witnessCount, routeCount }
  } catch {
    return null
  }
}

export async function initLoRaMesh(userId: string): Promise<void> {
  if (!LORA_MESH_ENABLED) return

  try {
    const { createMeshAdapter } = await import('../lora/adapterFactory')
    const { MeshRouter } = await import('../lora/meshRouter')
    const { LoRaTransport } = await import('../lora/loraTransport')
    const { userIdToShortId, shortIdToHex } = await import('../lora/wireFormat')

    const shortId = await userIdToShortId(userId)
    const localNode = {
      userId,
      shortId,
      shortIdHex: shortIdToHex(shortId),
    }

    loraAdapter = await createMeshAdapter({
      onStateChange: (state) => {
        logger.info(`LoRa adapter state: ${state}`)
        for (const cb of loraStateListeners) cb(state)
      },
      onReceive: (frame) => {
        loraMeshRouter?.handleIncoming(frame)
      },
      onError: (error) => {
        logger.warn(`LoRa adapter error: ${error}`)
      },
    })

    loraTransportInstance = new LoRaTransport(
      null as unknown as MeshRouter,
      localNode,
      loraAdapter,
    )

    loraTransportInstance.onReceive = (row) => {
      for (const cb of loraMessageListeners) cb(row)
    }

    loraMeshRouter = new MeshRouter(localNode, loraAdapter, (frame) => {
      loraTransportInstance?.handleReceivedFrame(frame)
    })

    loraTransportInstance.meshRouter = loraMeshRouter

    transportManager.setSecondary(loraTransportInstance)
    logger.info('LoRa mesh subsystem initialized')
  } catch (e) {
    logger.warn('Failed to initialize LoRa mesh:', e)
  }
}

export async function connectLoRa(): Promise<Result<void>> {
  if (!LORA_MESH_ENABLED || !loraAdapter || !loraMeshRouter) {
    return err('LoRa mesh not initialized')
  }

  const deviceResult = await loraAdapter.requestDevice()
  if (!deviceResult.ok) return deviceResult

  const connectResult = await loraAdapter.connect()
  if (!connectResult.ok) return connectResult

  loraMeshRouter.start()
  loraAdapter.startAutoReconnect()

  startPeriodicTasks()

  return ok(undefined)
}

export function disconnectLoRa(): void {
  stopPeriodicTasks()
  loraMeshRouter?.stop()
  loraAdapter?.disconnect()
}

function startPeriodicTasks(): void {
  stopPeriodicTasks()

  loraPruneTimer = setInterval(() => {
    loraMeshRouter?.pruneStaleData().catch(() => {})
  }, 15 * 60 * 1000)

  loraFlushTimer = setInterval(() => {
    transportManager.flush().catch(() => {})
  }, 30 * 1000)
}

function stopPeriodicTasks(): void {
  if (loraPruneTimer) { clearInterval(loraPruneTimer); loraPruneTimer = null }
  if (loraFlushTimer) { clearInterval(loraFlushTimer); loraFlushTimer = null }
}
