
import { supabase } from './supabase'
import { terminateUserProperty } from './propertyService'
import { useAuthStore } from '../stores/useAuthStore'
import { useInvalidationStore } from '../stores/useInvalidationStore'
import type { AccountRequest } from './accountRequestService'
import type { AvatarBlob } from '../Types/SupervisorTestTypes'
import { createLogger } from '../Utilities/Logger'
import {
  generateClinicKeyBase64,
  encryptWithRawKey,
  decryptWithRawKey,
  encryptClinicField,
} from './cryptoService'
import { provisionClinicVaultAsAdmin } from './signal/clinicVaultDevice'
import { validatePasswordComplexity } from './constants'
import { getErrorMessage } from '../Utilities/errorUtils'
import { succeed, fail, rpcNullable, type ServiceResult } from './result'
import { classifySupabaseError, ErrorCode } from './errorCodes'
import { validateRpcResult, validateRpcArray } from './validators'
import {
  deltaRead,
  revalidateDeltaCache,
  invalidateDeltaCache,
  localStorageBase,
  type DeltaCacheConfig,
} from './deltaCache'
import { getAdminCache, putAdminCache, clearAdminCache } from './offlineDb'

const logger = createLogger('AdminService')

const ADMIN_CACHE_TTL_MS = 5 * 60 * 1000

export interface AdminUser {
  id: string
  email: string
  first_name: string | null
  last_name: string | null
  middle_initial: string | null
  credential: string | null
  component: string | null
  rank: string | null
  uic: string | null
  roles: string[]
  clinic_id: string | null
  clinic_name: string | null
  sub_cluster_id: string | null
  surrogate_clinic_id: string | null
  surrogate_clinic_name: string | null
  created_at: string
  last_active_at: string | null
  avatar_id: string | null
  avatar_blob?: AvatarBlob | null
  avatar_ref?: AvatarBlob | null
  supervisor_created: boolean
}

export async function isDevUser(): Promise<boolean> {
  try {
    const user = useAuthStore.getState().user
    if (!user) return false

    const { data: profile } = await supabase
      .from('profiles')
      .select('roles')
      .eq('id', user.id)
      .single()

    return profile?.roles?.includes('dev') ?? false
  } catch {
    return false
  }
}

let accountRequestsCache: { gen: number; byStatus: Map<string, Promise<AccountRequest[]>> } | null = null

export async function getAllAccountRequests(
  status?: 'pending' | 'approved'
): Promise<AccountRequest[]> {
  const gen = useInvalidationStore.getState().generations.requests
  const key = status ?? '__all__'
  if (!accountRequestsCache || accountRequestsCache.gen !== gen) {
    accountRequestsCache = { gen, byStatus: new Map() }
  }
  const cached = accountRequestsCache.byStatus.get(key)
  if (cached) return cached

  const promise = fetchAccountRequests(status, gen, key)
  accountRequestsCache.byStatus.set(key, promise)
  return promise
}

async function fetchAccountRequests(
  status: 'pending' | 'approved' | undefined,
  gen: number,
  key: string,
): Promise<AccountRequest[]> {
  try {
    let query = supabase
      .from('account_requests')
      .select('id, email, first_name, last_name, middle_initial, credential, rank, component, uic, status, request_type, status_check_token, user_id, requested_at, reviewed_at, notes')
      .order('requested_at', { ascending: false })

    query = status ? query.eq('status', status) : query.neq('status', 'approved')

    const { data, error } = await query

    if (error) throw error

    return (data || []).map((row) => ({
      id: row.id,
      email: row.email,
      first_name: row.first_name,
      last_name: row.last_name,
      middle_initial: row.middle_initial,
      credential: row.credential,
      rank: row.rank,
      component: row.component,
      uic: row.uic,
      status: row.status as AccountRequest['status'],
      request_type: (row.request_type || 'new_account') as AccountRequest['request_type'],
      status_check_token: row.status_check_token || null,
      user_id: row.user_id,
      requested_at: row.requested_at,
      reviewed_at: row.reviewed_at,
      notes: row.notes,
    }))
  } catch (error) {
    logger.error('Failed to get account requests:', error)
    if (accountRequestsCache?.gen === gen) accountRequestsCache.byStatus.delete(key)
    return []
  }
}

export async function approveAccountRequest(
  requestId: string,
): Promise<ServiceResult<{ userId: string; email: string; firstName: string; lastName: string }>> {
  try {
    const currentUser = useAuthStore.getState().user
    if (!currentUser) return fail('Not authenticated')

    const { data, error: approveError } = await supabase.rpc('approve_account_request', {
      request_id: requestId,
      admin_user_id: currentUser.id,
    })

    if (approveError) {
      const code = classifySupabaseError(approveError)
      if (code === ErrorCode.RATE_LIMITED) {
        return fail('Rate limited. Please try again later.')
      }
      return fail(approveError.message)
    }

    const validated = validateRpcResult<{
      user_id: string
      email: string
      first_name: string
      last_name: string
      message: string
    }>(data, ['user_id'], 'approveAccountRequest')

    if (!validated.ok) {
      return fail(validated.error ?? 'Approval succeeded but returned unexpected data')
    }

    void bustUserCache()

    return succeed({
      userId: validated.data.user_id,
      email: validated.data.email,
      firstName: validated.data.first_name,
      lastName: validated.data.last_name,
    })
  } catch (error) {
    logger.error('Failed to approve request:', error)
    return fail(getErrorMessage(error))
  }
}

export async function sendApprovalEmail(
  email: string,
  intro?: { text: string; rank?: string; lastName?: string },
): Promise<ServiceResult> {
  try {
    const { error } = await supabase.functions.invoke('send-auth-email', {
      body: {
        kind: 'magiclink',
        email,
        ...(intro?.text.trim() ? { intro: intro.text, rank: intro.rank, lastName: intro.lastName } : {}),
      },
    })
    if (error) {
      logger.warn('Approval notification email failed:', error)
      return fail(error.message)
    }
    return succeed()
  } catch (error) {
    logger.warn('Approval notification email failed:', error)
    return fail(getErrorMessage(error))
  }
}

export async function deleteAccountRequest(
  requestId: string
): Promise<ServiceResult> {
  try {
    const { error } = await supabase
      .from('account_requests')
      .delete()
      .eq('id', requestId)

    if (error) return fail(error.message)
    return succeed()
  } catch (error) {
    logger.error('Failed to delete account request:', error)
    return fail(getErrorMessage(error))
  }
}

export async function getUserRoles(userId: string): Promise<string[]> {
  try {
    const { data } = await supabase
      .from('profiles')
      .select('roles')
      .eq('id', userId)
      .single()

    return data?.roles || []
  } catch {
    return []
  }
}

export async function setUserRoles(
  userId: string,
  roles: ('medic' | 'supervisor' | 'dev' | 'provider')[]
): Promise<ServiceResult> {
  try {
    const { error } = await supabase.rpc('set_user_roles', {
      target_user_id: userId,
      new_roles: roles,
    })

    if (error) return fail(error.message)
    void bustUserCache()
    return succeed()
  } catch (error) {
    return fail(getErrorMessage(error))
  }
}

export async function addUserRole(
  userId: string,
  role: 'medic' | 'supervisor' | 'dev' | 'provider'
): Promise<ServiceResult> {
  try {
    const currentRoles = await getUserRoles(userId)

    if (currentRoles.includes(role)) return succeed()

    const newRoles = [...currentRoles, role] as ('medic' | 'supervisor' | 'dev' | 'provider')[]

    const { error } = await supabase.rpc('set_user_roles', {
      target_user_id: userId,
      new_roles: newRoles,
    })

    if (error) return fail(error.message)
    void bustUserCache()
    return succeed()
  } catch (error) {
    return fail(getErrorMessage(error))
  }
}

export async function removeUserRole(
  userId: string,
  role: 'medic' | 'supervisor' | 'dev' | 'provider'
): Promise<ServiceResult> {
  try {
    const currentRoles = await getUserRoles(userId)
    const newRoles = currentRoles.filter(r => r !== role) as ('medic' | 'supervisor' | 'dev' | 'provider')[]

    if (newRoles.length === currentRoles.length) return succeed()

    const { error } = await supabase.rpc('set_user_roles', {
      target_user_id: userId,
      new_roles: newRoles,
    })

    if (error) return fail(error.message)
    void bustUserCache()
    return succeed()
  } catch (error) {
    return fail(getErrorMessage(error))
  }
}

interface AdminUserDelta extends AdminUser {
  updated_at: string
}

const USER_CACHE_KEY = 'user:all:v2'

const userCacheCfg: DeltaCacheConfig<AdminUser, AdminUserDelta> = {
  key: USER_CACHE_KEY,
  loadBase: async (key) => {
    const e = await getAdminCache(key)
    if (!e) return null
    return { rows: e.rows as AdminUser[], hwm: e.hwm, stale: Date.now() - e.ts > ADMIN_CACHE_TTL_MS }
  },
  saveBase: (key, rows, hwm) => putAdminCache(key, rows, hwm),
  fetchDelta: async (since) => {
    const { data, error } = await supabase.rpc(
      'admin_list_users',
      (since ? { p_since: since } : {}) as never,
    )
    if (error) throw error
    const validated = validateRpcArray<AdminUserDelta>(data, ['id', 'email'], 'listAllUsers')
    if (!validated.ok) {
      logger.error('listAllUsers validation failed:', validated.error)
      throw new Error(validated.error ?? 'listAllUsers validation failed')
    }
    return validated.data.map(u => ({
      ...u,
      supervisor_created: u.supervisor_created ?? false,
      surrogate_clinic_id: u.surrogate_clinic_id ?? null,
      surrogate_clinic_name: u.surrogate_clinic_name ?? null,
    }))
  },
  toRow: ({ updated_at, ...row }) => row,
  memTtlMs: ADMIN_CACHE_TTL_MS,
  onRevalidated: () => useInvalidationStore.getState().invalidate('users'),
}

export function bustUserCache(opts?: { wipe?: boolean }): Promise<unknown> {
  if (opts?.wipe) {
    invalidateDeltaCache(USER_CACHE_KEY)
    return clearAdminCache(USER_CACHE_KEY)
  }
  return revalidateDeltaCache(userCacheCfg)
}

function compareAdminUsers(a: AdminUser, b: AdminUser): number {
  const cmp = (x: string | null, y: string | null) => {
    const xe = x == null || x === ''
    const ye = y == null || y === ''
    if (xe || ye) return xe === ye ? 0 : xe ? 1 : -1
    return x.toLowerCase().localeCompare(y.toLowerCase())
  }
  const ln = cmp(a.last_name, b.last_name)
  return ln !== 0 ? ln : cmp(a.first_name, b.first_name)
}

export async function listAllUsers(): Promise<AdminUser[]> {
  const rows = await deltaRead(userCacheCfg)
  return [...rows].sort(compareAdminUsers)
}

export async function createUser(userData: {
  email: string
  tempPassword: string
  firstName: string
  lastName: string
  middleInitial?: string
  credential?: string
  component?: string
  rank?: string
  uic?: string
  roles?: ('medic' | 'supervisor' | 'dev' | 'provider')[]
}): Promise<ServiceResult<{ userId?: string }>> {
  try {
    const currentUser = useAuthStore.getState().user
    if (!currentUser) return fail('Not authenticated')

    const createPwError = validatePasswordComplexity(userData.tempPassword)
    if (createPwError) return fail(createPwError)

    const { data, error } = await supabase.rpc('admin_create_user', {
      p_email: userData.email,
      p_temp_password: userData.tempPassword,
      p_first_name: userData.firstName,
      p_last_name: userData.lastName,
      p_middle_initial: userData.middleInitial || undefined,
      p_credential: userData.credential || undefined,
      p_component: userData.component || undefined,
      p_rank: userData.rank || undefined,
      p_uic: userData.uic || undefined,
      p_roles: userData.roles as ('medic' | 'supervisor' | 'dev' | 'provider')[] | undefined,
    })

    if (error) return fail(error.message)

    const validated = validateRpcResult<{ user_id: string; email: string; message: string }>(
      data, ['user_id'], 'createUser'
    )
    void bustUserCache()
    return succeed({ userId: validated.ok ? validated.data.user_id : undefined })
  } catch (error) {
    logger.error('Failed to create user:', error)
    return fail(getErrorMessage(error))
  }
}

export async function resetUserPassword(
  userId: string,
  newPassword: string
): Promise<ServiceResult> {
  try {
    const currentUser = useAuthStore.getState().user
    if (!currentUser) return fail('Not authenticated')

    const resetPwError = validatePasswordComplexity(newPassword)
    if (resetPwError) return fail(resetPwError)

    const { error } = await supabase.rpc('admin_reset_password', {
      p_target_user_id: userId,
      p_new_password: newPassword,
    })

    if (error) return fail(error.message)
    return succeed()
  } catch (error) {
    logger.error('Failed to reset password:', error)
    return fail(getErrorMessage(error))
  }
}

export async function deleteUser(
  userId: string
): Promise<ServiceResult> {
  try {
    const currentUser = useAuthStore.getState().user
    if (!currentUser) return fail('Not authenticated')

    if (currentUser.id === userId) return fail('Cannot delete your own account')

    await terminateUserProperty(userId, currentUser.id)

    const { error } = await supabase.rpc('admin_delete_user', {
      p_target_user_id: userId,
    })

    if (error) return fail(error.message)
    await bustUserCache({ wipe: true })
    return succeed()
  } catch (error) {
    logger.error('Failed to delete user:', error)
    return fail(getErrorMessage(error))
  }
}

export async function forceLogoutUser(
  userId: string
): Promise<ServiceResult<{ sessionsDeleted?: number; devicesDeleted?: number; bundlesDeleted?: number }>> {
  try {
    const currentUser = useAuthStore.getState().user
    if (!currentUser) return fail('Not authenticated')

    const { data, error } = await supabase.rpc('admin_force_logout', {
      p_target_user_id: userId,
    })

    if (error) return fail(error.message)

    const result = data as { sessions_deleted?: number; devices_deleted?: number; bundles_deleted?: number } | null
    return succeed({
      sessionsDeleted: result?.sessions_deleted ?? 0,
      devicesDeleted: result?.devices_deleted ?? 0,
      bundlesDeleted: result?.bundles_deleted ?? 0,
    })
  } catch (error) {
    logger.error('Failed to force logout user:', error)
    return fail(getErrorMessage(error))
  }
}

export interface AdminClinic {
  id: string
  name: string
  uics: string[]
  child_clinic_ids: string[]
  associated_clinic_ids: string[]
  location: string | null
  location_id: string | null
  parent_clinic_id: string | null
}

export interface AdminLocation {
  id: string
  country_code: string
  subdivision: string | null
  installation: string
  sub_area: string | null
  display_name: string
  timezone: string
  command: string | null
  lat: number | null
  lon: number | null
  parent_id: string | null
}

const LOCATION_COLUMNS = 'id, country_code, subdivision, installation, sub_area, display_name, timezone, command, lat, lon, parent_id'

const LOCATIONS_TTL_MS = ADMIN_CACHE_TTL_MS

interface LocationDeltaRow extends AdminLocation { archived_at: string | null; updated_at: string }

async function fetchLocationsDelta(since: string | null): Promise<LocationDeltaRow[]> {
  let q = supabase.from('locations').select(`${LOCATION_COLUMNS}, archived_at, updated_at`).order('updated_at')
  q = since ? q.gt('updated_at', since) : q.is('archived_at', null)
  const { data, error } = await q
  if (error) throw error
  return (data || []) as LocationDeltaRow[]
}

const LOCATION_CACHE_KEY = 'location:all'
const locationsPersistence = localStorageBase<AdminLocation>('adtmc_locations_v3', LOCATIONS_TTL_MS)
const locationCacheCfg: DeltaCacheConfig<AdminLocation, LocationDeltaRow> = {
  key: LOCATION_CACHE_KEY,
  loadBase: locationsPersistence.loadBase,
  saveBase: locationsPersistence.saveBase,
  fetchDelta: fetchLocationsDelta,
  toRow: ({ archived_at, updated_at, ...row }) => row,
  memTtlMs: ADMIN_CACHE_TTL_MS,
  onRevalidated: () => useInvalidationStore.getState().invalidate('locations'),
}

function commitLocationsMutation(): Promise<AdminLocation[]> {
  return revalidateDeltaCache(locationCacheCfg)
}

export async function listLocations(): Promise<AdminLocation[]> {
  return deltaRead(locationCacheCfg)
}

export async function createLocation(data: {
  country_code: string
  subdivision?: string | null
  installation: string
  sub_area?: string | null
  display_name: string
  timezone?: string
  command?: string | null
  lat?: number | null
  lon?: number | null
  parent_id?: string | null
}): Promise<ServiceResult<{ id: string }>> {
  try {
    const tz = data.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
    const { data: result, error } = await supabase
      .from('locations')
      .insert({
        country_code: data.country_code,
        subdivision: data.subdivision ?? null,
        installation: data.installation,
        sub_area: data.sub_area ?? null,
        display_name: data.display_name,
        timezone: tz,
        command: data.command ?? null,
        lat: data.lat ?? null,
        lon: data.lon ?? null,
        parent_id: data.parent_id ?? null,
      })
      .select('id')
      .single()
    if (error) return fail(error.message)
    await commitLocationsMutation()
    return succeed({ id: result.id })
  } catch (error) {
    logger.error('Failed to create location:', error)
    return fail(getErrorMessage(error))
  }
}

export async function updateLocation(
  id: string,
  updates: {
    country_code?: string
    subdivision?: string | null
    installation?: string
    sub_area?: string | null
    display_name?: string
    timezone?: string
    command?: string | null
    lat?: number | null
    lon?: number | null
    parent_id?: string | null
  }
): Promise<ServiceResult> {
  try {
    const { error } = await supabase
      .from('locations')
      .update(updates)
      .eq('id', id)
    if (error) return fail(error.message)
    await commitLocationsMutation()
    return succeed()
  } catch (error) {
    logger.error('Failed to update location:', error)
    return fail(getErrorMessage(error))
  }
}

export async function archiveLocation(id: string): Promise<ServiceResult> {
  try {
    const { error } = await supabase
      .from('locations')
      .update({ archived_at: new Date().toISOString() })
      .eq('id', id)
    if (error) return fail(error.message)
    await commitLocationsMutation()
    return succeed()
  } catch (error) {
    logger.error('Failed to archive location:', error)
    return fail(getErrorMessage(error))
  }
}

const locationDecryptCache = new Map<string, string | null>()

interface ClinicDeltaRow extends AdminClinic {
  updated_at: string
}

const CLINIC_CACHE_KEY = 'clinic:all'
const clinicBase = localStorageBase<AdminClinic>('beacon.admincache', ADMIN_CACHE_TTL_MS)

const clinicCacheCfg: DeltaCacheConfig<AdminClinic, ClinicDeltaRow> = {
  key: CLINIC_CACHE_KEY,
  loadBase: clinicBase.loadBase,
  saveBase: clinicBase.saveBase,
  fetchDelta: async (since) => {
    let q = supabase
      .from('clinics')
      .select('id, name, uics, child_clinic_ids, associated_clinic_ids, location, location_id, parent_clinic_id, encryption_key, updated_at')
      .order('updated_at')
    if (since) q = q.gt('updated_at', since)
    const { data, error } = await q
    if (error) throw error

    return Promise.all(
      (data || []).map(async (row) => {
        let location: string | null = row.location
        if (row.encryption_key && row.location) {
          const cacheKey = `${row.id}:${row.encryption_key}:${row.location}`
          const cached = locationDecryptCache.get(cacheKey)
          if (cached !== undefined) {
            location = cached
          } else {
            location = await decryptWithRawKey(row.encryption_key, row.location)
            locationDecryptCache.set(cacheKey, location)
          }
        }
        return {
          id: row.id,
          name: row.name,
          uics: row.uics || [],
          child_clinic_ids: row.child_clinic_ids || [],
          associated_clinic_ids: row.associated_clinic_ids || [],
          location,
          location_id: row.location_id ?? null,
          parent_clinic_id: row.parent_clinic_id ?? null,
          updated_at: row.updated_at as string,
        }
      })
    )
  },
  toRow: ({ updated_at, ...row }) => row,
  memTtlMs: ADMIN_CACHE_TTL_MS,
  onRevalidated: () => useInvalidationStore.getState().invalidate('clinics'),
}

export function bustClinicCache(opts?: { wipe?: boolean }): Promise<unknown> {
  if (opts?.wipe) {
    invalidateDeltaCache(CLINIC_CACHE_KEY)
    clinicBase.clearBase(CLINIC_CACHE_KEY)
    return Promise.resolve()
  }
  return revalidateDeltaCache(clinicCacheCfg)
}

export async function listClinics(): Promise<AdminClinic[]> {
  const rows = await deltaRead(clinicCacheCfg)
  return [...rows].sort((a, b) => a.name.localeCompare(b.name))
}

export async function createClinic(data: {
  name: string
  location?: string
  location_id?: string | null
  uics?: string[]
  child_clinic_ids?: string[]
  associated_clinic_ids?: string[]
  parent_clinic_id?: string | null
}): Promise<ServiceResult<{ id?: string; warnings?: string[] }>> {
  try {
    const rawKey = generateClinicKeyBase64()
    const encryptedLocation = data.location
      ? await encryptWithRawKey(rawKey, data.location)
      : null

    const seedAssociated = new Set(data.associated_clinic_ids || [])
    if (data.parent_clinic_id) seedAssociated.add(data.parent_clinic_id)
    if (data.location_id) {
      const { data: sameLocation, error: locError } = await supabase
        .from('clinics')
        .select('id')
        .eq('location_id', data.location_id)
      if (locError) {
        logger.error('Failed to query same-location clinics for auto-association:', locError.message)
      } else {
        for (const row of sameLocation || []) seedAssociated.add(row.id)
      }
    }
    const initialAssociated = [...seedAssociated]

    const { data: result, error } = await supabase
      .from('clinics')
      .insert({
        name: data.name,
        location: encryptedLocation,
        location_id: data.location_id ?? null,
        uics: data.uics || [],
        child_clinic_ids: data.child_clinic_ids || [],
        associated_clinic_ids: initialAssociated,
        parent_clinic_id: data.parent_clinic_id ?? null,
        encryption_key: rawKey,
        vault_chain_key: rawKey,
        vault_iteration: 0,
      })
      .select('id')
      .single()

    if (error) return fail(error.message)

    const newId = result.id
    const warnings: string[] = []

    if (newId) {
      const vaultResult = await provisionClinicVaultAsAdmin(newId, rawKey)
      if (!vaultResult.ok) {
        logger.error('Clinic created but vault provisioning failed:', vaultResult.error)
        warnings.push('Vault provisioning failed — messaging for this clinic may not work until retried')
      }
    }

    if (newId && initialAssociated.length > 0) {
      const syncFailures = await syncAssociatedClinics(newId, [], initialAssociated)
      if (syncFailures.length > 0) {
        warnings.push(`Peer clinic sync failed for ${syncFailures.length} clinic(s)`)
      }
    }

    await bustClinicCache()

    return succeed({ id: newId, warnings: warnings.length > 0 ? warnings : undefined })
  } catch (error) {
    logger.error('Failed to create clinic:', error)
    return fail(getErrorMessage(error))
  }
}

export async function clinicHasVault(clinicId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('vault_device_keys')
    .select('user_id')
    .eq('user_id', clinicId)
    .maybeSingle()
  if (error) {
    logger.error('clinicHasVault check failed:', error.message)
    return true
  }
  return !!data
}

export async function rescueClinicVault(
  clinicId: string,
): Promise<ServiceResult> {
  try {
    const { data: row, error } = await supabase
      .from('clinics')
      .select('encryption_key')
      .eq('id', clinicId)
      .single()
    if (error || !row?.encryption_key) {
      return fail(error?.message || 'Clinic encryption key not found')
    }
    const result = await provisionClinicVaultAsAdmin(clinicId, row.encryption_key)
    if (!result.ok) return fail(result.error)
    return succeed()
  } catch (error) {
    logger.error('rescueClinicVault failed:', error)
    return fail(getErrorMessage(error))
  }
}

export async function rescueClinicAssociationsByLocation(
  locationId: string,
): Promise<ServiceResult<{ touched: number }>> {
  try {
    const { data, error } = await supabase.rpc('admin_rescue_clinic_associations_by_location', {
      p_location_id: locationId,
    })
    if (error) return fail(error.message)
    return succeed({ touched: (data as number | null) ?? 0 })
  } catch (error) {
    logger.error('rescueClinicAssociationsByLocation failed:', error)
    return fail(getErrorMessage(error))
  }
}

async function syncAssociatedClinics(clinicId: string, removed: string[], added: string[]): Promise<string[]> {
  const failures: string[] = []

  for (const peerId of removed) {
    const { error } = await supabase.rpc('disassociate_clinic', {
      p_clinic_id: clinicId,
      p_peer_clinic_id: peerId,
    })
    if (error) {
      logger.error(`disassociate_clinic failed for peer ${peerId}:`, error.message)
      failures.push(peerId)
    }
  }

  for (const peerId of added) {
    const { data: peer, error: fetchError } = await supabase
      .from('clinics')
      .select('associated_clinic_ids')
      .eq('id', peerId)
      .single()
    if (fetchError || !peer) {
      logger.error(`peer clinic ${peerId} fetch failed:`, fetchError?.message)
      failures.push(peerId)
      continue
    }
    const existing: string[] = peer.associated_clinic_ids || []
    if (!existing.includes(clinicId)) {
      const { error: updateError } = await supabase
        .from('clinics')
        .update({ associated_clinic_ids: [...existing, clinicId] })
        .eq('id', peerId)
      if (updateError) {
        logger.error(`peer clinic ${peerId} update failed:`, updateError.message)
        failures.push(peerId)
      }
    }
  }

  return failures
}

export async function updateClinic(
  id: string,
  updates: {
    name?: string
    location?: string | null
    location_id?: string | null
    uics?: string[]
    child_clinic_ids?: string[]
    associated_clinic_ids?: string[]
    parent_clinic_id?: string | null
  }
): Promise<ServiceResult<{ warnings?: string[] }>> {
  try {
    const payload: Record<string, unknown> = { ...updates }
    if (updates.location !== undefined && updates.location !== null) {
      payload.location = await encryptClinicField(id, updates.location)
    }

    const warnings: string[] = []

    if (updates.associated_clinic_ids !== undefined) {
      const { data: current } = await supabase
        .from('clinics')
        .select('associated_clinic_ids')
        .eq('id', id)
        .single()
      const oldIds: string[] = current?.associated_clinic_ids || []
      const newIds = updates.associated_clinic_ids
      const added = newIds.filter(cid => !oldIds.includes(cid))
      const removed = oldIds.filter(cid => !newIds.includes(cid))
      const syncFailures = await syncAssociatedClinics(id, removed, added)
      if (syncFailures.length > 0) {
        warnings.push(`Peer clinic sync failed for ${syncFailures.length} clinic(s)`)
      }
    }

    const { error } = await supabase
      .from('clinics')
      .update(payload)
      .eq('id', id)

    if (error) return fail(error.message)
    await bustClinicCache()
    return succeed({ warnings: warnings.length > 0 ? warnings : undefined })
  } catch (error) {
    logger.error('Failed to update clinic:', error)
    return fail(getErrorMessage(error))
  }
}

export async function deleteClinic(
  id: string
): Promise<ServiceResult> {
  try {
    const { error } = await supabase
      .from('clinics')
      .delete()
      .eq('id', id)

    if (error) return fail(error.message)
    await bustClinicCache({ wipe: true })
    return succeed()
  } catch (error) {
    logger.error('Failed to delete clinic:', error)
    return fail(getErrorMessage(error))
  }
}

export async function setUserClinic(
  userId: string,
  clinicId: string | null
): Promise<ServiceResult> {
  try {
    const currentUser = useAuthStore.getState().user
    if (!currentUser) return fail('Not authenticated')

    const { error } = await supabase.rpc('admin_set_clinic', {
      p_target_user_id: userId,
      p_clinic_id: rpcNullable(clinicId),
    })

    if (error) return fail(error.message)
    void bustUserCache()
    return succeed()
  } catch (error) {
    logger.error('Failed to set user clinic:', error)
    return fail(getErrorMessage(error))
  }
}

export async function setUserLoans(
  userId: string,
  clinicIds: string[],
): Promise<ServiceResult> {
  try {
    const { error } = await supabase.rpc('admin_set_user_loans', {
      p_user_id: userId,
      p_clinic_ids: clinicIds,
    })
    if (error) return fail(error.message)
    return succeed()
  } catch (error) {
    logger.error('Failed to set user loans:', error)
    return fail(getErrorMessage(error))
  }
}

export async function listClinicLoans(
  clinicId: string,
): Promise<{ inUserIds: string[]; outMap: Map<string, string[]> }> {
  try {
    const { data, error } = await supabase.rpc('admin_list_clinic_loans', {
      p_clinic_id: clinicId,
    })
    if (error) {
      logger.error('listClinicLoans failed:', error.message)
      return { inUserIds: [], outMap: new Map() }
    }
    const rows = (data ?? []) as { user_id: string; clinic_id: string; direction: 'in' | 'out' }[]
    const inUserIds: string[] = []
    const outMap = new Map<string, string[]>()
    for (const r of rows) {
      if (r.direction === 'in') {
        inUserIds.push(r.user_id)
      } else {
        const arr = outMap.get(r.user_id) ?? []
        arr.push(r.clinic_id)
        outMap.set(r.user_id, arr)
      }
    }
    return { inUserIds, outMap }
  } catch (error) {
    logger.error('listClinicLoans threw:', error)
    return { inUserIds: [], outMap: new Map() }
  }
}

export async function listUserLoans(userId: string): Promise<string[]> {
  try {
    const { data, error } = await supabase.rpc('admin_list_user_loans', {
      p_user_id: userId,
    })
    if (error) {
      logger.error('listUserLoans failed:', error.message)
      return []
    }
    return ((data ?? []) as { clinic_id: string }[]).map(r => r.clinic_id)
  } catch (error) {
    logger.error('listUserLoans threw:', error)
    return []
  }
}

export async function updateUserProfile(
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
    const currentUser = useAuthStore.getState().user
    if (!currentUser) return fail('Not authenticated')

    const { error } = await supabase.rpc('update_user_profile', {
      p_target_user_id: userId,
      p_as_role: 'dev',
      p_first_name: profileData.firstName || undefined,
      p_last_name: profileData.lastName || undefined,
      p_middle_initial: profileData.middleInitial ?? undefined,
      p_credential: profileData.credential ?? undefined,
      p_component: profileData.component ?? undefined,
      p_rank: profileData.rank ?? undefined,
      p_uic: profileData.uic || undefined,
    })

    if (error) return fail(error.message)
    void bustUserCache()
    return succeed()
  } catch (error) {
    logger.error('Failed to update profile:', error)
    return fail(getErrorMessage(error))
  }
}

export function isValidEmail(email: string): boolean {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())
}

export async function updateUserEmail(
  userId: string,
  email: string
): Promise<ServiceResult> {
  try {
    const currentUser = useAuthStore.getState().user
    if (!currentUser) return fail('Not authenticated')

    const { error } = await supabase.rpc('admin_update_user_email', {
      target_user_id: userId,
      new_email: email,
    })

    if (error) return fail(error.message)
    await bustUserCache({ wipe: true })
    return succeed()
  } catch (error) {
    logger.error('Failed to update user email:', error)
    return fail(getErrorMessage(error))
  }
}

export async function updateAccountRequestEmail(
  requestId: string,
  email: string
): Promise<ServiceResult> {
  try {
    const { error } = await supabase
      .from('account_requests')
      .update({ email: email.trim().toLowerCase() })
      .eq('id', requestId)
      .eq('status', 'pending')

    if (error) return fail(error.message)
    return succeed()
  } catch (error) {
    logger.error('Failed to update request email:', error)
    return fail(getErrorMessage(error))
  }
}
