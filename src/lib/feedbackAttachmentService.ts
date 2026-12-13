
import { createLogger } from '../Utilities/Logger'
import { base64ToBytes } from './base64Utils'
import { aesGcmDecrypt } from './aesGcm'
import { supabase } from './supabase'
import { ok, err, type Result } from './result'
import { uploadEncryptedAttachment, downloadDecryptedAttachment, deleteAttachments } from './signal/attachmentService'

const logger = createLogger('FeedbackAttachments')

const LEGACY_BUCKET = 'feedback-attachments'
const isR2Key = (path: string) => /^p\/[0-9a-f]{32}$/.test(path)

export type FeedbackAttachment = {
  path: string
  key: string
}

export async function uploadEncryptedFeedbackImage(
  userId: string,
  imageBlob: Blob,
): Promise<Result<FeedbackAttachment>> {
  const up = await uploadEncryptedAttachment(userId, imageBlob, { class: 'p' })
  if (!up.ok) {
    logger.warn('Upload failed:', up.error)
    return err(up.error)
  }
  logger.info(`Uploaded encrypted feedback image: ${up.data.path}`)
  return ok({ path: up.data.path, key: up.data.key })
}

export async function deleteFeedbackImages(paths: string[]): Promise<void> {
  if (!paths.length) return
  const r2 = paths.filter(isR2Key)
  const legacy = paths.filter((p) => !isR2Key(p))
  if (r2.length) {
    const res = await deleteAttachments(r2)
    if (!res.ok) logger.warn('Failed to remove feedback images:', res.error)
  }
  if (legacy.length) {
    const { error } = await supabase.storage.from(LEGACY_BUCKET).remove(legacy)
    if (error) logger.warn('Failed to remove feedback images:', error.message)
  }
}

export async function downloadDecryptedFeedbackImage(
  path: string,
  keyBase64: string,
): Promise<Result<Blob>> {
  if (isR2Key(path)) {
    const res = await downloadDecryptedAttachment(path, keyBase64, 'r2', 'image/jpeg')
    return res.ok ? ok(res.data) : err(res.error)
  }
  try {
    const { data, error: dlError } = await supabase.storage.from(LEGACY_BUCKET).download(path)
    if (dlError || !data) {
      const msg = dlError?.message ?? 'No data returned'
      logger.warn('Download failed:', msg)
      return err(msg)
    }

    const combined = new Uint8Array(await data.arrayBuffer())
    const rawKey = base64ToBytes(keyBase64)
    const key = await crypto.subtle.importKey(
      'raw',
      rawKey as BufferSource,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt'],
    )

    const plainBuffer = await aesGcmDecrypt(key, combined)
    logger.info(`Decrypted feedback image: ${path} (${plainBuffer.byteLength} bytes)`)
    return ok(new Blob([plainBuffer as BlobPart], { type: 'image/jpeg' }))
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Unknown decrypt error'
    logger.warn('downloadDecryptedFeedbackImage error:', msg)
    return err(msg)
  }
}
