import { useEffect, useState } from 'react'
import { Compass, WifiOff } from 'lucide-react'
import { TopBanner } from './primitives/TopBanner'
import { useAuthStore } from '../stores/useAuthStore'

const DISMISS_KEY = 'beacon_between_assignments_dismissed'
const OFFLINE_DISMISS_KEY = 'beacon_no_connection_dismissed'

export function BetweenAssignmentsBanner() {
  const userId = useAuthStore((s) => s.user?.id)
  const sessionReady = useAuthStore((s) => s.sessionReady)
  const isGuest = useAuthStore((s) => s.isGuest)
  const clinicId = useAuthStore((s) => s.clinicId)
  const surrogateCount = useAuthStore((s) => s.surrogateClinicIds.length)
  const membershipConfirmed = useAuthStore((s) => s.membershipConfirmed)
  const profileReadFailed = useAuthStore((s) => s.profileReadFailed)

  const noMembership = !!userId && sessionReady && !isGuest && !clinicId && surrogateCount === 0
  const inLimbo = noMembership && membershipConfirmed
  const noConnection = noMembership && !membershipConfirmed && profileReadFailed

  const [dismissed, setDismissed] = useState(() => {
    try { return sessionStorage.getItem(DISMISS_KEY) === '1' } catch { return false }
  })
  const [offlineDismissed, setOfflineDismissed] = useState(() => {
    try { return sessionStorage.getItem(OFFLINE_DISMISS_KEY) === '1' } catch { return false }
  })
  const [visible, setVisible] = useState(false)
  const [offlineVisible, setOfflineVisible] = useState(false)
  const [online, setOnline] = useState(() => navigator.onLine)

  useEffect(() => {
    const sync = () => setOnline(navigator.onLine)
    window.addEventListener('online', sync)
    window.addEventListener('offline', sync)
    return () => {
      window.removeEventListener('online', sync)
      window.removeEventListener('offline', sync)
    }
  }, [])

  const shouldShow = inLimbo && !dismissed
  const shouldShowOffline = noConnection && !offlineDismissed

  useEffect(() => {
    if (!shouldShow) {
      setVisible(false)
      return
    }
    const t = setTimeout(() => setVisible(true), 1200)
    return () => clearTimeout(t)
  }, [shouldShow])

  useEffect(() => {
    if (!shouldShowOffline) {
      setOfflineVisible(false)
      return
    }
    const t = setTimeout(() => setOfflineVisible(true), 1200)
    return () => clearTimeout(t)
  }, [shouldShowOffline])

  const handleDismiss = () => {
    setVisible(false)
    setDismissed(true)
    try { sessionStorage.setItem(DISMISS_KEY, '1') } catch { }
  }

  const handleOfflineDismiss = () => {
    setOfflineVisible(false)
    setOfflineDismissed(true)
    try { sessionStorage.setItem(OFFLINE_DISMISS_KEY, '1') } catch { }
  }

  return (
    <>
      <TopBanner
        item={inLimbo && visible ? true : null}
        tone="info"
        icon={Compass}
        zIndex={78}
        onDismiss={handleDismiss}
        title={() => 'Between assignments'}
        body={() => "You're not in a cluster right now. Your gaining unit's supervisor will add you — then your calendar, roster, and cluster messages come back."}
      />
      <TopBanner
        item={noConnection && offlineVisible ? true : null}
        tone="error"
        icon={WifiOff}
        zIndex={78}
        onDismiss={handleOfflineDismiss}
        title={() => (online ? 'No connection' : 'Offline')}
        body={() => (online
          ? 'The network is up but the server is not reachable. Complete the Wi-Fi sign-in in the browser, then reload.'
          : 'The device has no network. Your cluster, calendar, and roster return when the device reconnects.')}
      />
    </>
  )
}
