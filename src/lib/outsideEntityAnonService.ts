
import type { SupabaseClient } from '@supabase/supabase-js'
import type { SealedPair } from './outsideEntitySeal'
import type { WrappedOutsidePriv } from './outsideEntityKey'
import type { OutsideAttachment } from './outsideEntityAttachment'
import { aesGcmDecrypt } from './aesGcm'
import { unpadAttachment } from './attachmentPadding'
import { base64ToBytes } from './base64Utils'

const SAFE_IMAGE_RE = /^image\/(jpeg|png|webp|gif)$/

export interface OutsideEntityMessage {
  id: string
  dir?: 'to_outside' | 'to_medic'
  sealed: SealedPair
  created_at: string
}

export interface OpenOutsideEntityData {
  entity_id: string
  from_label: string
  medic_pub: string
  outside_pub: string
  wrapped_outside_priv: WrappedOutsidePriv
  expires_at: string
  messages: OutsideEntityMessage[]
}

export type OpenOutsideEntityResult =
  | { ok: true; data: OpenOutsideEntityData }
  | { ok: false; expired?: boolean; locked?: boolean }

export async function openOutsideEntity(
  supabase: SupabaseClient,
  token: string,
  code: string,
): Promise<OpenOutsideEntityResult> {
  const { data, error } = await supabase.rpc('open_outside_entity', { p_token: token, p_code: code })
  if (error || !data) return { ok: false }
  const d = data as Record<string, unknown>
  if (!d.ok) {
    return { ok: false, expired: d.expired === true, locked: d.locked === true }
  }
  return { ok: true, data: d as unknown as OpenOutsideEntityData }
}

export interface PollOutsideEntityResult {
  active: boolean
  expires_at?: string
  messages?: OutsideEntityMessage[]
}

export async function pollOutsideEntity(
  supabase: SupabaseClient,
  entityId: string,
  since: string | null,
): Promise<PollOutsideEntityResult | null> {
  const { data, error } = await supabase.rpc('poll_outside_entity', {
    p_entity_id: entityId,
    p_since: since,
  })
  if (error || !data) return null
  return data as PollOutsideEntityResult
}

export async function postOutsideEntityMessage(
  supabase: SupabaseClient,
  entityId: string,
  sealed: SealedPair,
): Promise<boolean> {
  try {
    const { data, error } = await supabase.functions.invoke('outside-entity-relay', {
      body: { entity_id: entityId, sealed },
    })
    if (!error && (data as { ok?: boolean } | null)?.ok === true) return true
    if (!error && data) return false
  } catch { }

  const { data, error } = await supabase.rpc('post_outside_entity_message', {
    p_entity_id: entityId,
    p_sealed: sealed,
  })
  if (error || !data) return false
  return (data as { ok?: boolean }).ok === true
}

export async function fetchOutsideEntityAttachment(
  supabase: SupabaseClient,
  entityId: string,
  att: OutsideAttachment,
): Promise<Blob | null> {
  try {
    const { data, error } = await supabase.functions.invoke('attachment-sign', {
      body: { action: 'entity_get', entityId, key: att.path },
    })
    const url = (data as { ok?: boolean; url?: string } | null)?.url
    if (error || !url) return null
    const res = await fetch(url)
    if (!res.ok) return null
    const key = await crypto.subtle.importKey('raw', base64ToBytes(att.key) as BufferSource,
      { name: 'AES-GCM', length: 256 }, false, ['decrypt'])
    const plain = unpadAttachment(await aesGcmDecrypt(key, new Uint8Array(await res.arrayBuffer())))
    const type = att.kind === 'image' && SAFE_IMAGE_RE.test(att.mime) ? att.mime : 'application/octet-stream'
    return new Blob([plain as BlobPart], { type })
  } catch {
    return null
  }
}
