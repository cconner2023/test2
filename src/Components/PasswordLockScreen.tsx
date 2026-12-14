import { useState, useCallback, useEffect, useRef } from 'react'
import { Lightbulb, X, Check, ScanFace, RefreshCw } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { verifyPasswordLocally, storePasswordHash } from '../lib/authService'
import { isBiometricAvailable, isBiometricEnrolled, verifyBiometric } from '../lib/biometricService'
import { deriveAndStoreBackupKey } from '../lib/signal/backupService'
import { ensureVaultExists, deriveAndCacheVaultKey, setVaultKeyReady } from '../lib/signal/vaultDevice'
import { useAuthStore } from '../stores/useAuthStore'
import { PasswordInput } from '@/Components/primitives/FormInputs'
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import { LoadingOverlay } from '@/Components/primitives/LoadingOverlay'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { FORGOT_PREFILL_KEY } from './LoginScreen'
import { DeviceLinkQrView } from './DeviceLinkQrView'
import { AuthBackdrop, AuthHeader, AUTH_CARD } from './AuthChrome'

interface PasswordLockScreenProps {
  onUnlock: () => void
  email: string
  reason?: 'inactivity' | 'initial' | 'session-expired' | 'vault' | 'locked'
}

export const PasswordLockScreen = ({ onUnlock, email, reason = 'inactivity' }: PasswordLockScreenProps) => {
  const storeUserId = useAuthStore(s => s.user?.id ?? s.localSession?.userId ?? '')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [isOnline, setIsOnline] = useState(navigator.onLine)
  const [showSwitch, setShowSwitch] = useState(false)
  const [showLink, setShowLink] = useState(false)
  const [switchingUser, setSwitchingUser] = useState(false)
  const signOut = useAuthStore(s => s.signOut)
  const isPasswordRecovery = useAuthStore(s => s.isPasswordRecovery)

  const [, setFailures] = useState(0)
  const [lockoutUntil, setLockoutUntil] = useState(0)
  const [lockoutRemaining, setLockoutRemaining] = useState(0)
  const lockoutTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const biometricAllowed = reason === 'locked' || reason === 'inactivity'
  const [biometricReady, setBiometricReady] = useState(false)
  const biometricAttempted = useRef(false)

  useEffect(() => {
    const handleOnline = () => setIsOnline(true)
    const handleOffline = () => setIsOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  useEffect(() => {
    if (lockoutUntil <= Date.now()) {
      setLockoutRemaining(0)
      if (lockoutTimerRef.current) clearInterval(lockoutTimerRef.current)
      return
    }
    const tick = () => {
      const remaining = Math.ceil((lockoutUntil - Date.now()) / 1000)
      if (remaining <= 0) {
        setLockoutRemaining(0)
        if (lockoutTimerRef.current) clearInterval(lockoutTimerRef.current)
      } else {
        setLockoutRemaining(remaining)
      }
    }
    tick()
    lockoutTimerRef.current = setInterval(tick, 1000)
    return () => { if (lockoutTimerRef.current) clearInterval(lockoutTimerRef.current) }
  }, [lockoutUntil])

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const handleBiometric = useCallback(async () => {
    try {
      const ok = await verifyBiometric()
      if (ok) {
        setFailures(0)
        onUnlock()
      }
    } catch {
    }
  }, [onUnlock])

  useEffect(() => {
    if (!biometricAllowed) return
    let cancelled = false
    async function check() {
      if (!isBiometricEnrolled()) return
      const available = await isBiometricAvailable()
      if (!cancelled && available) setBiometricReady(true)
    }
    check()
    return () => { cancelled = true }
  }, [biometricAllowed])

  useEffect(() => {
    if (!biometricReady || biometricAttempted.current) return
    biometricAttempted.current = true
    handleBiometric()
  }, [biometricReady, handleBiometric])

  const recordFailure = useCallback(() => {
    setFailures(prev => {
      const next = prev + 1
      if (next >= 5) {
        const tier = Math.floor((next - 5) / 5)
        const cooldown = Math.min(30 * Math.pow(2, tier), 300)
        setLockoutUntil(Date.now() + cooldown * 1000)
      }
      return next
    })
  }, [])

  const isLockedOut = lockoutRemaining > 0

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault()
    if (!password.trim() || submitting || isLockedOut) return

    setError(null)
    setSubmitting(true)

    try {
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({ email, password })

      if (!authError) {
        storePasswordHash(password).catch(() => { })
        const uid = authData.user?.id || storeUserId
        deriveAndStoreBackupKey(password, uid).catch(() => { })
        if (uid) {
          const vaultKeyP = ensureVaultExists(uid, password)
            .then(() => deriveAndCacheVaultKey(password, uid))
            .catch(() => {})
          setVaultKeyReady(vaultKeyP)
          if (reason === 'vault') await vaultKeyP
        }
        setFailures(0)
        onUnlock()
        return
      }

      const isNetworkError = !navigator.onLine ||
        authError.message?.toLowerCase().includes('fetch') ||
        authError.message?.toLowerCase().includes('network') ||
        authError.message?.toLowerCase().includes('failed to fetch')

      if (isNetworkError) {
        const localValid = await verifyPasswordLocally(password)
        if (localValid) {
          if (reason === 'vault' && storeUserId) {
            const vaultKeyP = ensureVaultExists(storeUserId, password)
              .then(() => deriveAndCacheVaultKey(password, storeUserId))
              .catch(() => {})
            setVaultKeyReady(vaultKeyP)
          }
          setFailures(0)
          onUnlock()
          return
        }
        setError('Incorrect password (verified offline)')
        recordFailure()
      } else {
        setError('Incorrect password')
        recordFailure()
      }
    } catch {
      try {
        const localValid = await verifyPasswordLocally(password)
        if (localValid) {
          if (reason === 'vault' && storeUserId) {
            const vaultKeyP = ensureVaultExists(storeUserId, password)
              .then(() => deriveAndCacheVaultKey(password, storeUserId))
              .catch(() => {})
            setVaultKeyReady(vaultKeyP)
          }
          setFailures(0)
          onUnlock()
          return
        }
      } catch { }
      setError('Unable to verify. Please try again.')
      recordFailure()
    } finally {
      setSubmitting(false)
      setPassword('')
    }
  }, [password, submitting, isLockedOut, email, onUnlock, recordFailure, reason, storeUserId])

  const handleForgotPassword = useCallback(() => {
    if (!isOnline || isPasswordRecovery) return
    try { sessionStorage.setItem(FORGOT_PREFILL_KEY, email) } catch { }
    signOut()
  }, [email, isOnline, isPasswordRecovery, signOut])

  const handleSwitchUser = useCallback(async () => {
    setSwitchingUser(true)
    try {
      await signOut()
    } catch {
      setSwitchingUser(false)
      setShowSwitch(false)
    }
  }, [signOut])

  return (
    <>
    <div
      className="fixed inset-0 z-30 bg-themewhite dark:bg-themewhite3 overflow-y-auto select-none"
      style={{ paddingTop: 'var(--sat)', paddingBottom: 'var(--sab)' }}
    >
      <AuthBackdrop />
      <div className="relative min-h-full flex flex-col items-center justify-center py-8 px-6">
      <div className="w-full max-w-sm relative">
        <LoadingOverlay visible={submitting} className="rounded-2xl" />
        <AuthHeader
          className="mb-8"
          title={reason === 'session-expired' ? 'Session expired'
            : reason === 'vault' ? 'Messages waiting'
            : reason === 'initial' ? 'Welcome back'
            : 'Locked'}
          subtitle={<span className="block truncate">{email}</span>}
        />

        <ErrorDisplay message={error} centered />

        {isLockedOut && (
          <ErrorDisplay type="warning" centered className="mb-4" message={<>Too many attempts. Try again in {lockoutRemaining}s</>} />
        )}

        <form onSubmit={handleSubmit}>
          <div className={AUTH_CARD}>
            <PasswordInput
              value={password}
              onChange={setPassword}
              placeholder="Password"
              autoComplete="current-password"
              disabled={isLockedOut}
              inputRef={inputRef}
            />
            <div className={`flex items-center justify-end gap-2 px-3 overflow-hidden transition-all duration-300 ease-out ${password.trim() && !isLockedOut ? 'max-h-14 py-2 opacity-100' : 'max-h-0 py-0 opacity-0'
            }`}>
              <button
                type="button"
                onClick={() => setPassword('')}
                className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center text-tertiary active:scale-95 transition-all"
              >
                <X size={16} />
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center bg-themeblue3 text-white active:scale-95 transition-all"
              >
                {submitting ? <RefreshCw size={14} className="animate-spin" /> : <Check size={16} />}
              </button>
            </div>
          </div>
        </form>

        {biometricReady && !isLockedOut && (
          <button
            type="button"
            onClick={handleBiometric}
            className="w-full mt-3 flex items-center justify-center gap-2 py-3 rounded-2xl bg-themeblue2/10 text-themeblue2 text-sm font-medium active:scale-95 transition-all"
          >
            <ScanFace size={18} />
            Unlock with Face ID / Touch ID
          </button>
        )}

        {isOnline && !isPasswordRecovery && (
          <button
            onClick={handleForgotPassword}
            className="w-full mt-3 text-[10pt] text-themeblue2 hover:text-themeblue2/80 transition-colors text-center"
          >
            Forgot Password?
          </button>
        )}

        {showLink ? (
          <div className="mt-4">
            <DeviceLinkQrView />
            <button
              type="button"
              onClick={() => setShowLink(false)}
              className="w-full mt-2 text-[10pt] text-tertiary hover:text-secondary transition-colors text-center"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowLink(true)}
            className="w-full mt-3 text-[10pt] text-themeblue2 hover:text-themeblue2/80 transition-colors text-center"
          >
            Link this device from another device
          </button>
        )}

        {!showLink && (
          <button
            type="button"
            onClick={() => setShowSwitch(true)}
            className="w-full mt-3 text-[10pt] text-tertiary hover:text-secondary transition-colors text-center"
          >
            Sign in as a different user
          </button>
        )}

        {reason !== 'session-expired' && reason !== 'vault' && (
          <ErrorDisplay
            type="info"
            icon={Lightbulb}
            className="mt-8"
            message={<><span className="text-primary">Tip:</span> Enable App Lock in Settings &gt; Security for quicker re-entry with a PIN.</>}
          />
        )}
      </div>
      </div>
    </div>

    <ConfirmDialog
      visible={showSwitch}
      title="Sign in as a different user?"
      subtitle="Signs you out on this device and returns to the login screen. Your conversations are backed up and restored on next login."
      confirmLabel="Sign Out"
      variant="danger"
      processing={switchingUser}
      onConfirm={handleSwitchUser}
      onCancel={() => setShowSwitch(false)}
    />
    </>
  )
}
