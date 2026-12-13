import { useCallback } from 'react'
import { useAuth } from './useAuth'
import { emitAudit } from '../lib/auditService'

export function useAlgorithmMetrics() {
  const { user, clinicId } = useAuth()

  const logNow = useCallback(async (algorithmId: string) => {
    if (!user?.id || !clinicId) return

    await emitAudit(
      {
        clinicId,
        actorId: user.id,
        domain: 'training',
        eventType: 'read.recorded',
        subjectType: 'user',
        subjectId: user.id,
        payload: { training_item_id: algorithmId },
      },
      user.id,
    )
  }, [user, clinicId])

  return { logNow }
}
