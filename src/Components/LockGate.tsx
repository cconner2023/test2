import { useState, useCallback, useEffect, useRef, type ReactNode } from 'react'
import { isPinEnabled, isAppLockEnabled, isSessionUnlocked, setSessionUnlocked, clearSessionUnlocked, initPinService } from '../lib/pinService'
import { useInactivityTimer } from '../Hooks/useInactivityTimer'
import { useVaultHealthGate } from '../Hooks/useVaultHealthGate'
import { useAuth } from '../Hooks/useAuth'
import { useAuthStore } from '../stores/useAuthStore'
import { PinLockScreen } from './PinLockScreen'
import { PasswordLockScreen } from './PasswordLockScreen'
import { SetPasswordScreen } from './SetPasswordScreen'
import { SessionReauthScreen } from './SessionReauthScreen'
import { RecoveryPasswordSetScreen } from './RecoveryPasswordSetScreen'
import { UserAcknowledgment, ACK_VERSION } from './UserAcknowledgment'
import { PRIVACY_POLICY_VERSION } from './Settings/PrivacyPolicyPanel'
import { supabase } from '../lib/supabase'
import { LoginScreen } from './LoginScreen'
import { PostLoginLoader } from './PostLoginLoader'
const INITIAL_PW_UNLOCKED_KEY = 'adtmc_initial_pw_unlocked'

const AUTH_TIMEOUT_MS = 3000

export function LockGate({ children }: { children: ReactNode }) {
  const { user, isGuest, localSession } = useAuth()
  const loading = useAuthStore(s => s.loading)
  useEffect(() => {
    const id = setTimeout(() => {
      if (useAuthStore.getState().loading) {
        console.warn('[LockGate] Auth did not resolve within timeout, releasing loading gate')
        useAuthStore.setState({ loading: false })
      }
    }, AUTH_TIMEOUT_MS)
    return () => clearTimeout(id)
  }, [])

  const shouldLoad = loading
  const sessionReady = useAuthStore(s => s.sessionReady)
  const [showPostLoginLoader, setShowPostLoginLoader] = useState(false)
  const isPasswordRecovery = useAuthStore(s => s.isPasswordRecovery)
  const needsPasswordSetup = useAuthStore(s => s.needsPasswordSetup)
  const needsReauth = useAuthStore(s => s.needsReauth)
  const vaultKeyPromptNeeded = useAuthStore(s => s.vaultKeyPromptNeeded)
  const setVaultKeyPromptNeeded = useAuthStore(s => s.setVaultKeyPromptNeeded)
  const [isPinLocked, setIsPinLocked] = useState(() => isPinEnabled() && isAppLockEnabled() && !isSessionUnlocked())
  const [pwLock, setPwLock] = useState<'inactivity' | 'locked' | null>(null)
  const [isInitialPasswordLocked, setIsInitialPasswordLocked] = useState(false)
  const [pinServiceReady, setPinServiceReady] = useState(false)
  const ackVersionAccepted = useAuthStore(s => s.profile?.ackVersionAccepted)
  const patchProfile = useAuthStore(s => s.patchProfile)
  const [ackDismissed, setAckDismissed] = useState(false)
  const needsAcknowledgment = isGuest
    ? !ackDismissed
    : !!user && sessionReady && (ackVersionAccepted ?? 0) < ACK_VERSION

  const handleAcceptAck = useCallback(() => {
    if (user && !isGuest) {
      patchProfile({ ackVersionAccepted: ACK_VERSION })
      supabase.rpc('record_policy_acceptance', {
        p_terms_version: ACK_VERSION,
        p_privacy_version: PRIVACY_POLICY_VERSION,
        p_age_attested: true,
      })
        .then(({ error }) => { if (error) console.warn('[LockGate] ack persist failed', error) })
    } else {
      setAckDismissed(true)
    }
  }, [user, isGuest, patchProfile])

  useEffect(() => {
    initPinService().then(() => {
      if (isPinEnabled() && isAppLockEnabled() && !isSessionUnlocked()) {
        setIsPinLocked(true)
      }
      setPinServiceReady(true)
    })
  }, [])

  const initAppLockDone = useRef(false)
  const startedWithSession = useRef(!!useAuthStore.getState().localSession || !!useAuthStore.getState().user)
  useEffect(() => {
    if (initAppLockDone.current) return
    if (!pinServiceReady || shouldLoad) return
    if (isGuest || (!user && !localSession)) return
    initAppLockDone.current = true
    if (!startedWithSession.current) return
    if (!isAppLockEnabled() || isSessionUnlocked() || isPinEnabled()) return
    setPwLock('locked')
  }, [pinServiceReady, shouldLoad, isGuest, user, localSession])

  useEffect(() => {
    if (isGuest || (!user && !localSession)) return
    const onHidden = () => {
      if (document.visibilityState !== 'hidden') return
      if (!isAppLockEnabled()) return
      clearSessionUnlocked()
      if (isPinEnabled()) setIsPinLocked(true)
      else setPwLock('locked')
    }
    document.addEventListener('visibilitychange', onHidden)
    return () => document.removeEventListener('visibilitychange', onHidden)
  }, [user, localSession, isGuest])


  const handlePinUnlock = useCallback(() => {
    setIsPinLocked(false)
    setPwLock(null)
  }, [])

  const handleInactivityTimeout = useCallback(() => {
    clearSessionUnlocked()
    if (isPinEnabled()) {
      setIsPinLocked(true)
    } else {
      setPwLock('inactivity')
    }
  }, [])

  useVaultHealthGate({
    userId: user?.id ?? null,
    enabled: !isGuest && !shouldLoad && sessionReady && !needsPasswordSetup && !isPasswordRecovery,
    promptOpen: vaultKeyPromptNeeded,
  })

  useInactivityTimer({
    enabled: (!!user || !!localSession) && !isGuest && !isPinLocked && !pwLock && !isInitialPasswordLocked,
    onTimeout: handleInactivityTimeout,
  })

  useEffect(() => {
    if (!shouldLoad && !sessionReady && (user || localSession) && !isGuest) {
      setShowPostLoginLoader(true)
    }
  }, [shouldLoad, sessionReady, user, localSession, isGuest])

  const handlePostLoginDone = useCallback(() => setShowPostLoginLoader(false), [])

  const anyLockUp =
    isPinLocked ||
    !!pwLock ||
    isInitialPasswordLocked ||
    vaultKeyPromptNeeded ||
    (needsReauth && !shouldLoad && !user && !!localSession)
  const setLockActive = useAuthStore(s => s.setLockActive)
  useEffect(() => { setLockActive(anyLockUp) }, [anyLockUp, setLockActive])

  const showLogin = !shouldLoad && !user && !localSession && !isGuest
  return (
    <>
      {!shouldLoad && sessionReady && children}
      {showPostLoginLoader && <PostLoginLoader ready={sessionReady} onDone={handlePostLoginDone} />}
      {needsAcknowledgment && !shouldLoad && !isPasswordRecovery && (
        <UserAcknowledgment onAccept={handleAcceptAck} />
      )}
      {showLogin && <LoginScreen />}
      {needsReauth && !shouldLoad && !user && localSession && (
        <SessionReauthScreen email={localSession.email} />
      )}
      {isPinLocked && (
        <PinLockScreen onUnlock={handlePinUnlock} email={user?.email ?? localSession?.email} />
      )}
      {isInitialPasswordLocked && !isPinLocked && (user?.email || localSession?.email) && (
        <PasswordLockScreen
          onUnlock={() => {
            sessionStorage.setItem(INITIAL_PW_UNLOCKED_KEY, 'true')
            setIsInitialPasswordLocked(false)
          }}
          email={(user?.email ?? localSession?.email)!}
          reason="initial"
        />
      )}
      {pwLock && !isPinLocked && !isInitialPasswordLocked && (user?.email || localSession?.email) && (
        <PasswordLockScreen
          onUnlock={() => { setSessionUnlocked(); setPwLock(null) }}
          email={(user?.email ?? localSession?.email)!}
          reason={pwLock}
        />
      )}
      {vaultKeyPromptNeeded && !shouldLoad && !isPinLocked && !pwLock && !isInitialPasswordLocked && !needsReauth && (user?.email || localSession?.email) && (
        <PasswordLockScreen onUnlock={() => setVaultKeyPromptNeeded(false)} email={(user?.email ?? localSession?.email)!} reason="vault" />
      )}
      {isPasswordRecovery && anyLockUp && (user?.email || localSession?.email) && (
        <RecoveryPasswordSetScreen email={(user?.email ?? localSession?.email)!} />
      )}
      {needsPasswordSetup && !isPasswordRecovery && <SetPasswordScreen mode="setup" />}
    </>
  )
}
