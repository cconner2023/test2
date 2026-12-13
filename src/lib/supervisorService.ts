import { supabase } from './supabase'
import { createLogger } from '../Utilities/Logger'
import { succeed, fail, asJson, rpcNullable, type ServiceResult } from './result'
import { getErrorMessage } from '../Utilities/errorUtils'
import { validateRpcResult } from './validators'
import { validatePasswordComplexity } from './constants'
import { isValidEmail } from './adminService'
import { encryptWithRawKey, decryptWithRawKey } from './cryptoService'
import type { TextExpander, PlanOrderTags, PlanOrderSet } from '../Data/User'
import type { CategoryColorMap } from '../Types/CalendarTypes'
import type { Json } from '../Types/database.types.generated'

const logger = createLogger('SupervisorService')


export interface SupervisorClinic {
  id: string
  name: string
  uics: string[]
  location: string | null
}

export interface ClinicMember {
  id: string
  first_name: string | null
  last_name: string | null
  middle_initial: string | null
  rank: string | null
  credential: string | null
  uic: string | null
  avatar_id: string | null
  email: string
}

interface ClinicRow {
  id: string
  name: string
  uics: string[]
  location: string | null
  encryption_key: string | null
}


export async function getSupervisorClinics(): Promise<ServiceResult<{ clinics: SupervisorClinic[] }>> {
  try {
    const { data, error } = await supabase.rpc('supervisor_get_my_clinics')
    if (error) return fail(error.message)

    const rows = (data as ClinicRow[] | null) ?? []

    const clinics = await Promise.all(
      rows.map(async (row) => ({
        id: row.id,
        name: row.name,
        uics: row.uics || [],
        location: row.encryption_key
          ? await decryptWithRawKey(row.encryption_key, row.location)
          : row.location,
      }))
    )

    return succeed({ clinics })
  } catch (error) {
    logger.error('Failed to get supervisor clinics:', error)
    return fail(getErrorMessage(error))
  }
}


export async function updateSupervisorClinic(
  clinicId: string,
  updates: { name?: string; location?: string | null; uics?: string[] },
  encryptionKey?: string | null
): Promise<ServiceResult> {
  try {
    let encryptedLocation: string | null | undefined
    if (updates.location !== undefined) {
      if (updates.location && encryptionKey) {
        encryptedLocation = await encryptWithRawKey(encryptionKey, updates.location)
      } else {
        encryptedLocation = updates.location
      }
    }

    const { error } = await supabase.rpc('supervisor_update_clinic', {
      p_clinic_id: clinicId,
      p_name: updates.name || undefined,
      p_location: rpcNullable(encryptedLocation),
      p_uics: updates.uics || undefined,
    })

    if (error) return fail(error.message)
    bustClinicDetails(clinicId)
    return succeed()
  } catch (error) {
    logger.error('Failed to update clinic:', error)
    return fail(getErrorMessage(error))
  }
}


const CLINIC_MEMBERS_TTL_MS = 60_000
const clinicMembersCache = new Map<string, { at: number; members: ClinicMember[] }>()
const clinicMembersInflight = new Map<string, Promise<ServiceResult<{ members: ClinicMember[] }>>>()

function bustClinicMembers(clinicId: string): void {
  clinicMembersCache.delete(clinicId)
  clinicMembersInflight.delete(clinicId)
}

export async function listClinicMembers(
  clinicId: string
): Promise<ServiceResult<{ members: ClinicMember[] }>> {
  const cached = clinicMembersCache.get(clinicId)
  if (cached && Date.now() - cached.at < CLINIC_MEMBERS_TTL_MS) return succeed({ members: cached.members })
  const existing = clinicMembersInflight.get(clinicId)
  if (existing) return existing

  const p = (async (): Promise<ServiceResult<{ members: ClinicMember[] }>> => {
    try {
      const { data, error } = await supabase.rpc('supervisor_list_clinic_members', {
        p_clinic_id: clinicId,
      })

      if (error) return fail(error.message)
      const members = (data as ClinicMember[] | null) ?? []
      clinicMembersCache.set(clinicId, { at: Date.now(), members })
      return succeed({ members })
    } catch (error) {
      logger.error('Failed to list clinic members:', error)
      return fail(getErrorMessage(error))
    } finally {
      clinicMembersInflight.delete(clinicId)
    }
  })()
  clinicMembersInflight.set(clinicId, p)
  return p
}


export async function addClinicMember(
  clinicId: string,
  userId: string
): Promise<ServiceResult> {
  try {
    const { error } = await supabase.rpc('supervisor_add_member', {
      p_clinic_id: clinicId,
      p_user_id: userId,
    })

    if (error) return fail(error.message)
    bustClinicMembers(clinicId)
    return succeed()
  } catch (error) {
    logger.error('Failed to add clinic member:', error)
    return fail(getErrorMessage(error))
  }
}


export async function removeClinicMember(
  clinicId: string,
  userId: string
): Promise<ServiceResult> {
  try {
    const { error } = await supabase.rpc('supervisor_remove_member', {
      p_clinic_id: clinicId,
      p_user_id: userId,
    })

    if (error) return fail(error.message)
    bustClinicMembers(clinicId)
    return succeed()
  } catch (error) {
    logger.error('Failed to remove clinic member:', error)
    return fail(getErrorMessage(error))
  }
}


export interface UserLookupResult {
  found: boolean
  user_id?: string
  first_name?: string | null
  last_name?: string | null
  rank?: string | null
  credential?: string | null
  clinic_id?: string | null
}

export async function findUserByEmail(
  email: string
): Promise<ServiceResult<UserLookupResult>> {
  try {
    const { data, error } = await supabase.rpc('supervisor_find_user_by_email', {
      p_email: email,
    })

    if (error) return fail(error.message)
    return succeed(data as unknown as UserLookupResult)
  } catch (error) {
    logger.error('Failed to find user by email:', error)
    return fail(getErrorMessage(error))
  }
}


export async function createClinicUser(userData: {
  clinicId: string
  email: string
  tempPassword: string
  firstName: string
  lastName: string
  middleInitial?: string
  credential?: string
  component?: string
  rank?: string
  uic?: string
  roles?: ('medic' | 'supervisor' | 'provider')[]
}): Promise<ServiceResult<{ userId?: string }>> {
  try {
    const pwError = validatePasswordComplexity(userData.tempPassword)
    if (pwError) return fail(pwError)

    const { data, error } = await supabase.rpc('supervisor_create_user', {
      p_clinic_id: userData.clinicId,
      p_email: userData.email,
      p_temp_password: userData.tempPassword,
      p_first_name: userData.firstName,
      p_last_name: userData.lastName,
      p_middle_initial: userData.middleInitial || undefined,
      p_credential: userData.credential || undefined,
      p_component: userData.component || undefined,
      p_rank: userData.rank || undefined,
      p_uic: userData.uic || undefined,
      p_roles: userData.roles ?? ['medic'],
    })

    if (error) return fail(error.message)

    const validated = validateRpcResult<{ user_id: string; email: string; message: string }>(
      data, ['user_id'], 'supervisorCreateUser'
    )
    return succeed({ userId: validated.ok ? validated.data.user_id : undefined })
  } catch (error) {
    logger.error('Failed to create user:', error)
    return fail(getErrorMessage(error))
  }
}


export async function supervisorResetUserPassword(
  userId: string,
  newPassword: string,
): Promise<ServiceResult> {
  try {
    const pwError = validatePasswordComplexity(newPassword)
    if (pwError) return fail(pwError)

    const { error } = await supabase.rpc('supervisor_reset_password', {
      p_target_user_id: userId,
      p_new_password: newPassword,
    })

    if (error) return fail(error.message)
    return succeed()
  } catch (error) {
    logger.error('Failed to reset member password:', error)
    return fail(getErrorMessage(error))
  }
}


export async function supervisorUpdateUserEmail(
  userId: string,
  email: string,
): Promise<ServiceResult> {
  try {
    const trimmed = email.trim()
    if (!isValidEmail(trimmed)) return fail('Enter a valid email address.')

    const { error } = await supabase.rpc('supervisor_update_user_email', {
      p_target_user_id: userId,
      p_new_email: trimmed,
    })

    if (error) return fail(error.message)
    return succeed()
  } catch (error) {
    logger.error('Failed to update member email:', error)
    return fail(getErrorMessage(error))
  }
}


export async function disassociateClinic(
  clinicId: string,
  peerClinicId: string
): Promise<ServiceResult> {
  try {
    const { error } = await supabase.rpc('disassociate_clinic', {
      p_clinic_id: clinicId,
      p_peer_clinic_id: peerClinicId,
    })

    if (error) return fail(error.message)
    return succeed()
  } catch (error) {
    logger.error('Failed to disassociate clinic:', error)
    return fail(getErrorMessage(error))
  }
}


export async function getClinicEncryptionKey(
  clinicId: string
): Promise<string | null> {
  try {
    const { data } = await supabase
      .from('clinics')
      .select('encryption_key')
      .eq('id', clinicId)
      .single()
    return data?.encryption_key ?? null
  } catch {
    return null
  }
}


export interface ClinicDetails {
  name: string | null
  uics: string[]
  location: string | null
  location_id: string | null
  associatedClinicIds: string[]
}

const CLINIC_DETAILS_TTL_MS = 60_000
const clinicDetailsCache = new Map<string, { at: number; data: ClinicDetails }>()
const clinicDetailsInflight = new Map<string, Promise<ClinicDetails>>()

export function bustClinicDetails(clinicId: string): void {
  clinicDetailsCache.delete(clinicId)
  clinicDetailsInflight.delete(clinicId)
}

export async function getClinicDetails(
  clinicId: string
): Promise<ClinicDetails> {
  const cached = clinicDetailsCache.get(clinicId)
  if (cached && Date.now() - cached.at < CLINIC_DETAILS_TTL_MS) return cached.data
  const existing = clinicDetailsInflight.get(clinicId)
  if (existing) return existing

  const p = (async (): Promise<ClinicDetails> => {
    try {
      const { data } = await supabase
        .from('clinics')
        .select('name, uics, location, location_id, encryption_key, associated_clinic_ids')
        .eq('id', clinicId)
        .single()

      if (!data) return { name: null, uics: [], location: null, location_id: null, associatedClinicIds: [] }

      let location: string | null = data.location ?? null
      if (location && data.encryption_key) {
        try {
          location = await decryptWithRawKey(data.encryption_key, location)
        } catch {
          location = null
        }
      }

      const details: ClinicDetails = {
        name: data.name ?? null,
        uics: data.uics ?? [],
        location,
        location_id: (data as { location_id?: string | null }).location_id ?? null,
        associatedClinicIds: data.associated_clinic_ids ?? [],
      }
      clinicDetailsCache.set(clinicId, { at: Date.now(), data: details })
      return details
    } catch {
      return { name: null, uics: [], location: null, location_id: null, associatedClinicIds: [] }
    } finally {
      clinicDetailsInflight.delete(clinicId)
    }
  })()
  clinicDetailsInflight.set(clinicId, p)
  return p
}


export async function updateSupervisorClinicLocationId(
  clinicId: string,
  locationId: string | null,
): Promise<ServiceResult> {
  try {
    const { error } = await supabase.rpc('supervisor_update_clinic_location_id', {
      p_clinic_id: clinicId,
      p_location_id: rpcNullable(locationId),
    })
    if (error) return fail(error.message)
    bustClinicDetails(clinicId)
    return succeed()
  } catch (error) {
    logger.error('Failed to update clinic location:', error)
    return fail(getErrorMessage(error))
  }
}



export interface ColocatedClinic {
  clinicId: string
  name: string
  uics: string[]
  memberCount: number
}

export async function listColocatedClinics(
  clinicId: string,
): Promise<ServiceResult<{ clinics: ColocatedClinic[] }>> {
  try {
    const { data, error } = await supabase.rpc('supervisor_list_colocated_clinics', {
      p_clinic_id: clinicId,
    })
    if (error) return fail(error.message)
    const rows = (data ?? []) as {
      clinic_id: string
      name: string
      uics: string[] | null
      member_count: number | null
    }[]
    return succeed({
      clinics: rows.map((r) => ({
        clinicId: r.clinic_id,
        name: r.name,
        uics: r.uics ?? [],
        memberCount: r.member_count ?? 0,
      })),
    })
  } catch (error) {
    logger.error('Failed to list co-located clusters:', error)
    return fail(getErrorMessage(error))
  }
}



export async function updateSupervisorClinicCalendarColors(
  clinicId: string,
  colors: CategoryColorMap,
): Promise<ServiceResult> {
  try {
    const { error } = await supabase.rpc('supervisor_update_clinic_calendar_colors', {
      p_clinic_id: clinicId,
      p_colors: colors as Json,
    })
    if (error) return fail(error.message)
    return succeed()
  } catch (error) {
    logger.error('Failed to update clinic calendar colors:', error)
    return fail(getErrorMessage(error))
  }
}


export interface MemberProfileData {
  firstName: string | null
  lastName: string | null
  middleInitial: string | null
  credential: string | null
  component: string | null
  rank: string | null
  uic: string | null
  roles: string[]
  email?: string | null
  homeClinicId?: string | null
  homeClinicName?: string | null
}

export async function getMemberProfile(
  userId: string
): Promise<ServiceResult<MemberProfileData>> {
  try {
    const { data, error } = await supabase.rpc('supervisor_get_member_profile', {
      p_user_id: userId,
    })

    if (error) return fail(error.message)
    if (!data) return fail('Profile not found')

    const row = data as {
      first_name: string | null
      last_name: string | null
      middle_initial: string | null
      credential: string | null
      component: string | null
      rank: string | null
      uic: string | null
      roles: string[] | null
      email?: string | null
      home_clinic_id?: string | null
      home_clinic_name?: string | null
    }

    return succeed({
      firstName: row.first_name,
      lastName: row.last_name,
      middleInitial: row.middle_initial,
      credential: row.credential,
      component: row.component,
      rank: row.rank,
      uic: row.uic,
      roles: row.roles ?? ['medic'],
      email: row.email ?? null,
      homeClinicId: row.home_clinic_id ?? null,
      homeClinicName: row.home_clinic_name ?? null,
    })
  } catch (error) {
    logger.error('Failed to get member profile:', error)
    return fail(getErrorMessage(error))
  }
}


export async function updateMemberProfile(
  userId: string,
  profileData: {
    firstName?: string
    lastName?: string
    middleInitial?: string
    credential?: string
    component?: string
    rank?: string
    uic?: string
  }
): Promise<ServiceResult> {
  try {
    const { error } = await supabase.rpc('update_user_profile', {
      p_target_user_id: userId,
      p_as_role: 'supervisor',
      p_first_name: profileData.firstName || undefined,
      p_last_name: profileData.lastName || undefined,
      p_middle_initial: profileData.middleInitial ?? undefined,
      p_credential: profileData.credential ?? undefined,
      p_component: profileData.component ?? undefined,
      p_rank: profileData.rank ?? undefined,
      p_uic: profileData.uic || undefined,
    })

    if (error) return fail(error.message)
    return succeed()
  } catch (error) {
    logger.error('Failed to update member profile:', error)
    return fail(getErrorMessage(error))
  }
}

export async function setMemberRoles(
  userId: string,
  roles: ('medic' | 'supervisor' | 'provider')[]
): Promise<ServiceResult> {
  try {
    const { error } = await supabase.rpc('set_user_roles', {
      target_user_id: userId,
      new_roles: roles,
    })

    if (error) return fail(error.message)
    return succeed()
  } catch (error) {
    logger.error('Failed to set member roles:', error)
    return fail(getErrorMessage(error))
  }
}


export async function loanSoldierToClinic(
  userId: string,
  targetClinicCode: string,
): Promise<ServiceResult> {
  try {
    const { error } = await supabase.rpc('supervisor_loan_user', {
      p_user_id: userId,
      p_target_clinic_code: targetClinicCode.toUpperCase().trim(),
    })
    if (error) return fail(error.message)
    return succeed()
  } catch (error) {
    logger.error('Failed to loan soldier:', error)
    return fail(getErrorMessage(error))
  }
}

export async function loanSoldierToAssociatedClinic(
  userId: string,
  targetClinicId: string,
): Promise<ServiceResult> {
  try {
    const { error } = await supabase.rpc('supervisor_loan_user_to_clinic', {
      p_user_id: userId,
      p_target_clinic_id: targetClinicId,
    })
    if (error) return fail(error.message)
    return succeed()
  } catch (error) {
    logger.error('Failed to loan soldier (associated):', error)
    return fail(getErrorMessage(error))
  }
}

export async function transferSoldierToClinic(
  userId: string,
  targetClinicCode: string,
): Promise<ServiceResult> {
  try {
    const { error } = await supabase.rpc('supervisor_transfer_user', {
      p_user_id: userId,
      p_target_clinic_code: targetClinicCode.toUpperCase().trim(),
    })
    if (error) return fail(error.message)
    return succeed()
  } catch (error) {
    logger.error('Failed to transfer soldier:', error)
    return fail(getErrorMessage(error))
  }
}

export async function endLoanFromClinic(
  userId: string,
  clinicId: string,
): Promise<ServiceResult> {
  try {
    const { error } = await supabase.rpc('supervisor_end_loan_user', {
      p_user_id: userId,
      p_clinic_id: clinicId,
    })
    if (error) return fail(error.message)
    return succeed()
  } catch (error) {
    logger.error('Failed to end loan:', error)
    return fail(getErrorMessage(error))
  }
}

export async function endAllLoans(
  userId: string,
): Promise<ServiceResult> {
  try {
    const { error } = await supabase.rpc('supervisor_end_all_loans_user', {
      p_user_id: userId,
    })
    if (error) return fail(error.message)
    return succeed()
  } catch (error) {
    logger.error('Failed to end all loans:', error)
    return fail(getErrorMessage(error))
  }
}

export async function removeSoldierFromClinic(
  userId: string,
): Promise<ServiceResult> {
  try {
    const { error } = await supabase.rpc('supervisor_remove_user', {
      p_user_id: userId,
    })
    if (error) return fail(error.message)
    return succeed()
  } catch (error) {
    logger.error('Failed to remove soldier:', error)
    return fail(getErrorMessage(error))
  }
}


export interface ClinicNoteContent {
  textExpanders: TextExpander[]
  planOrderTags: PlanOrderTags | null
  planInstructionTags: string[]
  planOrderSets: PlanOrderSet[]
  clinicName?: string
}

export async function getClinicNoteContent(
  clinicId: string
): Promise<ServiceResult<ClinicNoteContent>> {
  try {
    const { data, error } = await supabase
      .from('clinics')
      .select('name, text_expanders, plan_order_tags, plan_instruction_tags, plan_order_sets')
      .eq('id', clinicId)
      .single()

    if (error) return fail(error.message)

    return succeed({
      textExpanders: (data?.text_expanders as TextExpander[] | null) ?? [],
      planOrderTags: (data?.plan_order_tags as PlanOrderTags | null) ?? null,
      planInstructionTags: (data?.plan_instruction_tags as string[] | null) ?? [],
      planOrderSets: (data?.plan_order_sets as PlanOrderSet[] | null) ?? [],
      clinicName: (data?.name as string | null) ?? undefined,
    })
  } catch (error) {
    logger.error('Failed to get clinic note content:', error)
    return fail(getErrorMessage(error))
  }
}


export async function updateClinicNoteContent(
  clinicId: string,
  content: Partial<ClinicNoteContent>
): Promise<ServiceResult> {
  try {
    const { error } = await supabase.rpc('supervisor_update_clinic_note_content', {
      p_clinic_id: clinicId,
      p_text_expanders: asJson(content.textExpanders ?? null),
      p_plan_order_tags: asJson(content.planOrderTags ?? null),
      p_plan_instruction_tags: asJson(content.planInstructionTags ?? null),
      p_plan_order_sets: asJson(content.planOrderSets ?? null),
    })

    if (error) return fail(error.message)
    return succeed()
  } catch (error) {
    logger.error('Failed to update clinic note content:', error)
    return fail(getErrorMessage(error))
  }
}
