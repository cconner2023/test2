import { supabase } from './supabase'
import { createLogger } from '../Utilities/Logger'
import { sealToHandoffPub, openHandoffSealed, type HandoffSealed } from './deviceHandoffSeal'
import { exportHistoryForHandoff, applyHistoryFromHandoff } from './signal/backupService'

const logger = createLogger('DeviceHandoff')

export const HANDOFF_BUCKET = 'device-handoff'

export interface HandoffBundleV1 {
  v: 1
  history: Awaited<ReturnType<typeof exportHistoryForHandoff>>
}

export function handoffPath(userId: string, channelId: string): string {
  return `${userId}/${channelId}.enc`
}

export async function prepareAndUploadHandoff(
  userId: string,
  channelId: string,
  linkeePubB64: string,
): Promise<string | null> {
  try {
    const history = await exportHistoryForHandoff()
    const bundle: HandoffBundleV1 = { v: 1, history }
    const sealed = await sealToHandoffPub(linkeePubB64, JSON.stringify(bundle))

    const path = handoffPath(userId, channelId)
    const body = new Blob([JSON.stringify(sealed)], { type: 'application/octet-stream' })
    const { error } = await supabase.storage
      .from(HANDOFF_BUCKET)
      .upload(path, body, { upsert: true, contentType: 'application/octet-stream' })

    if (error) {
      logger.warn('Handoff upload failed:', error.message)
      return null
    }
    return path
  } catch (err) {
    logger.warn('prepareAndUploadHandoff failed:', err)
    return null
  }
}

export async function downloadAndApplyHandoff(
  userId: string,
  channelId: string,
  privateKey: CryptoKey,
): Promise<boolean> {
  try {
    const path = handoffPath(userId, channelId)
    const { data, error } = await supabase.storage.from(HANDOFF_BUCKET).download(path)
    if (error || !data) {
      logger.warn('Handoff download failed:', error?.message)
      return false
    }

    const sealed = JSON.parse(await data.text()) as HandoffSealed
    const bundle = JSON.parse(await openHandoffSealed(privateKey, sealed)) as HandoffBundleV1
    if (bundle.v !== 1) {
      logger.warn('Unknown handoff bundle version')
      return false
    }

    await applyHistoryFromHandoff(userId, bundle.history)

    void supabase.storage.from(HANDOFF_BUCKET).remove([path]).catch(() => {})
    return true
  } catch (err) {
    logger.warn('downloadAndApplyHandoff failed:', err)
    return false
  }
}
