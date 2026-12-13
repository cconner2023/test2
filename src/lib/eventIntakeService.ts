
import { supabase } from './supabase'
import { createLogger } from '../Utilities/Logger'
import { asJson, callRpc } from './result'
import type { Result } from './result'

const logger = createLogger('EventIntake')


export type IntakeLineScopeMode = 'cluster' | 'sub_clusters'

export const HQ_SCOPE_ID = '00000000-0000-0000-0000-000000000000'

export interface IntakeLineScope {
  scopeMode: IntakeLineScopeMode
  subClusters: string[]
  members: string[]
}

export interface MintResult {
  id: string
  passcode: string
  passphrase?: string
  passphraseWasGenerated: boolean
}

export async function mintIntakeLine(
  clinicId: string,
  opts: { name: string; passphrase?: string; scope?: IntakeLineScope } = { name: 'Main' },
): Promise<Result<MintResult>> {
  const res = await callRpc<unknown>(
    () => supabase.rpc('mint_intake_line', {
      p_clinic_id: clinicId,
      p_name: opts.name,
      p_passphrase: opts.passphrase ?? undefined,
      p_scope_mode: opts.scope?.scopeMode ?? 'cluster',
      p_sub_clusters: opts.scope?.subClusters ?? [],
      p_members: opts.scope?.members ?? [],
    }),
    'mint_intake_line',
    logger,
  )
  if (!res.ok) return res
  const data = res.data as Record<string, unknown>
  return {
    ok: true,
    data: {
      id: data.id as string,
      passcode: data.passcode as string,
      passphrase: data.passphrase as string | undefined,
      passphraseWasGenerated: data.passphrase_was_generated === true,
    },
  }
}

export async function renameIntakeLine(
  credentialId: string,
  name: string,
): Promise<Result<{ name: string }>> {
  const res = await callRpc<unknown>(
    () => supabase.rpc('rename_intake_line', { p_cred_id: credentialId, p_name: name }),
    'rename_intake_line',
    logger,
  )
  if (!res.ok) return res
  return { ok: true, data: { name: (res.data as Record<string, unknown>).name as string } }
}

export async function setIntakeLineScope(
  credentialId: string,
  scope: IntakeLineScope,
): Promise<Result<{ scopeMembersCount: number; reachableDevices: number }>> {
  const res = await callRpc<unknown>(
    () => supabase.rpc('set_intake_line_scope', {
      p_cred_id: credentialId,
      p_scope_mode: scope.scopeMode,
      p_sub_clusters: scope.subClusters,
      p_members: scope.members,
    }),
    'set_intake_line_scope',
    logger,
  )
  if (!res.ok) return res
  const data = res.data as Record<string, unknown>
  return {
    ok: true,
    data: {
      scopeMembersCount: Number(data.scope_members_count ?? 0),
      reachableDevices: Number(data.reachable_devices ?? 0),
    },
  }
}

export async function rotateIntakeLinePasscode(
  credentialId: string,
): Promise<Result<{ passcode: string }>> {
  const res = await callRpc<unknown>(
    () => supabase.rpc('rotate_intake_line_passcode', { p_cred_id: credentialId }),
    'rotate_intake_line_passcode',
    logger,
  )
  if (!res.ok) return res
  const data = res.data as Record<string, unknown>
  return { ok: true, data: { passcode: data.passcode as string } }
}

export async function rotateIntakeLinePassphrase(
  credentialId: string,
  opts: { passphrase?: string } = {},
): Promise<Result<{ passphrase?: string; passphraseWasGenerated: boolean }>> {
  const res = await callRpc<unknown>(
    () => supabase.rpc('rotate_intake_line_passphrase', {
      p_cred_id: credentialId,
      p_passphrase: opts.passphrase ?? undefined,
    }),
    'rotate_intake_line_passphrase',
    logger,
  )
  if (!res.ok) return res
  const data = res.data as Record<string, unknown>
  return {
    ok: true,
    data: {
      passphrase: data.passphrase as string | undefined,
      passphraseWasGenerated: data.passphrase_was_generated === true,
    },
  }
}

export async function killIntakeLine(
  credentialId: string,
): Promise<Result<void>> {
  return await callRpc(
    () => supabase.rpc('kill_intake_line', { p_cred_id: credentialId }),
    'kill_intake_line',
    logger,
  )
}

export interface IntakeLine {
  id: string
  name: string
  passcode: string
  passcode_rotated_at: string
  passphrase_rotated_at: string
  created_at: string
  oncall_enabled?: boolean
  outside_message_enabled?: boolean
  intake_enabled?: boolean
  outbound_enabled?: boolean
  oncall_greeting_dur?: number | null
  scope_mode: IntakeLineScopeMode
  scope_sub_clusters: string[]
  scope_members: string[]
  scope_members_count: number
  oncall_count: number
  reachable_devices: number
}

export interface OncallGreeting {
  audio: string
  mime: string
  dur: number
}

export async function listIntakeLines(
  clinicId: string,
): Promise<Result<IntakeLine[]>> {
  const res = await callRpc(
    () => supabase.rpc('list_intake_lines', { p_clinic_id: clinicId }),
    'list_intake_lines',
    logger,
  )
  if (!res.ok) return res
  const rows = (res.data ?? []) as (IntakeLine & { oncall_greeting_dur?: unknown })[]
  return {
    ok: true,
    data: rows.map((r) => ({
      ...r,
      scope_sub_clusters: r.scope_sub_clusters ?? [],
      scope_members: r.scope_members ?? [],
      oncall_greeting_dur: r.oncall_greeting_dur == null ? null : Number(r.oncall_greeting_dur),
    })),
  }
}

export async function setLineGreeting(
  credentialId: string,
  greeting: OncallGreeting | null,
): Promise<Result<void>> {
  return await callRpc(
    () => supabase.rpc('set_line_greeting', { p_cred_id: credentialId, p_greeting: asJson(greeting) }),
    'set_line_greeting',
    logger,
  )
}

export async function getLineGreeting(
  credentialId: string,
): Promise<Result<OncallGreeting | null>> {
  const res = await callRpc<unknown>(
    () => supabase.rpc('get_line_greeting', { p_cred_id: credentialId }),
    'get_line_greeting',
    logger,
  )
  if (!res.ok) return res
  return { ok: true, data: (res.data as OncallGreeting | null) ?? null }
}


export async function resolveEventIntakeCode(
  passcode: string,
): Promise<Result<{ clinicName: string }>> {
  const res = await callRpc<unknown>(
    () => supabase.rpc('resolve_event_intake_code', { p_passcode: passcode }),
    'resolve_event_intake_code',
    logger,
  )
  if (!res.ok) return res
  const data = res.data as Record<string, unknown>
  return { ok: true, data: { clinicName: data.clinic_name as string } }
}



export interface IntakeActionResult {
  group_id: string
  delete_origin_id: string
  deleted_origin_ids: string[]
}

export type IntakeAction = 'accepted' | 'declined'

export async function intakeAction(
  intakeId: string,
  action: IntakeAction,
  eventId?: string,
): Promise<Result<IntakeActionResult>> {
  const res = await callRpc<unknown>(
    () => supabase.rpc('intake_action', {
      p_intake_id: intakeId,
      p_action: action,
      p_event_id: eventId ?? undefined,
    }),
    'intake_action',
    logger,
  )
  if (!res.ok) return res
  return { ok: true, data: res.data as IntakeActionResult }
}

export interface PurgeClinicIntakeResult {
  group_id: string
  deleted_origin_ids: string[]
}

export async function purgeClinicIntakeConversation(
  clinicId: string,
): Promise<Result<PurgeClinicIntakeResult>> {
  const res = await callRpc<unknown>(
    () => supabase.rpc('purge_clinic_intake_conversation', { p_clinic_id: clinicId }),
    'purge_clinic_intake_conversation',
    logger,
  )
  if (!res.ok) return res
  return { ok: true, data: res.data as PurgeClinicIntakeResult }
}
