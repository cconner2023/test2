
import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { uploadEncryptedAttachment, downloadDecryptedAttachment, deleteAttachments } from './signal/attachmentService'
import { bytesToBase64, base64ToBytes } from './base64Utils'
import { createLogger } from '../Utilities/Logger'

const logger = createLogger('PropertyPhoto')

export interface PhotoRef {
  store: 'r2'
  k: string
  ak: string
  mime: string
}

export interface PhotoFields {
  photo_data?: string | null
  photo_ref?: PhotoRef | null
}

type RefTable = 'property_locations' | 'property_items'

const urlCache = new Map<string, string>()

function dataUrlToBlob(dataUrl: string): Blob | null {
  const m = /^data:([^;]+);base64,(.*)$/.exec(dataUrl)
  if (!m) return null
  return new Blob([base64ToBytes(m[2]) as BlobPart], { type: m[1] })
}

export async function commitPropertyPhoto(dataUrl: string, refTable: RefTable, previous?: PhotoRef | null): Promise<PhotoFields> {
  try {
    const blob = dataUrlToBlob(dataUrl)
    const { data: auth } = await supabase.auth.getUser()
    const userId = auth.user?.id
    if (!blob || !userId) return { photo_data: dataUrl, photo_ref: null }
    const up = await uploadEncryptedAttachment(userId, blob, { class: 'p', refTable })
    if (!up.ok) {
      logger.warn('Photo upload failed, keeping inline:', up.error)
      return { photo_data: dataUrl, photo_ref: null }
    }
    const ref: PhotoRef = { store: 'r2', k: up.data.path, ak: up.data.key, mime: blob.type || 'image/jpeg' }
    urlCache.set(ref.k, dataUrl)
    if (previous?.k && previous.k !== ref.k) void deleteAttachments([previous.k])
    return { photo_data: null, photo_ref: ref }
  } catch (e) {
    logger.warn('commitPropertyPhoto error:', e instanceof Error ? e.message : e)
    return { photo_data: dataUrl, photo_ref: null }
  }
}

export function removePropertyPhoto(previous?: PhotoRef | null): PhotoFields {
  if (previous?.k) void deleteAttachments([previous.k])
  return { photo_data: null, photo_ref: null }
}

export async function resolvePhotoRef(ref: PhotoRef): Promise<string | null> {
  const hit = urlCache.get(ref.k)
  if (hit) return hit
  const res = await downloadDecryptedAttachment(ref.k, ref.ak, 'r2', ref.mime)
  if (!res.ok) return null
  const url = `data:${ref.mime || 'image/jpeg'};base64,${bytesToBase64(new Uint8Array(await res.data.arrayBuffer()))}`
  urlCache.set(ref.k, url)
  return url
}

export function usePropertyPhotoUrl(row: PhotoFields | null | undefined): string | null {
  const ref = row?.photo_ref ?? null
  const inline = row?.photo_data ?? null
  const [url, setUrl] = useState<string | null>(() => (ref ? urlCache.get(ref.k) ?? null : inline))

  useEffect(() => {
    if (!ref) { setUrl(inline); return }
    const hit = urlCache.get(ref.k)
    if (hit) { setUrl(hit); return }
    let cancelled = false
    void resolvePhotoRef(ref).then(u => { if (!cancelled) setUrl(u) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref?.k, inline])

  return url
}

export function usePropertyPhotoMap(rows: ReadonlyArray<{ id: string } & PhotoFields>): Map<string, string> {
  const [resolved, setResolved] = useState<Record<string, string>>({})
  const refKeys = rows.map(r => r.photo_ref?.k ?? '').join('|')

  useEffect(() => {
    let cancelled = false
    for (const r of rows) {
      const ref = r.photo_ref
      if (!ref || resolved[ref.k]) continue
      const hit = urlCache.get(ref.k)
      if (hit) { setResolved(prev => ({ ...prev, [ref.k]: hit })); continue }
      void resolvePhotoRef(ref).then(u => {
        if (!cancelled && u) setResolved(prev => ({ ...prev, [ref.k]: u }))
      })
    }
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refKeys])

  return useMemo(() => {
    const m = new Map<string, string>()
    for (const r of rows) {
      const u = r.photo_ref ? resolved[r.photo_ref.k] ?? urlCache.get(r.photo_ref.k) : r.photo_data
      if (u) m.set(r.id, u)
    }
    return m
  }, [rows, resolved])
}
