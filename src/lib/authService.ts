import { supabase } from './supabase'
import type { User, Session, AuthError } from '@supabase/supabase-js'
import { useAuthStore } from '../stores/useAuthStore'
import { createLogger } from '../Utilities/Logger'
import { hashWithSalt, verifyHash } from './cryptoUtils'
import { secureSet, secureGet, secureRemove } from './secureStorage'
import { deriveAndStoreBackupKey } from './signal/backupService'
import { deriveAndCacheVaultKey, ensureVaultExists, setVaultKeyReady } from './signal/vaultDevice'
import { succeed, fail, getErrorMessage as getErrMsg, type ServiceResult } from './result'
import { rememberSignInEmail } from './loginPrefill'

const logger = createLogger('AuthService')


const PW_KEYS = {
  hash: 'adtmc_pw_verify_hash',
  salt: 'adtmc_pw_verify_salt',
} as const

let _pwHash: string | null = null
let _pwSalt: string | null = null
let _pwHydrated = false

async function hydratePwCache(): Promise<void> {
  if (_pwHydrated) return
  _pwHash = await secureGet(PW_KEYS.hash)
  _pwSalt = await secureGet(PW_KEYS.salt)
  _pwHydrated = true
}

export async function storePasswordHash(password: string): Promise<void> {
  try {
    const { hash, salt } = await hashWithSalt(password)
    await secureSet(PW_KEYS.hash, hash)
    await secureSet(PW_KEYS.salt, salt)
    _pwHash = hash
    _pwSalt = salt
    _pwHydrated = true
  } catch {
  }
}

export async function verifyPasswordLocally(password: string): Promise<boolean> {
  try {
    await hydratePwCache()
    if (!_pwHash || !_pwSalt) return false
    return verifyHash(password, _pwHash, _pwSalt)
  } catch {
    return false
  }
}

export async function clearPasswordVerification(): Promise<void> {
  try {
    await secureRemove(PW_KEYS.hash)
    await secureRemove(PW_KEYS.salt)
    _pwHash = null
    _pwSalt = null
    _pwHydrated = false
  } catch {
  }
}

export interface AuthResult {
  user: User | null
  session: Session | null
  error: AuthError | null
}

export async function signIn(
  email: string,
  password: string
): Promise<AuthResult> {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  })

  if (!error && data.user) {
    rememberSignInEmail(email)
    storePasswordHash(password).catch(() => {})
    deriveAndStoreBackupKey(password, data.user.id).catch(() => {})
    const vaultKeyP = ensureVaultExists(data.user.id, password)
      .then(() => deriveAndCacheVaultKey(password, data.user.id))
      .catch(() =>
        ensureVaultExists(data.user.id, password)
          .then(() => deriveAndCacheVaultKey(password, data.user.id))
          .catch(() => logger.warn('Vault ensure failed after retry'))
      )
    setVaultKeyReady(vaultKeyP)

  }

  return {
    user: data.user,
    session: data.session,
    error: error,
  }
}

export async function deleteOwnAccount(): Promise<ServiceResult> {
  try {
    const user = useAuthStore.getState().user
    if (!user) return fail('Not authenticated')

    const { error } = await (supabase.rpc as unknown as (fn: string) => Promise<{ data: unknown; error: { message: string } | null }>)('delete_own_account')
    if (error) return fail(error.message)
    return succeed()
  } catch (e) {
    logger.error('Failed to delete account:', e)
    return fail(getErrMsg(e))
  }
}

export async function leaveOwnCluster(): Promise<ServiceResult> {
  try {
    const user = useAuthStore.getState().user
    if (!user) return fail('Not authenticated')

    const { data, error } = await (supabase.rpc as unknown as (fn: string) => Promise<{ data: unknown; error: { message: string } | null }>)('leave_own_cluster')
    if (error) return fail(error.message)

    const leftClinicId = (data as { left_clinic_id?: string } | null)?.left_clinic_id
    if (leftClinicId) {
      const { evictClinicData } = await import('./clinicEviction')
      await evictClinicData(leftClinicId).catch(() => { })
    }
    await useAuthStore.getState().refreshProfile()
    return succeed()
  } catch (e) {
    logger.error('Failed to leave cluster:', e)
    return fail(getErrMsg(e))
  }
}

function isEmailShape(email: string): boolean {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())
}

export async function updateOwnEmail(email: string): Promise<ServiceResult> {
  try {
    const user = useAuthStore.getState().user
    if (!user) return fail('Not authenticated')

    const trimmed = email.trim()
    if (!isEmailShape(trimmed)) return fail('Enter a valid email address.')

    const { error } = await supabase.rpc('update_own_email', { p_new_email: trimmed })
    if (error) return fail(error.message)

    await supabase.auth.refreshSession().catch(() => {})
    return succeed()
  } catch (e) {
    logger.error('Failed to update own email:', e)
    return fail(getErrMsg(e))
  }
}
