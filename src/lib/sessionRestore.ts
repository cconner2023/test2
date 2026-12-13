
import { isAuthRetryableFetchError } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { LocalSession } from '../stores/useAuthStore'

export async function tryRefreshSession(): Promise<'ok' | 'retry' | 'fail'> {
  try {
    const { data, error } = await supabase.auth.refreshSession()
    if (!error && data.session) return 'ok'
    return error && isAuthRetryableFetchError(error) ? 'retry' : 'fail'
  } catch {
    return 'retry'
  }
}

export async function tryDeviceRestore(_localSession: LocalSession): Promise<boolean> {
  return false
}

export async function attemptSilentRestore(
  localSession: LocalSession
): Promise<'ok' | 'retry' | 'needs-reauth'> {
  const refresh = await tryRefreshSession()
  if (refresh === 'ok') return 'ok'
  if (await tryDeviceRestore(localSession)) return 'ok'
  return refresh === 'retry' ? 'retry' : 'needs-reauth'
}
