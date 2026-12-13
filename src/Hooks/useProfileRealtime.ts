
import { useSupabaseSubscription } from './useSupabaseSubscription'
import { usePageVisibility } from './usePageVisibility'
import { useAuthStore } from '../stores/useAuthStore'
import { createLogger } from '../Utilities/Logger'
import type { AvatarBlob } from '../Types/SupervisorTestTypes'

const logger = createLogger('ProfileRealtime')

interface ProfileRealtimeRow extends Record<string, unknown> {
  avatar_id?: string | null
  avatar_blob?: AvatarBlob | null
  avatar_ref?: AvatarBlob | null
  roles?: string[] | null
  clinic_id?: string | null
}

export function useProfileRealtime(userId?: string): void {
  const isPageVisible = usePageVisibility()

  useSupabaseSubscription<ProfileRealtimeRow>({
    shouldSubscribe: !!userId && isPageVisible,
    channelName: `profile:${userId ?? ''}`,
    postgresFilter: { table: 'profiles', filter: `id=eq.${userId ?? ''}`, event: 'UPDATE' },
    onPayload: (payload) => {
      if (payload.eventType !== 'UPDATE') return
      const row = payload.new
      const store = useAuthStore.getState()

      store.patchProfile({
        avatarId: row.avatar_id ?? null,
        avatarBlob: row.avatar_ref ?? row.avatar_blob ?? null,
      })

      const rolesChanged = JSON.stringify(row.roles ?? []) !== JSON.stringify(store.roles)
      const clinicChanged = (row.clinic_id ?? null) !== store.clinicId
      if (rolesChanged || clinicChanged) void store.refreshProfile()
    },
    logger,
  })
}
