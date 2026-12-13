
import { supabase } from './supabase'
import { getBarcodeKey } from './cryptoService'
import { aesGcmDecrypt } from './aesGcm'
import { uploadEncryptedAttachment, downloadDecryptedAttachment, deleteAttachments } from './signal/attachmentService'
import { bytesToBase64, base64ToBytes } from './base64Utils'
import { createLogger } from '../Utilities/Logger'
import type { AvatarBlob } from '../Types/SupervisorTestTypes'
import type { Json } from '../Types/database.types.generated'

const logger = createLogger('AvatarBlob')

const urlCache = new Map<string, string>()

export function getCachedAvatarUrl(cacheKey: string): string | null {
  return urlCache.get(cacheKey) ?? null
}

export function seedAvatarCache(cacheKey: string, dataUrl: string): void {
  urlCache.set(cacheKey, dataUrl)
}

function parseDataUrl(dataUrl: string): { mime: string; bytes: Uint8Array } | null {
  const match = /^data:([^;]+);base64,(.*)$/.exec(dataUrl)
  if (!match) return null
  return { mime: match[1], bytes: base64ToBytes(match[2]) }
}

function dataUrlToBlob(parsed: { mime: string; bytes: Uint8Array }): Blob {
  return new Blob([parsed.bytes as BlobPart], { type: parsed.mime })
}

export function avatarCacheKey(blob: AvatarBlob): string {
  return blob.store === 'r2' ? blob.k : blob.enc
}

async function currentAvatarKey(userId: string): Promise<string | null> {
  const { data } = await supabase.from('profiles').select('avatar_ref').eq('id', userId).single()
  const ref = (data as { avatar_ref?: AvatarBlob | null } | null)?.avatar_ref
  return ref?.store === 'r2' ? ref.k : null
}

export async function saveOwnAvatarBlob(dataUrl: string): Promise<boolean> {
  try {
    const parsed = parseDataUrl(dataUrl)
    if (!parsed) {
      logger.warn('Unrecognized avatar data URL')
      return false
    }
    const { data: auth } = await supabase.auth.getUser()
    const userId = auth.user?.id
    if (!userId) return false

    const previous = await currentAvatarKey(userId)
    const up = await uploadEncryptedAttachment(userId, dataUrlToBlob(parsed), { class: 'p', refTable: 'profiles' })
    if (!up.ok) {
      logger.warn('Avatar upload failed:', up.error)
      return false
    }
    const ref: AvatarBlob = { store: 'r2', k: up.data.path, ak: up.data.key, mime: parsed.mime }

    const { error } = await supabase
      .from('profiles')
      .update({ avatar_ref: ref as unknown as Json, avatar_blob: null, avatar_id: 'custom' })
      .eq('id', userId)
    if (error) {
      logger.warn('Failed to save avatar:', error.message)
      void deleteAttachments([up.data.path])
      return false
    }
    if (previous && previous !== up.data.path) void deleteAttachments([previous])

    urlCache.set(ref.k, dataUrl)
    urlCache.set(`user:${userId}`, dataUrl)
    return true
  } catch (e) {
    logger.warn('saveOwnAvatarBlob error:', e instanceof Error ? e.message : e)
    return false
  }
}

export async function clearOwnAvatarBlob(): Promise<boolean> {
  try {
    const { data: auth } = await supabase.auth.getUser()
    const userId = auth.user?.id
    if (!userId) return false
    const previous = await currentAvatarKey(userId)
    const { error } = await supabase
      .from('profiles')
      .update({ avatar_blob: null, avatar_ref: null })
      .eq('id', userId)
    if (error) {
      logger.warn('Failed to clear avatar:', error.message)
      return false
    }
    if (previous) void deleteAttachments([previous])
    urlCache.delete(`user:${userId}`)
    return true
  } catch (e) {
    logger.warn('clearOwnAvatarBlob error:', e instanceof Error ? e.message : e)
    return false
  }
}

export async function decryptAvatarToUrl(blob: AvatarBlob): Promise<string | null> {
  const cacheKey = avatarCacheKey(blob)
  const cached = urlCache.get(cacheKey)
  if (cached) return cached
  try {
    let plain: Uint8Array
    if (blob.store === 'r2') {
      const res = await downloadDecryptedAttachment(blob.k, blob.ak, 'r2', blob.mime)
      if (!res.ok) return null
      plain = new Uint8Array(await res.data.arrayBuffer())
    } else {
      const key = await getBarcodeKey()
      if (!key) return null
      plain = await aesGcmDecrypt(key, base64ToBytes(blob.enc))
    }
    const dataUrl = `data:${blob.mime || 'image/jpeg'};base64,${bytesToBase64(plain)}`
    urlCache.set(cacheKey, dataUrl)
    return dataUrl
  } catch (e) {
    logger.warn('decryptAvatarToUrl error:', e instanceof Error ? e.message : e)
    return null
  }
}
