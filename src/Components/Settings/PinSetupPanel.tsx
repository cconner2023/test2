import { useState, useCallback, useEffect } from 'react'
import { Lock, KeyRound, ScanFace, Timer, Activity, Camera, MapPin, ChevronRight } from 'lucide-react'
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import { ToggleSwitch } from './ToggleSwitch'
import { SettingsRow, SettingsToggleRow } from './SettingsToggleRow'
import { PinKeypad } from '@/Components/primitives/PinKeypad'
import { UI_TIMING } from '../../Utilities/constants'
import {
  isPinEnabled,
  isAppLockEnabled,
  setAppLockEnabled,
  savePin,
  removePin,
  verifyPin,
  recordFailedAttempt,
  resetLockout,
  getStoredPin,
  syncPinToCloud,
  clearPinFromCloud,
  getInactivityTimeoutMs,
  setInactivityTimeoutMs,
} from '../../lib/pinService'
import {
  isActivityTrackingEnabled,
  setActivityTrackingEnabled,
} from '../../lib/activityHeartbeat'
import { useAuth } from '../../Hooks/useAuth'
import {
  isBiometricAvailable,
  isBiometricEnrolled,
  enrollBiometric,
  removeBiometric,
} from '../../lib/biometricService'
import { usePinLockoutTimer } from '../../Hooks/usePinLockoutTimer'
import { SectionCard, SectionHeader } from '@/Components/primitives/Section'
import { SettingsPage, SettingsColumn, SettingsSpan } from './SettingsPage'

type PinView = 'status' | 'set-new' | 'confirm-new' | 'verify-current' | 'change-new' | 'change-confirm'
type PendingAction = 'change' | 'remove' | null

const TIMEOUT_20_MIN = 20 * 60 * 1000

export const PinSetupPanel = () => {
  const [view, setView] = useState<PinView>('status')
  const [pinEnabled, setPinEnabled] = useState(isPinEnabled())
  const [appLockOn, setAppLockOn] = useState(isAppLockEnabled)
  const [timeoutMs, setTimeoutMs] = useState(getInactivityTimeoutMs)
  const { isAuthenticated } = useAuth()
  const [firstPin, setFirstPin] = useState('')
  const { lockout, setLockout, error, setError } = usePinLockoutTimer()
  const [success, setSuccess] = useState('')
  const [pendingAction, setPendingAction] = useState<PendingAction>(null)

  const [activityTracking, setActivityTracking] = useState(isActivityTrackingEnabled)

  const [bioAvailable, setBioAvailable] = useState(false)
  const [bioEnrolled, setBioEnrolled] = useState(isBiometricEnrolled())
  const [bioLoading, setBioLoading] = useState(false)

  type PermState = 'granted' | 'denied' | 'prompt' | 'unsupported'
  const [cameraPermission, setCameraPermission] = useState<PermState>('unsupported')
  const [locationPermission, setLocationPermission] = useState<PermState>('unsupported')

  useEffect(() => {
    let cancelled = false
    async function check() {
      const available = await isBiometricAvailable()
      if (!cancelled) setBioAvailable(available)

      if (navigator.permissions) {
        try {
          const cam = await navigator.permissions.query({ name: 'camera' as PermissionName })
          if (!cancelled) {
            setCameraPermission(cam.state as PermState)
            cam.onchange = () => setCameraPermission(cam.state as PermState)
          }
        } catch { }

        try {
          const geo = await navigator.permissions.query({ name: 'geolocation' })
          if (!cancelled) {
            setLocationPermission(geo.state as PermState)
            geo.onchange = () => setLocationPermission(geo.state as PermState)
          }
        } catch { }
      }
    }
    check()
    return () => { cancelled = true }
  }, [])

  const resetState = useCallback(() => {
    setFirstPin('')
    setError('')
    setSuccess('')
    setPendingAction(null)
  }, [setError])

  useEffect(() => {
    if (view === 'status') return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { resetState(); setView('status') }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [view, resetState])

  const handleBiometricToggle = useCallback(async () => {
    setBioLoading(true)
    try {
      if (bioEnrolled) {
        removeBiometric()
        setBioEnrolled(false)
        setSuccess('Biometrics disabled.')
        setTimeout(() => setSuccess(''), UI_TIMING.COPY_FEEDBACK)
      } else {
        const enrolled = await enrollBiometric()
        if (enrolled) {
          setBioEnrolled(true)
          setSuccess('Biometrics enabled.')
          setTimeout(() => setSuccess(''), UI_TIMING.COPY_FEEDBACK)
        } else {
          setError('Biometric setup failed.')
          setTimeout(() => setError(''), UI_TIMING.SAVE_ERROR_DURATION)
        }
      }
    } finally {
      setBioLoading(false)
    }
  }, [bioEnrolled, setError])

  const handleRequestCamera = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true })
      stream.getTracks().forEach(t => t.stop())
      setCameraPermission('granted')
    } catch {
      setCameraPermission('denied')
    }
  }, [])

  const handleRequestLocation = useCallback(() => {
    navigator.geolocation.getCurrentPosition(
      () => setLocationPermission('granted'),
      () => setLocationPermission('denied'),
    )
  }, [])

  const handleSubmit = useCallback(async (pin: string) => {
    setError('')

    switch (view) {
      case 'set-new':
        setFirstPin(pin)
        setView('confirm-new')
        break

      case 'confirm-new':
        if (pin === firstPin) {
          await savePin(pin)
          const stored = getStoredPin()
          if (stored) syncPinToCloud(stored.hash, stored.salt)
          resetLockout()
          setPinEnabled(true)
          setSuccess('PIN enabled')
          setTimeout(() => { resetState(); setView('status') }, 1200)
        } else {
          setError('PINs do not match.')
        }
        break

      case 'verify-current': {
        const valid = await verifyPin(pin)
        if (valid) {
          resetLockout()
          if (pendingAction === 'change') {
            setView('change-new')
          } else if (pendingAction === 'remove') {
            removePin()
            clearPinFromCloud()
            setPinEnabled(false)
            setSuccess('PIN removed')
            setTimeout(() => { resetState(); setView('status') }, 1200)
          }
        } else {
          const state = recordFailedAttempt()
          setLockout(state)
          setError('Incorrect PIN.')
        }
        break
      }

      case 'change-new':
        setFirstPin(pin)
        setView('change-confirm')
        break

      case 'change-confirm':
        if (pin === firstPin) {
          await savePin(pin)
          const changedStored = getStoredPin()
          if (changedStored) syncPinToCloud(changedStored.hash, changedStored.salt)
          resetLockout()
          setPinEnabled(true)
          setSuccess('PIN changed')
          setTimeout(() => { resetState(); setView('status') }, 1200)
        } else {
          setError('PINs do not match.')
        }
        break
    }
  }, [view, firstPin, pendingAction, resetState, setError, setLockout])

  const viewLabels: Record<string, string> = {
    'set-new': 'Create a 4-digit PIN',
    'confirm-new': 'Confirm your PIN',
    'verify-current': 'Enter current PIN',
    'change-new': 'Enter new PIN',
    'change-confirm': 'Confirm new PIN',
  }

  if (view === 'status') {
    const timeoutEnabled = timeoutMs > 0

    const handleAppLockToggle = () => {
      const next = !appLockOn
      setAppLockEnabled(next)
      setAppLockOn(next)
    }

    const handlePinToggle = () => {
      if (pinEnabled) {
        resetState(); setPendingAction('remove'); setView('verify-current')
      } else {
        resetState(); setView('set-new')
      }
    }

    const showPermissions = isAuthenticated || cameraPermission !== 'unsupported' || locationPermission !== 'unsupported'

    return (
      <SettingsPage className="h-full" split={showPermissions}>

          {(success || error) && (
            <SettingsSpan>
              <div className="space-y-5">
                {success && <ErrorDisplay type="success" message={success} />}
                {error && <ErrorDisplay type="error" message={error} />}
              </div>
            </SettingsSpan>
          )}

          <SettingsColumn>
          <div className="order-1">
            <SectionHeader>Lock</SectionHeader>
            <SectionCard>

              {isAuthenticated && (
                <SettingsToggleRow
                  icon={Lock}
                  label="App Lock"
                  subtitle={appLockOn
                    ? (pinEnabled
                        ? 'Locks the instant you switch away — PIN to return'
                        : 'Locks the instant you switch away — password to return')
                    : 'Lock the app the moment you switch away'}
                  checked={appLockOn}
                  onChange={handleAppLockToggle}
                />
              )}

              {isAuthenticated && (
                <SettingsToggleRow
                  icon={KeyRound}
                  label="PIN"
                  subtitle="A 4-digit code for quicker unlocking than your password"
                  checked={pinEnabled}
                  onChange={handlePinToggle}
                  divided
                />
              )}

              {isAuthenticated && pinEnabled && (
                <SettingsRow
                  icon={KeyRound}
                  label="Change PIN"
                  indent
                  onClick={() => { resetState(); setPendingAction('change'); setView('verify-current') }}
                  trailing={<ChevronRight size={16} className="text-tertiary shrink-0" />}
                />
              )}

              {isAuthenticated && bioAvailable && (
                <SettingsToggleRow
                  icon={ScanFace}
                  label={bioLoading ? 'Setting up...' : 'Face ID / Touch ID'}
                  subtitle="Unlock with your face or fingerprint"
                  checked={bioEnrolled}
                  onChange={handleBiometricToggle}
                  busy={bioLoading}
                  divided
                />
              )}

              {isAuthenticated && (
                <SettingsToggleRow
                  icon={Timer}
                  label="Inactivity Timeout"
                  subtitle={pinEnabled
                    ? 'Lock to PIN screen after 20 min idle'
                    : 'Require password re-entry after 20 min idle'}
                  checked={timeoutEnabled}
                  onChange={() => {
                    const next = timeoutEnabled ? 0 : TIMEOUT_20_MIN
                    setTimeoutMs(next)
                    setInactivityTimeoutMs(next)
                  }}
                  divided
                />
              )}

            </SectionCard>
          </div>
          </SettingsColumn>

          <SettingsColumn>
          {showPermissions && (
            <div className="order-2">
              <SectionHeader>Permissions</SectionHeader>
              <SectionCard>

                {isAuthenticated && (
                  <SettingsToggleRow
                    icon={Activity}
                    label="Activity Tracking"
                    subtitle="Background heartbeat keeps your account active and powers session tracking. If off, only sign-ins and session renewals count as activity. Accounts inactive for 5 months are deleted."
                    checked={activityTracking}
                    onChange={() => {
                      const next = !activityTracking
                      setActivityTrackingEnabled(next)
                      setActivityTracking(next)
                    }}
                  />
                )}

                {cameraPermission !== 'unsupported' && (
                  <SettingsRow
                    icon={Camera}
                    label="Camera"
                    subtitle={cameraPermission === 'granted' ? 'Allowed — used for QR scanning and property identification'
                      : cameraPermission === 'denied' ? 'Blocked — enable in your browser or OS settings'
                      : 'Tap to allow camera access'}
                    on={cameraPermission === 'granted'}
                    onClick={cameraPermission === 'prompt' ? handleRequestCamera : undefined}
                    divided={isAuthenticated}
                    trailing={<ToggleSwitch checked={cameraPermission === 'granted'} />}
                  />
                )}

                {locationPermission !== 'unsupported' && (
                  <SettingsRow
                    icon={MapPin}
                    label="Location"
                    subtitle={locationPermission === 'granted' ? 'Allowed — used for field position tracking on missions'
                      : locationPermission === 'denied' ? 'Blocked — enable in your browser or OS settings'
                      : 'Tap to allow location access'}
                    on={locationPermission === 'granted'}
                    onClick={locationPermission === 'prompt' ? handleRequestLocation : undefined}
                    divided={isAuthenticated || cameraPermission !== 'unsupported'}
                    trailing={<ToggleSwitch checked={locationPermission === 'granted'} />}
                  />
                )}

              </SectionCard>
            </div>
          )}
          </SettingsColumn>

      </SettingsPage>
    )
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="flex flex-col items-center px-4 pb-3 md:px-5 md:pb-5 pt-[calc(var(--drawer-header-h,3.5rem)+0.75rem)]">
        <div className="w-[220px]">
          <PinKeypad
            onSubmit={handleSubmit}
            label={viewLabels[view] || ''}
            error={error}
            disabled={lockout.isLockedOut}
            lockoutMessage={lockout.isLockedOut ? `Locked for ${lockout.remainingSeconds}s` : undefined}
          />
        </div>

        <button
          onClick={() => { resetState(); setView('status') }}
          className="mt-5 text-[10pt] text-tertiary hover:text-primary transition-colors"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}
