import { useEffect, useState } from 'react'
import { releaseBoot } from '../lib/bootGate'
import { useAuthStore } from '../stores/useAuthStore'
import { useCalendarStore } from '../stores/useCalendarStore'
import { useMessagingStore } from '../stores/useMessagingStore'
import { useSavedNotesStore } from '../stores/useSavedNotesStore'
import { hydrateTC3Store } from '../stores/useTC3Store'
import { hydrateMedevacStore } from '../stores/useMedevacStore'
import { useClinicMedics, useClinicMedicsCacheLoaded } from './useClinicMedics'

export function useBootGate(): void {
  const loading = useAuthStore(s => s.loading)
  const sessionReady = useAuthStore(s => s.sessionReady)
  const user = useAuthStore(s => s.user)
  const localSession = useAuthStore(s => s.localSession)
  const isGuest = useAuthStore(s => s.isGuest)
  const lockActive = useAuthStore(s => s.lockActive)
  const needsReauth = useAuthStore(s => s.needsReauth)
  const needsPasswordSetup = useAuthStore(s => s.needsPasswordSetup)
  const isPasswordRecovery = useAuthStore(s => s.isPasswordRecovery)
  const vaultKeyPromptNeeded = useAuthStore(s => s.vaultKeyPromptNeeded)

  const calendarHydrated = useCalendarStore(s => s.hydrated)
  const messagingHydrated = useMessagingStore(s => s.hydrated)
  const notesHydrated = useSavedNotesStore(s => s.hydrated)
  const loadNotes = useSavedNotesStore(s => s.load)
  const medicsCacheLoaded = useClinicMedicsCacheLoaded()
  useClinicMedics()

  const [localStoresHydrated, setLocalStoresHydrated] = useState(false)

  useEffect(() => {
    let alive = true
    void Promise.all([hydrateTC3Store(), hydrateMedevacStore()])
      .catch(() => {})
      .then(() => { if (alive) setLocalStoresHydrated(true) })
    return () => { alive = false }
  }, [])

  const authUserId = user?.id ?? null
  useEffect(() => {
    if (loading) return
    void loadNotes(authUserId)
  }, [loading, authUserId, loadNotes])

  useEffect(() => {
    if (loading) return
    let raf2 = 0
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => releaseBoot('auth'))
    })
    return () => { cancelAnimationFrame(raf1); if (raf2) cancelAnimationFrame(raf2) }
  }, [loading])

  const signedIn = !!user || !!localSession
  const gateUp = lockActive || needsReauth || needsPasswordSetup || isPasswordRecovery || vaultKeyPromptNeeded
  const boardWillPaint = !loading && signedIn && !isGuest && !gateUp && sessionReady
  const boardDataReady =
    calendarHydrated &&
    messagingHydrated &&
    notesHydrated &&
    localStoresHydrated &&
    (!authUserId || medicsCacheLoaded)

  useEffect(() => {
    if (loading) return
    if (boardWillPaint && !boardDataReady) return
    releaseBoot('data')
  }, [loading, boardWillPaint, boardDataReady])
}
