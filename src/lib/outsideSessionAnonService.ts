
import type { SupabaseClient } from '@supabase/supabase-js'
import { bytesToBase64 } from './base64Utils'

export interface OutsideSessionKeypair {
  privateKey: CryptoKey
  publicKeyB64: string
}

export async function generateOutsideSessionKeypair(): Promise<OutsideSessionKeypair> {
  const pair = (await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  )) as CryptoKeyPair
  const spki = await crypto.subtle.exportKey('spki', pair.publicKey)
  return { privateKey: pair.privateKey, publicKeyB64: bytesToBase64(new Uint8Array(spki)) }
}

export interface RegisterOutsideSessionResult {
  session_id: string
  clinic_id: string
}

export async function registerOutsideSession(
  supabase: SupabaseClient,
  passcode: string,
  passphrase: string,
  outsidePubB64: string,
  requesterName: string,
): Promise<{ ok: true; data: RegisterOutsideSessionResult } | { ok: false }> {
  const { data, error } = await supabase.rpc('register_outside_session', {
    p_passcode: passcode,
    p_passphrase: passphrase,
    p_outside_pub: outsidePubB64,
    p_requester_name: requesterName,
  })
  if (error || !data) return { ok: false }
  const result = data as RegisterOutsideSessionResult
  void supabase.functions
    .invoke('send-push-notification', { body: { type: 'outside_session', session_id: result.session_id } })
    .catch(() => {})
  return { ok: true, data: result }
}

export interface OutsideSessionReply {
  reply_id: string
  kind: string
  created_at: string
  sealed?: unknown
  call_id?: string
  sdp?: RTCSessionDescriptionInit
  from_name?: string
}

export interface PollOutsideSessionResult {
  active: boolean
  replies?: OutsideSessionReply[]
  session_ended?: boolean
  reason?: string
}

export async function pollOutsideSession(
  supabase: SupabaseClient,
  sessionId: string,
): Promise<PollOutsideSessionResult | null> {
  const { data, error } = await supabase.rpc('poll_outside_session', { p_session_id: sessionId })
  if (error || !data) return null
  return data as PollOutsideSessionResult
}

export async function ackOutsideSessionReplies(
  supabase: SupabaseClient,
  sessionId: string,
  replyIds: string[],
): Promise<void> {
  if (!replyIds.length) return
  await supabase.rpc('ack_outside_session_reply', { p_session_id: sessionId, p_reply_ids: replyIds })
}

export async function endOutsideSession(
  supabase: SupabaseClient,
  sessionId: string,
): Promise<void> {
  await supabase.rpc('end_outside_session', { p_session_id: sessionId })
}

export async function submitOutsideSessionCallSignal(
  supabase: SupabaseClient,
  sessionId: string,
  kind: 'answer' | 'decline' | 'hangup',
  callId: string,
  sdp?: RTCSessionDescriptionInit,
): Promise<void> {
  await supabase.rpc('submit_outside_session_call_signal', {
    p_session_id: sessionId,
    p_kind: kind,
    p_call_id: callId,
    p_sdp: sdp ?? null,
  })
}
