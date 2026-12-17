import { useEffect } from 'react'
import { drainSystemInbox } from '../lib/signal/systemIdentity'
import { useAuthStore } from '../stores/useAuthStore'
import { createLogger } from '../Utilities/Logger'

const logger = createLogger('AdminSystemInbox')

export function useSystemInboxDrain(key: string | null) {
  const isDevRole = useAuthStore(s => s.isDevRole)
  useEffect(() => {
    if (!isDevRole || !key) return
    drainSystemInbox().catch(e => logger.warn('system inbox drain failed:', e instanceof Error ? e.message : e))
  }, [isDevRole, key])
}
