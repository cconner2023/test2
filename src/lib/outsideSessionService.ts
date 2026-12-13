
import { supabase } from './supabase'
import { asJson, callRpc, type Result } from './result'
import { createLogger } from '../Utilities/Logger'
import { sealToOutsidePub } from './outsideSeal'

const logger = createLogger('OutsideSessionService')

export async function sendOutsideSessionReply(
  sessionId: string,
  outsidePubB64: string,
  text: string,
): Promise<Result<{ reply_id: string }>> {
  const sealed = await sealToOutsidePub(outsidePubB64, text)
  return callRpc<{ reply_id: string }>(
    () => supabase.rpc('send_outside_session_reply', {
      p_session_id: sessionId,
      p_text: text,
      p_sealed: asJson(sealed),
    }),
    'sendOutsideSessionReply', logger,
  )
}

export async function ringOutsideSession(
  sessionId: string,
  callId: string,
  offer: RTCSessionDescriptionInit,
): Promise<Result<{ ok?: boolean; from_name?: string }>> {
  return callRpc<{ ok?: boolean; from_name?: string }>(
    () => supabase.rpc('ring_outside_session', {
      p_session_id: sessionId,
      p_call_id: callId,
      p_offer_sdp: asJson(offer),
    }),
    'ringOutsideSession', logger,
  )
}

export async function sendOutsideSessionCallSignal(
  callId: string,
  kind: 'hangup' | 'cancel',
): Promise<void> {
  await supabase.rpc('send_outside_session_call_signal', { p_call_id: callId, p_kind: kind, p_sdp: null })
}
