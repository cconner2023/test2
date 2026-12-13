import { useEffect, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { useAuthStore } from '../stores/useAuthStore'
import { checkVaultHealth, VAULT_UNHEALTHY_EVENT } from '../lib/signal/vaultDevice'

const RECHECK_MS = 10 * 60 * 1000

export function useVaultHealthGate(opts: {
  userId: string | null
  enabled: boolean
  promptOpen: boolean
}): void {
  const { userId, enabled, promptOpen } = opts
  const lastCheckAt = useRef(0)

  useEffect(() => {
    if (!userId || !enabled || promptOpen) return
    let cancelled = false

    const run = async (force: boolean) => {
      if (!force && Date.now() - lastCheckAt.current < RECHECK_MS) return
      if (!navigator.onLine) return
      lastCheckAt.current = Date.now()

      const health = await checkVaultHealth(userId)
      if (cancelled || health !== 'unhealthy') return

      const { data, error } = await supabase
        .from('profiles')
        .select('needs_password_setup')
        .eq('id', userId)
        .maybeSingle()
      if (cancelled || error || data?.needs_password_setup === true) return

      const s = useAuthStore.getState()
      if (s.user?.id !== userId || s.needsPasswordSetup || s.isPasswordRecovery) return
      s.setVaultKeyPromptNeeded(true)
    }

    void run(true)
    const onVisible = () => { if (document.visibilityState === 'visible') void run(false) }
    const onUnhealthy = () => { void run(true) }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener(VAULT_UNHEALTHY_EVENT, onUnhealthy)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener(VAULT_UNHEALTHY_EVENT, onUnhealthy)
    }
  }, [userId, enabled, promptOpen])
}
