
import type { SupabaseClient } from '@supabase/supabase-js'

export interface OncallGreetingWire {
  audio: string
  mime: string
  dur: number
}

export interface RequestOncallResult {
  call_id: string
  voicemail_greeting: OncallGreetingWire | null
  will_ring: boolean
}

export async function requestOncall(
  supabase: SupabaseClient,
  passcode: string,
  passphrase: string,
  requesterName: string,
  sdpOffer: RTCSessionDescriptionInit,
): Promise<{ ok: true; data: RequestOncallResult } | { ok: false }> {
  const { data, error } = await supabase.rpc('request_oncall', {
    p_passcode: passcode,
    p_passphrase: passphrase,
    p_requester_name: requesterName,
    p_sdp_offer: sdpOffer,
  })
  if (error || !data) return { ok: false }

  const result = data as RequestOncallResult
  void supabase.functions
    .invoke('send-push-notification', { body: { type: 'oncall', call_id: result.call_id } })
    .catch(() => {})

  return { ok: true, data: result }
}

export interface PollResult {
  answered: boolean
  answer_sdp?: RTCSessionDescriptionInit | null
  ended?: boolean
  outcome?: string | null
}

export async function pollOncallSignal(
  supabase: SupabaseClient,
  passcode: string,
  callId: string,
): Promise<PollResult | null> {
  const { data, error } = await supabase.rpc('poll_oncall_signal', {
    p_passcode: passcode,
    p_call_id: callId,
  })
  if (error || !data) return null
  return data as PollResult
}

export async function submitOncallVoicemail(
  supabase: SupabaseClient,
  args: {
    passcode: string
    passphrase: string
    callId: string
    audio: string
    key: string
    mime: string
    duration: number
    waveform: number[]
  },
): Promise<boolean> {
  const { data, error } = await supabase.functions.invoke('oncall-resolve', {
    body: {
      outcome: 'voicemail',
      call_id: args.callId,
      passcode: args.passcode,
      passphrase: args.passphrase,
      audio: args.audio,
      key: args.key,
      mime: args.mime,
      duration: Math.round(args.duration),
      waveform: args.waveform,
      padded: true,
    },
  })
  if (error) return false
  return (data as { ok?: boolean } | null)?.ok === true
}

export async function markOncallMissedAnon(
  supabase: SupabaseClient,
  passcode: string,
  callId: string,
): Promise<void> {
  await supabase.functions.invoke('oncall-resolve', {
    body: { outcome: 'missed', call_id: callId, passcode },
  })
}

export interface IntakeDetail {
  requester_name: string
  requester_org: string | null
  requester_email: string
  requested_start: string
  requested_end: string
  title: string
}

export async function submitEventIntake(
  supabase: SupabaseClient,
  args: { passcode: string; passphrase: string; detail: IntakeDetail },
): Promise<boolean> {
  const { data, error } = await supabase.functions.invoke('intake-submit', {
    body: { passcode: args.passcode, passphrase: args.passphrase, detail: args.detail },
  })
  if (error) return false
  return (data as { ok?: boolean } | null)?.ok === true
}

export async function submitClusterMessage(
  supabase: SupabaseClient,
  args: { passcode: string; passphrase: string; requesterName: string; body: string },
): Promise<boolean> {
  const { data, error } = await supabase.functions.invoke('outside-message-submit', {
    body: {
      passcode: args.passcode,
      passphrase: args.passphrase,
      requesterName: args.requesterName,
      body: args.body,
    },
  })
  if (error) return false
  return (data as { ok?: boolean } | null)?.ok === true
}
