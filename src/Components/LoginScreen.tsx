import { useState, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { useSpring, animated } from '@react-spring/web'
import { Check, X, RefreshCw, ArrowLeft } from 'lucide-react'
import { DeviceLinkQrView } from './DeviceLinkQrView'
import { AuthShell, TAGLINE, AUTH_CARD as CARD } from './AuthChrome'
import { HudLoader } from '@/Components/primitives/HudLoader'
import { StackBody } from '@/Components/primitives/StackBody'
import { useAuthStore } from '../stores/useAuthStore'
import { signIn } from '../lib/authService'
import { supabase } from '../lib/supabase'
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import { TextInput, TextArea, PasswordInput } from '@/Components/primitives/FormInputs'
import { AccountRequestForm } from './Settings/AccountRequestForm'
import { submitSupportRequest } from '../lib/accountRequestService'
import { getRememberedEmail, forgetRememberedEmail } from '../lib/loginPrefill'
import { useIsMobile } from '@/Hooks/useIsMobile'

type View = 'signin' | 'forgot-email' | 'forgot-sent' | 'help' | 'request'
type LoginMode = 'password' | 'qr'

export const FORGOT_PREFILL_KEY = 'adtmc_forgot_prefill'

export function LoginScreen() {
  const continueAsGuest = useAuthStore(s => s.continueAsGuest)
  const isMobile = useIsMobile()

  const [view, setView] = useState<View>('signin')

  const [viewDir, setViewDir] = useState<1 | -1>(1)
  const [mode, setMode] = useState<LoginMode>('password')

  const [qrReady, setQrReady] = useState(false)

  const [remembered, setRemembered] = useState(() => getRememberedEmail())
  const [email, setEmail] = useState(remembered)
  const [password, setPassword] = useState('')
  const passwordRef = useRef<HTMLInputElement>(null)
  const [helpName, setHelpName] = useState('')
  const [helpEmail, setHelpEmail] = useState('')
  const [helpNotes, setHelpNotes] = useState('')
  const [helpSubmitted, setHelpSubmitted] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let pre: string | null = null
    try { pre = sessionStorage.getItem(FORGOT_PREFILL_KEY) } catch { }
    if (pre === null) return
    try { sessionStorage.removeItem(FORGOT_PREFILL_KEY) } catch { }
    setEmail(pre)
    setViewDir(1)
    setView('forgot-email')
  }, [])

  useEffect(() => {
    if (!import.meta.env.DEV) return
    const m = window.location.hash.match(/dev-login=([^&]+)/)
    if (!m) return
    try {
      const b64 = decodeURIComponent(m[1]).replace(/-/g, '+').replace(/_/g, '/')
      const { e, p } = JSON.parse(decodeURIComponent(escape(atob(b64))))
      if (e) setEmail(e)
      if (p) setPassword(p)
    } catch { }

    try { history.replaceState(null, '', window.location.pathname + window.location.search) } catch { }
  }, [])

  useEffect(() => {
    if (!remembered || isMobile) return
    passwordRef.current?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const openHelp = () => {
    setHelpSubmitted(false)
    setHelpEmail(prev => prev || email.trim() || remembered)
    go('help', 1)
  }

  const forgetIdentity = () => {
    forgetRememberedEmail()
    setRemembered('')
    setEmail('')
    setPassword('')
    setError(null)
  }

  const go = (next: View, dir: 1 | -1 = 1) => {
    setViewDir(dir)
    setView(next)
    setError(null)
  }

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault()
    if (mode !== 'password') return
    setLoading(true)
    setError(null)
    const result = await signIn(email, password)
    if (result.error) {
      setError(result.error.code === 'invalid_credentials' || result.error.message === 'Invalid login credentials'
        ? 'Incorrect email or password'
        : result.error.message)
      setPassword('')
    }
    setLoading(false)
    if (result.error) passwordRef.current?.focus()
  }

  const handleSendResetLink = async () => {
    if (!email.trim()) {
      setError('Enter your email address first.')
      return
    }
    setLoading(true)
    setError(null)

    const { error: sendError } = await supabase.functions.invoke('send-auth-email', {
      body: { kind: 'recovery', email: email.trim() },
    })
    if (sendError) {
      setError('Could not send the reset link. Please try again.')
    } else {
      go('forgot-sent', 1)
    }
    setLoading(false)
  }

  const switchMode = (next: LoginMode) => {
    if (next === mode) return
    if (next === 'qr') setQrReady(false)
    setMode(next)
    setPassword('')
    setError(null)
  }

  const backToSignin = () => {
    switchMode('password')
    go('signin', -1)
  }

  const handleSupportSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)
    const result = await submitSupportRequest(helpName, helpEmail, helpNotes)
    if (result.success) {
      setHelpSubmitted(true)
    } else {
      setError(result.error || 'Failed to submit request')
    }
    setLoading(false)
  }

  const title = view === 'signin' ? (remembered ? 'Welcome back' : '')
    : view === 'help' ? 'Contact support'
    : view === 'request' ? 'Request account'
    : 'Reset password'
  const subtitle: ReactNode = view === 'signin'
    ? (remembered && mode === 'password'
      ? (
        <span className="inline-flex items-baseline gap-2 min-w-0 max-w-full">
          <span className="truncate">{remembered}</span>
          <button
            type="button"
            onClick={forgetIdentity}
            className="shrink-0 text-themeblue2 dark:text-themeblue1 hover:underline active:scale-95 transition-transform"
          >
            Not you?
          </button>
        </span>
      )
      : TAGLINE)
    : null

  return (
    <AuthShell
      title={title}
      subtitle={subtitle}
      smallMark={view === 'request'}
      onBack={view !== 'signin' ? backToSignin : undefined}
    >
      {error && view !== 'signin' && <div className="mb-3"><ErrorDisplay message={error} /></div>}

      <StackBody screenKey={view} dir={viewDir}>

        {view === 'signin' && (
          <div>
            <form onSubmit={handleSignIn}>
              <HudCardMorph morphKey={mode} ready={mode === 'password' || qrReady}>
                <div className="px-3 pt-3 pb-2 border-b border-primary/6">
                  <div className="relative flex p-0.5 rounded-full bg-themewhite dark:bg-themewhite3">
                    <div className={`absolute inset-y-0.5 left-0.5 w-[calc(50%-2px)] rounded-full bg-themeblue3 shadow-sm transition-transform duration-200 ease-out ${mode === 'qr' ? 'translate-x-full' : 'translate-x-0'}`} />
                    {(['password', 'qr'] as LoginMode[]).map(m => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => switchMode(m)}
                        className={`relative flex-1 py-1.5 text-[9pt] font-medium rounded-full transition-colors duration-200 active:scale-95 ${mode === m
                          ? 'text-white'
                          : 'text-tertiary hover:text-tertiary'
                        }`}
                      >
                        {m === 'password' ? 'Password' : 'Link Device'}
                      </button>
                    ))}
                  </div>
                </div>

                {mode === 'password' ? (
                  <div>
                    <TextInput
                      value={email}
                      onChange={setEmail}
                      type="email"
                      inputMode="email"
                      placeholder="Email *"
                      name="email"
                      autoComplete="username"
                      required
                    />
                    <PasswordInput
                      value={password}
                      onChange={(v) => { setPassword(v); if (error) setError(null) }}
                      placeholder="Password *"
                      name="password"
                      autoComplete="current-password"
                      inputRef={passwordRef}
                      invalid={!!error}
                      hint={error}
                    />
                    <div className={`flex items-center justify-end gap-2 px-3 overflow-hidden transition-all duration-300 ease-out ${email.trim() && password ? 'max-h-14 py-2 opacity-100' : 'max-h-0 py-0 opacity-0'
                    }`}>
                      <button
                        type="button"
                        onClick={() => { setEmail(remembered); setPassword(''); setError(null) }}
                        className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center text-tertiary active:scale-95 transition-all"
                      >
                        <X size={16} />
                      </button>
                      <button
                        type="submit"
                        disabled={loading}
                        className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center bg-themeblue3 text-white disabled:opacity-30 active:scale-95 transition-all"
                      >
                        {loading ? <RefreshCw size={14} className="animate-spin" /> : <Check size={16} />}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="px-4 py-3">
                    <DeviceLinkQrView onSettledChange={setQrReady} />
                  </div>
                )}
              </HudCardMorph>

              {mode === 'password' && (
                <div className="flex items-center justify-end mt-2 px-1">
                  <button
                    type="button"
                    onClick={() => go('forgot-email', 1)}
                    className="text-[10pt] text-themeblue2 dark:text-themeblue1 hover:underline active:scale-95 transition-transform"
                  >
                    Forgot password?
                  </button>
                </div>
              )}
            </form>

            <SigninFooter onGuest={continueAsGuest} onRequest={() => go('request', 1)} onHelp={openHelp} />
          </div>
        )}

        {view === 'forgot-email' && (
          <div>
            <div className={CARD}>
              <p className="px-4 pt-3 pb-2 text-[10pt] text-secondary leading-relaxed border-b border-primary/6">
                Enter your email - if an account exists you'll receive a password reset link. Open it on this device to set a new password.
              </p>
              <TextInput
                value={email}
                onChange={setEmail}
                type="email"
                inputMode="email"
                placeholder="Email"
                name="email"
                autoComplete="username"
              />
              <div className="flex items-center justify-end gap-2 px-3 py-2">
                <button
                  type="button"
                  onClick={() => go('signin', -1)}
                  className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center text-tertiary active:scale-95 transition-all"
                >
                  <X size={16} />
                </button>
                <button
                  type="button"
                  onClick={handleSendResetLink}
                  disabled={loading}
                  className={`shrink-0 h-9 rounded-full flex items-center justify-center bg-themeblue3 text-white overflow-hidden transition-all duration-300 ease-out active:scale-95 ${email.trim() ? 'w-9 opacity-100' : 'w-0 opacity-0 pointer-events-none'}`}
                >
                  {loading ? <RefreshCw size={14} className="animate-spin" /> : <Check size={16} />}
                </button>
              </div>
            </div>
            <SigninFooter onGuest={continueAsGuest} onRequest={() => go('request', 1)} onHelp={openHelp} />
          </div>
        )}

        {view === 'forgot-sent' && (
          <div>
            <div className={CARD}>
              <p className="px-4 pt-3 pb-3 text-[10pt] text-secondary leading-relaxed border-b border-primary/6">
                If an account exists for <span className="font-medium text-primary">{email}</span>, a password reset link is on its way. Open it on this device to set a new password — the link expires in 24 hours.
              </p>
              <div className="flex items-center justify-between gap-2 px-3 py-2">
                <button
                  type="button"
                  onClick={() => go('signin', -1)}
                  className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center bg-themeblue3 text-white active:scale-95 transition-all"
                >
                  <ArrowLeft size={16} />
                </button>
                <button
                  type="button"
                  onClick={handleSendResetLink}
                  disabled={loading}
                  className="shrink-0 flex items-center gap-1.5 h-9 px-3 rounded-full text-[9pt] font-medium text-tertiary disabled:opacity-30 active:scale-95 transition-all"
                >
                  <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                  Resend
                </button>
              </div>
            </div>
            <SigninFooter onGuest={continueAsGuest} onRequest={() => go('request', 1)} onHelp={openHelp} />
          </div>
        )}

        {view === 'help' && (
          <div>
            {helpSubmitted ? (
              <>
                <div className={`${CARD} px-4 py-3`}>
                  <p className="text-[10pt] text-secondary">
                    We'll review your message and get back to you at {helpEmail}.
                  </p>
                </div>
                <button onClick={() => go('signin', -1)} className="w-full text-[10pt] text-themeblue2 dark:text-themeblue1 hover:underline mt-3 active:scale-95 transition-transform">
                  Back to sign in
                </button>
              </>
            ) : (
              <form onSubmit={handleSupportSubmit}>
                <div className={CARD}>
                  <p className="px-4 pt-3 pb-2 text-[10pt] text-secondary leading-relaxed border-b border-primary/6">
                    No account needed to reach us. Describe what happened and we'll reply to the address below — include the error text if you saw one.
                  </p>
                  <TextInput
                    value={helpName}
                    onChange={setHelpName}
                    placeholder="Your name *"
                    name="name"
                    autoComplete="name"
                    required
                  />
                  <TextInput
                    value={helpEmail}
                    onChange={setHelpEmail}
                    type="email"
                    inputMode="email"
                    placeholder="Email *"
                    name="email"
                    autoComplete="email"
                    required
                  />
                  <TextArea
                    value={helpNotes}
                    onChange={setHelpNotes}
                    placeholder="How can we help? *"
                    required
                    rows={3}
                  />
                  <div className="flex items-center justify-end gap-2 px-3 py-2">
                    <button
                      type="button"
                      onClick={() => go('signin', -1)}
                      className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center text-tertiary active:scale-95 transition-all"
                    >
                      <X size={16} />
                    </button>
                    <button
                      type="submit"
                      disabled={loading}
                      className={`shrink-0 h-9 rounded-full flex items-center justify-center bg-themeblue3 text-white overflow-hidden transition-all duration-300 ease-out active:scale-95 ${helpName.trim() && helpEmail.trim() && helpNotes.trim() ? 'w-9 opacity-100' : 'w-0 opacity-0 pointer-events-none'}`}
                    >
                      {loading ? <RefreshCw size={14} className="animate-spin" /> : <Check size={16} />}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        )}

        {view === 'request' && (
          <AccountRequestForm
            onBack={backToSignin}
            initialEmail={email.trim()}
            onSignIn={(addr) => { setEmail(addr); backToSignin() }}
          />
        )}

      </StackBody>
    </AuthShell>
  )
}

function HudCardMorph({ morphKey, ready = true, children }: { morphKey: string; ready?: boolean; children: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null)
  const innerRef = useRef<HTMLDivElement>(null)
  const shownKey = useRef(morphKey)

  const HUD = 88
  const PUCK_W = 140
  const PUCK_H = HUD + 56
  const cfg = { tension: 210, friction: 24 }

  const [active, setActive] = useState(false)

  const [collapsed, setCollapsed] = useState(false)

  const [fullW, setFullW] = useState(0)
  const [contentH, setContentH] = useState(0)

  const HUD_MIN_DWELL_MS = 1400
  const [dwellDone, setDwellDone] = useState(false)

  useEffect(() => {
    if (morphKey === shownKey.current) return
    shownKey.current = morphKey
    setFullW(rootRef.current?.offsetWidth ?? 0)
    setActive(true)
    setCollapsed(true)
    setDwellDone(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [morphKey])

  useEffect(() => {
    if (!collapsed) return
    const t = window.setTimeout(() => setDwellDone(true), HUD_MIN_DWELL_MS)
    return () => window.clearTimeout(t)
  }, [collapsed])

  useEffect(() => {
    if (collapsed && ready && dwellDone) setCollapsed(false)
  }, [collapsed, ready, dwellDone])

  useLayoutEffect(() => {
    if (!active) return
    const el = innerRef.current
    if (!el) return
    const measure = () => setContentH(el.offsetHeight)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [active])

  const morph = useSpring({
    width: collapsed ? PUCK_W : (fullW || PUCK_W),
    height: collapsed ? PUCK_H : (contentH || PUCK_H),
    config: cfg,
    onRest: () => { if (!collapsed) setActive(false) },
  })
  const hudFade = useSpring({
    from: { opacity: 0, scale: 1 },
    opacity: collapsed ? 1 : 0,
    scale: collapsed ? 1 : 1.08,
    config: cfg,
  })

  const contentFade = useSpring({
    opacity: collapsed ? 0 : 1,
    immediate: collapsed,
    delay: collapsed ? 0 : 90,
    config: cfg,
  })

  return (
    <div ref={rootRef} className="w-full">
      <animated.div
        className={`${CARD} relative mx-auto`}
        style={active ? { width: morph.width, height: morph.height } : undefined}
      >
        <animated.div
          ref={innerRef}
          style={active ? { width: fullW, opacity: contentFade.opacity } : undefined}
        >
          {children}
        </animated.div>
        {active && (
          <animated.div
            className="absolute inset-0 flex items-center justify-center"
            style={{
              opacity: hudFade.opacity,
              transform: hudFade.scale.to((v) => `scale(${v})`),
              pointerEvents: 'none',
            }}
          >
            <HudLoader size={HUD} />
          </animated.div>
        )}
      </animated.div>
    </div>
  )
}

function SigninFooter({ onGuest, onRequest, onHelp }: { onGuest: () => void; onRequest: () => void; onHelp: () => void }) {
  return (
    <>
      <div className="flex items-center gap-3 my-4 text-[10pt] text-secondary">
        <div className="flex-1 border-t border-themeblue3/15" />
        or
        <div className="flex-1 border-t border-themeblue3/15" />
      </div>

      <div className="flex gap-3">
        <button
          onClick={onGuest}
          className="flex-1 px-4 py-3 rounded-full border border-themeblue3/10 bg-themewhite2/60 backdrop-blur-sm shadow-xs text-primary text-sm
                 font-medium active:scale-95 transition-all"
        >
          Continue as Guest
        </button>
        <button
          onClick={onRequest}
          className="flex-1 px-4 py-3 rounded-full border border-themeblue3/10 bg-themewhite2/60 backdrop-blur-sm shadow-xs text-primary text-sm
                 font-medium active:scale-95 transition-all"
        >
          Request Account
        </button>
      </div>

      <button
        onClick={onHelp}
        className="w-full text-[10pt] text-center text-themeblue2 dark:text-themeblue1 hover:underline mt-1.5 active:scale-95 transition-transform"
      >
        Need help? Contact support
      </button>
    </>
  )
}
