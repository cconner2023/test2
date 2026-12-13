
import { createLogger } from '../../Utilities/Logger'
import { bytesToBase64, base64ToBytes } from '../base64Utils'
import { aesGcmEncrypt, aesGcmDecrypt } from '../aesGcm'
import { supabase } from '../supabase'
import { ok, err, type Result } from '../result'
import { padAttachment, unpadAttachment, isPaddedKey } from '../attachmentPadding'
import { cacheKeyFor, getCachedCiphertext, putCachedCiphertext, hasCachedCiphertext, deleteCachedCiphertext } from '../attachmentCache'

const logger = createLogger('Attachments')

const LEGACY_BUCKET = 'message-attachments'

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024

export type AttachmentClass = 'm' | 'p'
export type AttachmentStore = 'r2'

export type AttachmentFailure = 'quota' | 'size' | 'forbidden' | 'not_found' | 'error' | 'network'

export interface UploadResult {
  path: string
  key: string
  store?: AttachmentStore
  size: number
}

export interface UploadOptions {
  class?: AttachmentClass
  refTable?: 'profiles' | 'property_locations' | 'property_items'
  onProgress?: (fraction: number) => void
  signal?: AbortSignal
}

export function attachmentFailureMessage(reason: string): string {
  switch (reason) {
    case 'quota': return 'Attachment storage is full for now. Try again later or send a smaller file.'
    case 'size': return 'Files must be 25 MB or smaller.'
    case 'forbidden': return 'You don’t have permission to upload this file.'
    case 'network': return 'The upload was interrupted. Check your connection and try again.'
    default: return 'Something went wrong uploading the file. Try again.'
  }
}


type SignResponse<T> = ({ ok: true } & T) | { ok: false; reason: AttachmentFailure }

async function sign<T>(body: Record<string, unknown>): Promise<Result<T, AttachmentFailure>> {
  const { data, error } = await supabase.functions.invoke<SignResponse<T>>('attachment-sign', { body })
  if (error || !data) {
    logger.warn('attachment-sign failed:', error?.message ?? 'no data')
    return err('error')
  }
  if (!data.ok) return err(data.reason)
  return ok(data as T)
}

export async function deleteAttachments(keys: string[]): Promise<Result<string[], AttachmentFailure>> {
  const r2Keys = keys.filter(k => /^[mp]\//.test(k))
  if (r2Keys.length === 0) return ok([])
  const res = await sign<{ deleted: string[] }>({ action: 'delete', keys: r2Keys })
  if (!res.ok) return res
  await deleteCachedCiphertext(res.data.deleted)
  return ok(res.data.deleted)
}


function putWithProgress(
  url: string,
  headers: Record<string, string>,
  body: Uint8Array,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<number | 'aborted'> {
  return new Promise(resolve => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    for (const [k, v] of Object.entries(headers)) {
      const name = k.toLowerCase()
      if (name === 'content-length' || name === 'host') continue
      xhr.setRequestHeader(k, v)
    }
    if (onProgress) {
      xhr.upload.onprogress = e => { if (e.lengthComputable && e.total > 0) onProgress(e.loaded / e.total) }
    }
    const onAbort = () => xhr.abort()
    signal?.addEventListener('abort', onAbort, { once: true })
    const done = (v: number | 'aborted') => { signal?.removeEventListener('abort', onAbort); resolve(v) }
    xhr.onload = () => { onProgress?.(1); done(xhr.status) }
    xhr.onerror = () => done(0)
    xhr.ontimeout = () => done(0)
    xhr.onabort = () => done('aborted')
    xhr.send(body as XMLHttpRequestBodyInit)
  })
}

export async function uploadEncryptedAttachment(
  userId: string,
  blob: Blob,
  opts: UploadOptions = {},
): Promise<Result<UploadResult, string>> {
  try {
    if (blob.size > MAX_ATTACHMENT_BYTES) return err('size')

    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt'])
    const plainBytes = new Uint8Array(await blob.arrayBuffer())
    const keyBase64 = bytesToBase64(new Uint8Array(await crypto.subtle.exportKey('raw', key)))

    if (!opts.class) {
      const combined = await aesGcmEncrypt(key, plainBytes)
      const fileName = `${userId}/${crypto.randomUUID()}.enc`
      const { error: uploadError } = await supabase.storage
        .from(LEGACY_BUCKET)
        .upload(fileName, new Blob([combined as BlobPart], { type: 'application/octet-stream' }),
          { contentType: 'application/octet-stream', upsert: false })
      if (uploadError) {
        logger.warn('Upload failed:', uploadError.message)
        return err(uploadError.message)
      }
      return ok({ path: fileName, key: keyBase64, size: plainBytes.byteLength })
    }

    const combined = await aesGcmEncrypt(key, opts.class === 'm' ? padAttachment(plainBytes) : plainBytes)

    const put = await sign<{ key: string; url: string; headers: Record<string, string> }>({
      action: 'put',
      class: opts.class,
      size: combined.byteLength,
      ...(opts.refTable ? { refTable: opts.refTable } : {}),
    })
    if (!put.ok) return err(put.error)

    if (opts.signal?.aborted) return err('aborted')
    const status = await putWithProgress(put.data.url, put.data.headers, combined, opts.onProgress, opts.signal)
    if (status === 'aborted') return err('aborted')
    if (status < 200 || status >= 300) {
      logger.warn('R2 upload failed:', status)
      return err('network')
    }

    await putCachedCiphertext(cacheKeyFor(put.data.key), combined)

    logger.info(`Uploaded attachment ${put.data.key} (${combined.byteLength} bytes)`)
    return ok({ path: put.data.key, key: keyBase64, store: 'r2', size: plainBytes.byteLength })
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Unknown upload error'
    logger.warn('uploadEncryptedAttachment error:', msg)
    return err(msg)
  }
}


export async function attachmentIsLocal(path: string, store?: AttachmentStore): Promise<boolean> {
  if (store !== 'r2') return false
  return hasCachedCiphertext(cacheKeyFor(path))
}

async function fetchCiphertext(path: string, store?: AttachmentStore): Promise<Result<Uint8Array, string>> {
  const cacheKey = cacheKeyFor(path)
  const cached = await getCachedCiphertext(cacheKey)
  if (cached) return ok(cached)
  const fetched = await fetchRemote(path, store)
  if (fetched.ok) void putCachedCiphertext(cacheKey, fetched.data)
  return fetched
}

async function fetchRemote(path: string, store?: AttachmentStore): Promise<Result<Uint8Array, string>> {
  if (store === 'r2') {
    const get = await sign<{ urls: Record<string, string | null> }>({ action: 'get', keys: [path] })
    if (!get.ok) return err(get.error)
    const url = get.data.urls[path]
    if (!url) return err('not_found')
    const res = await fetch(url)
    if (res.status === 404) return err('not_found')
    if (!res.ok) return err('network')
    return ok(new Uint8Array(await res.arrayBuffer()))
  }

  const { data, error: dlError } = await supabase.storage.from(LEGACY_BUCKET).download(path)
  if (dlError || !data) return err(dlError?.message ?? 'No data returned')
  return ok(new Uint8Array(await data.arrayBuffer()))
}

export async function downloadDecryptedAttachment(
  path: string,
  keyBase64: string,
  store?: AttachmentStore,
  mime?: string,
): Promise<Result<Blob, string>> {
  try {
    const fetched = await fetchCiphertext(path, store)
    if (!fetched.ok) {
      logger.warn('Download failed:', fetched.error)
      return fetched
    }

    const key = await crypto.subtle.importKey('raw', base64ToBytes(keyBase64) as BufferSource,
      { name: 'AES-GCM', length: 256 }, false, ['decrypt'])
    let plain = await aesGcmDecrypt(key, fetched.data)
    if (store === 'r2' && isPaddedKey(path)) plain = unpadAttachment(plain)

    logger.info(`Decrypted attachment: ${path} (${plain.byteLength} bytes)`)
    return ok(new Blob([plain as BlobPart], mime ? { type: mime } : undefined))
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Unknown decrypt error'
    logger.warn('downloadDecryptedAttachment error:', msg)
    return err(msg)
  }
}
