
import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabase'
import {
  isPinEnabled,
  verifyPin,
  recordFailedAttempt,
  resetLockout,
  setSessionUnlocked,
} from '../lib/pinService'
import { usePinLockoutTimer } from '../Hooks/usePinLockoutTimer'
import {
  isBiometricAvailable,
  isBiometricEnrolled,
  verifyBiometric,
} from '../lib/biometricService'
import { tryDeviceRestore } from '../lib/sessionRestore'
import { useAuthStore } from '../stores/useAuthStore'
import { PinKeypad } from '@/Components/primitives/PinKeypad'
import { PasswordLockScreen } from './PasswordLockScreen'
import { AuthBackdrop, AuthHeader } from './AuthChrome'
import { LoadingSpinner } from '@/Components/primitives/LoadingSpinner'

type Phase =
  | 'restoring'
  | 'bio'
  | 'pin'
  | 'password'

interface SessionReauthScreenProps {
  email: string
}

export function SessionReauthScreen({ email }: SessionReauthScreenProps) {
  const localSession = useAuthStore(s => s.localSession)
  const [phase, setPhase] = useState<Phase>('restoring')
  const [bioReady, setBioReady] = useState(false)
  const [bioError, setBioError] = useState<string | null>(null)
  const biometricAttempted = useRef(false)
  const { lockout, setLockout, error: pinError, setError: setPinError } = usePinLockoutTimer()

  const resolvePhase = useCallback(async () => {
    if (isBiometricEnrolled()) {
      const available = await isBiometricAvailable()
      if (available) {
        setBioReady(true)
        setPhase('bio')
        return
      }
    }
    setPhase(isPinEnabled() ? 'pin' : 'password')
  }, [])

  useEffect(() => {
    if (!localSession) {
      resolvePhase()
      return
    }
    let cancelled = false
    ;(async () => {
      try {
        const { data } = await supabase.auth.refreshSession()
        if (!cancelled && data.session) return
      } catch { }

      try {
        const ok = await tryDeviceRestore(localSession)
        if (!cancelled && ok) return
      } catch { }

      if (!cancelled) resolvePhase()
    })()
    return () => { cancelled = true }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (phase !== 'bio' || !bioReady || biometricAttempted.current) return
    biometricAttempted.current = true
    handleBiometric()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, bioReady])

  const handleBiometric = useCallback(async () => {
    setBioError(null)
    try {
      const success = await verifyBiometric()
      if (!success) {
        setBioError('Biometric verification failed. Try again or use password.')
        return
      }
      if (localSession) {
        const ok = await tryDeviceRestore(localSession)
        if (ok) return
      }
      setBioError(null)
      setPhase('password')
    } catch {
      setBioError('Biometric unavailable. Please use your password.')
      setPhase('password')
    }
  }, [localSession])

  const handlePin = useCallback(async (pin: string) => {
    setPinError('')

    const localValid = await verifyPin(pin)
    if (!localValid) {
      const state = recordFailedAttempt()
      setLockout(state)
      setPinError('Incorrect PIN')
      return
    }

    try {
      const { data, error } = await supabase.functions.invoke('pin-login', {
        body: { email, pin },
      })
      if (error || !data?.token) {
        setPinError('Authentication failed. Try again.')
        return
      }
      const { error: otpError } = await supabase.auth.verifyOtp({
        email,
        token: data.token,
        type: 'magiclink',
      })
      if (otpError) {
        setPinError('Session restore failed. Please use your password.')
        return
      }
      resetLockout()
      setSessionUnlocked()
    } catch {
      setPinError('Network error. Please try again.')
    }
  }, [email, setPinError, setLockout])

  const lockoutMessage = lockout.isPermanentlyLocked
    ? 'PIN locked. Use password to continue.'
    : lockout.isLockedOut
    ? `Too many attempts. Try again in ${lockout.remainingSeconds}s`
    : undefined


  if (phase === 'restoring') {
    return (
      <div className="fixed inset-0 z-30 bg-themewhite dark:bg-themewhite3 flex flex-col items-center justify-center gap-3"
           style={{ paddingTop: 'var(--sat)', paddingBottom: 'var(--sab)' }}>
        <LoadingSpinner className="text-themeblue2/50" />
        <p className="text-sm text-tertiary">Restoring session…</p>
      </div>
    )
  }

  if (phase === 'password') {
    return (
      <PasswordLockScreen
        email={email}
        reason="session-expired"
        onUnlock={() => {
        }}
      />
    )
  }

  return (
    <div className="fixed inset-0 z-30 bg-themewhite dark:bg-themewhite3 overflow-y-auto select-none"
         style={{ paddingTop: 'var(--sat)', paddingBottom: 'var(--sab)' }}>
      <AuthBackdrop />
      <div className="relative min-h-full flex flex-col items-center justify-center py-8 px-6">

        <AuthHeader
          className="mb-8 max-w-[270px]"
          title="Session expired"
          subtitle={<span className="block truncate">{email}</span>}
        />

        {phase === 'bio' && (
          <div className="w-[270px] flex flex-col items-center gap-4">
            {bioError && (
              <p className="text-[10pt] text-themeredred text-center">{bioError}</p>
            )}
            <button
              onClick={handleBiometric}
              className="w-full py-3 rounded-lg bg-themeblue3 text-white font-medium hover:bg-themeblue3/90 transition-colors"
            >
              Try Again
            </button>
            <button
              onClick={() => setPhase('password')}
              className="text-[10pt] text-themeblue2 hover:text-themeblue2/80 transition-colors"
            >
              Use password instead
            </button>
          </div>
        )}

        {phase === 'pin' && (
          <div className="w-[270px]">
            <PinKeypad
              onSubmit={handlePin}
              label="Enter your PIN"
              error={pinError}
              disabled={lockout.isLockedOut || lockout.isPermanentlyLocked}
              lockoutMessage={lockoutMessage}
              extraContent={
                <button
                  onClick={() => setPhase('password')}
                  className="text-[10pt] text-themeblue2 hover:text-themeblue2/80 transition-colors w-full text-center mt-1"
                >
                  Use password instead
                </button>
              }
            />
          </div>
        )}

      </div>
    </div>
  )
}
