
import { supabase } from './supabase'
import { createLogger } from '../Utilities/Logger'
import { asJson, callRpc } from './result'
import type { Result } from './result'

const logger = createLogger('Oncall')

export async function getOutsideContactStatus(
  clinicId: string,
): Promise<Result<{ oncall_enabled: boolean; outside_message_enabled: boolean }>> {
  const res = await callRpc<{ oncall_enabled?: boolean; outside_message_enabled?: boolean } | null>(
    () => supabase.rpc('get_clinic_outside_contact_status', { p_clinic_id: clinicId }),
    'get_clinic_outside_contact_status', logger,
  )
  if (!res.ok) return res
  return {
    ok: true,
    data: {
      oncall_enabled: res.data?.oncall_enabled === true,
      outside_message_enabled: res.data?.outside_message_enabled === true,
    },
  }
}

export async function fetchSelfOnCall(clinicIds: string[], userId: string): Promise<boolean> {
  const ids = clinicIds.filter(Boolean)
  if (ids.length === 0 || !userId) return false
  const { data, error } = await supabase.from('clinics').select('id, oncall').in('id', ids)
  if (error || !data) return false
  const rosteredIn = (data as { id: string; oncall?: string[] | null }[])
    .filter((row) => (row.oncall ?? []).includes(userId))
    .map((row) => row.id)
  if (rosteredIn.length === 0) return false
  const statuses = await Promise.all(rosteredIn.map((id) => getOutsideContactStatus(id)))
  return statuses.some((s) => s.ok && s.data.oncall_enabled)
}


export interface LineOncallRoster {
  clinicId: string
  memberIds: string[]
  oncallIds: string[]
}

export async function getLineOncallRoster(credentialId: string): Promise<Result<LineOncallRoster>> {
  const res = await callRpc<{ clinic_id?: string; member_ids?: string[]; oncall_ids?: string[] } | null>(
    () => supabase.rpc('get_line_oncall_roster', { p_cred_id: credentialId }),
    'get_line_oncall_roster', logger,
  )
  if (!res.ok) return res
  return {
    ok: true,
    data: {
      clinicId: res.data?.clinic_id ?? '',
      memberIds: res.data?.member_ids ?? [],
      oncallIds: res.data?.oncall_ids ?? [],
    },
  }
}

export interface LineOncallSummary {
  id: string
  name: string
  oncallEnabled: boolean
  messageEnabled: boolean
  memberCount: number
  oncallCount: number
}

export async function listLineOncallRosters(clinicId: string): Promise<Result<LineOncallSummary[]>> {
  const res = await callRpc<Record<string, unknown>[] | null>(
    () => supabase.rpc('list_line_oncall_rosters', { p_clinic_id: clinicId }),
    'list_line_oncall_rosters', logger,
  )
  if (!res.ok) return res
  const rows = Array.isArray(res.data) ? res.data : []
  return {
    ok: true,
    data: rows.map((r) => ({
      id: r.id as string,
      name: (r.name as string) ?? 'Main',
      oncallEnabled: r.oncall_enabled === true,
      messageEnabled: r.outside_message_enabled === true,
      memberCount: Number(r.member_count ?? 0),
      oncallCount: Number(r.oncall_count ?? 0),
    })),
  }
}

export async function toggleOncallPresence(
  clinicId: string,
  userId: string,
  on: boolean,
): Promise<Result<{ on: boolean }>> {
  const res = await callRpc(
    () => supabase.rpc('toggle_oncall_presence', { p_clinic_id: clinicId, p_user_id: userId, p_on: on }),
    'toggle_oncall_presence', logger,
  )
  if (!res.ok) return res
  return { ok: true, data: { on } }
}

export async function acceptOncall(
  callId: string,
  answerSdp: RTCSessionDescriptionInit,
): Promise<{ won: boolean }> {
  const res = await callRpc<unknown>(
    () => supabase.rpc('accept_oncall', { p_call_id: callId, p_answer_sdp: asJson(answerSdp) }),
    'accept_oncall', logger,
  )
  if (!res.ok) return { won: false }
  return { won: (res.data as { won?: boolean })?.won === true }
}

export async function markOncallEnded(callId: string): Promise<void> {
  try {
    await supabase.functions.invoke('oncall-resolve', {
      body: { outcome: 'connected_ended', call_id: callId },
    })
  } catch (e) {
    logger.warn('markOncallEnded (oncall-resolve) failed:', e instanceof Error ? e.message : e)
  }
}


export async function setLineOncallEnabled(credentialId: string, on: boolean): Promise<Result<true>> {
  const res = await callRpc(
    () => supabase.rpc('set_line_oncall_enabled', { p_cred_id: credentialId, p_enabled: on }),
    'set_line_oncall_enabled', logger,
  )
  if (!res.ok) return res
  return { ok: true, data: true }
}

export async function setLineMessageEnabled(credentialId: string, on: boolean): Promise<Result<true>> {
  const res = await callRpc(
    () => supabase.rpc('set_line_message_enabled', { p_cred_id: credentialId, p_enabled: on }),
    'set_line_message_enabled', logger,
  )
  if (!res.ok) return res
  return { ok: true, data: true }
}

export async function getOutboundAllowed(): Promise<Result<boolean>> {
  const rpc = supabase.rpc as unknown as (fn: string) => PromiseLike<{ data: unknown; error: { message: string } | null }>
  const res = await callRpc<unknown>(() => rpc('outbound_allowed'), 'outbound_allowed', logger)
  if (!res.ok) return res
  return { ok: true, data: res.data === true }
}

export async function setLineOutboundEnabled(credentialId: string, on: boolean): Promise<Result<true>> {
  const res = await callRpc(
    () => supabase.rpc('set_line_outbound_enabled', { p_cred_id: credentialId, p_enabled: on }),
    'set_line_outbound_enabled', logger,
  )
  if (!res.ok) return res
  return { ok: true, data: true }
}

export async function setLineIntakeEnabled(credentialId: string, on: boolean): Promise<Result<true>> {
  const res = await callRpc(
    () => supabase.rpc('set_line_intake_enabled', { p_cred_id: credentialId, p_enabled: on }),
    'set_line_intake_enabled', logger,
  )
  if (!res.ok) return res
  return { ok: true, data: true }
}
