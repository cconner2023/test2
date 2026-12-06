import { useState, useEffect, useCallback } from 'react'
import { Check, X } from 'lucide-react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { DateTimeRow, combineDateTime } from './IntakePickers'
import { IntakeRejectDialog } from './IntakeRejectDialog'
import { LoadingOverlay } from '@/Components/primitives/LoadingOverlay'
import { StackBody } from '@/Components/primitives/StackBody'
import { AuthShell, AUTH_CARD, TAGLINE } from '@/Components/AuthChrome'
import { OncallCallView } from './OncallCallView'
import { OutsideSessionView } from './OutsideSessionView'
import { submitClusterMessage, submitEventIntake } from '../../lib/oncallAnonService'

interface IntakeFormProps {
  supabase: SupabaseClient

  initialPasscode: string
}

type Stage1State =
  | { kind: 'idle' }
  | { kind: 'resolving' }
  | {
      kind: 'resolved'
      clinicName: string
      oncallEnabled: boolean
      messageEnabled: boolean
      intakeEnabled: boolean
    }
  | { kind: 'unknown' }

type SubmitState =
  | { kind: 'idle' }
  | { kind: 'submitting' }
  | { kind: 'submitted' }
  | { kind: 'rejected' }

export function IntakeForm({ supabase, initialPasscode }: IntakeFormProps) {
  const [passcode, setPasscode] = useState(initialPasscode)
  const [passphrase, setPassphrase] = useState('')
  const [stage1, setStage1] = useState<Stage1State>({ kind: 'idle' })
  const [showStage2, setShowStage2] = useState(false)
  const [name, setName] = useState('')
  const [org, setOrg] = useState('')
  const [email, setEmail] = useState('')
  const [startDate, setStartDate] = useState('')
  const [startTime, setStartTime] = useState('')
  const [endDate, setEndDate] = useState('')
  const [endTime, setEndTime] = useState('')
  const [title, setTitle] = useState('')
  const [submit, setSubmit] = useState<SubmitState>({ kind: 'idle' })
  const [callActive, setCallActive] = useState(false)

  const [channel, setChannel] = useState<'event' | 'call' | 'message'>('event')

  const [messageActive, setMessageActive] = useState(false)
  const [messageBody, setMessageBody] = useState('')
  const [submittedVia, setSubmittedVia] = useState<'event' | 'message'>('event')

  const [replySession, setReplySession] = useState(false)
  const [dir, setDir] = useState<1 | -1>(1)

  const handleCallReject = useCallback(() => {
    setDir(-1)
    setCallActive(false)
    setShowStage2(false)
    setPasscode('')
    setPassphrase('')
    setStage1({ kind: 'idle' })
    setSubmit({ kind: 'rejected' })
  }, [])

  const resolveCode = useCallback(async (code: string) => {
    if (!code) { setStage1({ kind: 'idle' }); return }
    setStage1({ kind: 'resolving' })
    try {
      const { data, error } = await supabase.rpc('resolve_event_intake_code', { p_passcode: code })
      if (error || !data) {
        setStage1({ kind: 'unknown' })
        return
      }
      const resolved = data as {
        clinic_name?: string
        oncall_enabled?: boolean
        outside_message_enabled?: boolean
        intake_enabled?: boolean
      }

      const intakeEnabled = resolved.intake_enabled !== false
      const oncallEnabled = resolved.oncall_enabled === true
      const messageEnabled = resolved.outside_message_enabled === true

      setChannel(intakeEnabled ? 'event' : oncallEnabled ? 'call' : messageEnabled ? 'message' : 'event')
      setStage1({
        kind: 'resolved',
        clinicName: resolved.clinic_name ?? '',
        oncallEnabled,
        messageEnabled,
        intakeEnabled,
      })
    } catch {
      setStage1({ kind: 'unknown' })
    }
  }, [supabase])

  useEffect(() => {
    if (initialPasscode) resolveCode(initialPasscode)
  }, [initialPasscode, resolveCode])

  const onContinue = useCallback(() => {
    if (stage1.kind !== 'resolved') return
    if (passphrase.trim().length === 0) return

    if (channel === 'call' && stage1.oncallEnabled) {
      setDir(1)
      setCallActive(true)
      return
    }
    if (channel === 'message' && stage1.messageEnabled) {
      setDir(1)
      setMessageActive(true)
      return
    }

    if (stage1.intakeEnabled) { setDir(1); setShowStage2(true) }
  }, [stage1, passphrase, channel])

  const onSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault()
    if (stage1.kind !== 'resolved') return
    const startDt = combineDateTime(startDate, startTime)
    const endDt = combineDateTime(endDate, endTime)
    if (!startDt || !endDt) return
    setSubmit({ kind: 'submitting' })

    const ok = await submitEventIntake(supabase, {
      passcode,
      passphrase: passphrase.trim(),
      detail: {
        requester_name: name.trim(),
        requester_org: org.trim() || null,
        requester_email: email.trim(),
        requested_start: startDt.toISOString(),
        requested_end: endDt.toISOString(),
        title: title.trim(),
      },
    })
    if (!ok) {
      setSubmit({ kind: 'rejected' })

      setDir(-1)
      setShowStage2(false)
      setPasscode('')
      setPassphrase('')
      setStage1({ kind: 'idle' })
      return
    }
    setSubmittedVia('event')
    setDir(1)
    setSubmit({ kind: 'submitted' })
  }, [supabase, stage1, name, org, email, startDate, startTime, endDate, endTime, title, passcode, passphrase])

  const onSubmitMessage = useCallback(async () => {
    if (stage1.kind !== 'resolved') return
    if (name.trim().length === 0 || messageBody.trim().length === 0) return
    setSubmit({ kind: 'submitting' })
    const ok = await submitClusterMessage(supabase, {
      passcode,
      passphrase: passphrase.trim(),
      requesterName: name.trim(),
      body: messageBody.trim(),
    })
    if (!ok) {
      setDir(-1)
      setMessageActive(false)
      setPasscode('')
      setPassphrase('')
      setStage1({ kind: 'idle' })
      setSubmit({ kind: 'rejected' })
      return
    }
    setSubmittedVia('message')
    setDir(1)
    setMessageActive(false)
    setSubmit({ kind: 'idle' })

    setReplySession(true)
  }, [supabase, stage1, name, messageBody, passcode, passphrase])

  const deadLink = Boolean(initialPasscode) && stage1.kind === 'unknown'

  const stage1Ready = stage1.kind === 'resolved' && passphrase.trim().length > 0

  if (deadLink) {
    return (
      <Shell bare>
        <Glitch404 />
      </Shell>
    )
  }
  const stage2Ready =
    name.trim().length > 0 &&
    email.trim().length > 0 &&
    startDate.length > 0 &&
    startTime.length === 4 &&
    endDate.length > 0 &&
    endTime.length === 4 &&
    title.trim().length > 0

  const screen = replySession ? 'session'
    : submit.kind === 'submitted' ? 'done'
    : callActive ? 'call'
    : messageActive ? 'message'
    : showStage2 ? 'stage2'
    : 'stage1'

  const heroTitle =
    screen === 'done' ? (submittedVia === 'message' ? 'Message sent' : 'Request sent')
    : screen === 'session' ? 'Reply session'
    : screen === 'call' ? 'Request a call'
    : screen === 'message' ? 'Message'
    : screen === 'stage2' ? 'Event details'
    : stage1.kind === 'resolved' && stage1.clinicName ? stage1.clinicName
    : 'Verify unit'

  const onBack =
    screen === 'stage2' ? () => { setDir(-1); setShowStage2(false) }
    : screen === 'message' ? () => { setDir(-1); setMessageActive(false) }
    : undefined

  return (
    <Shell title={heroTitle} small={screen === 'done'} onBack={onBack}>
      <LoadingOverlay visible={submit.kind === 'submitting'} className="rounded-2xl" />

      <IntakeRejectDialog
        visible={submit.kind === 'rejected'}
        title="Submission rejected"
        subtitle="Verify the unit code and passphrase with your medical section POC."
        onDismiss={() => setSubmit({ kind: 'idle' })}
      />

      <StackBody screenKey={screen} dir={dir}>
        {screen === 'session' ? (
          <OutsideSessionView
            supabase={supabase}
            passcode={passcode}
            passphrase={passphrase.trim()}
            requesterName={name.trim()}
            clinicName={stage1.kind === 'resolved' ? stage1.clinicName : ''}
            onEnd={() => { setDir(1); setReplySession(false); setSubmit({ kind: 'submitted' }) }}
          />
        ) : screen === 'done' ? (
          <div className={`${AUTH_CARD} px-4 py-4`}>
            <p className="text-[10pt] text-secondary leading-relaxed">
              {submittedVia === 'message'
                ? 'Your message has been delivered to the medical section.'
                : <>Your event request has been delivered to the medical section. <span className="font-medium text-primary">{email}</span>.</>}
            </p>
          </div>
        ) : screen === 'call' ? (
          <OncallCallView
            supabase={supabase}
            passcode={passcode}
            passphrase={passphrase.trim()}
            clinicName={stage1.kind === 'resolved' ? stage1.clinicName : ''}
            onReject={handleCallReject}
            onClose={(callerName) => {
              setDir(callerName !== undefined ? 1 : -1)
              setCallActive(false)
              if (callerName !== undefined) { setName(callerName); setReplySession(true) }
            }}
          />
        ) : screen === 'message' ? (
          <form onSubmit={(e) => { e.preventDefault(); void onSubmitMessage() }}>
            <div className={AUTH_CARD}>
              {stage1.kind === 'resolved' && (
                <div className="px-4 py-2.5 border-b border-primary/6 bg-themewhite/30">
                  <p className="text-[9pt] text-tertiary uppercase tracking-widest">For</p>
                  <p className="text-sm font-medium text-primary">{stage1.clinicName}</p>
                </div>
              )}
              <Row>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name *"
                  className="w-full bg-transparent px-4 py-3 text-base md:text-sm text-primary placeholder:text-tertiary focus:outline-none"
                />
              </Row>
              <Row>
                <textarea
                  value={messageBody}
                  onChange={(e) => setMessageBody(e.target.value)}
                  placeholder="Message *"
                  rows={4}
                  maxLength={2000}
                  className="w-full bg-transparent px-4 py-3 text-base md:text-sm text-primary placeholder:text-tertiary focus:outline-none resize-none"
                />
              </Row>
              <div className="flex items-center justify-end gap-2 px-3 py-2">
                <button
                  type="button"
                  onClick={() => { setDir(-1); setMessageActive(false) }}
                  className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center text-tertiary active:scale-95 transition-all"
                >
                  <X size={16} />
                </button>
                {(() => {
                  const messageReady = name.trim().length > 0 && messageBody.trim().length > 0 && stage1.kind === 'resolved'
                  return (
                    <button
                      type="submit"
                      disabled={submit.kind === 'submitting' || !messageReady}
                      className={`shrink-0 h-9 rounded-full flex items-center justify-center bg-themeblue3 text-white overflow-hidden transition-all duration-300 ease-out active:scale-95 ${messageReady ? 'w-9 opacity-100' : 'w-0 opacity-0 pointer-events-none'}`}
                    >
                      <Check size={16} />
                    </button>
                  )
                })()}
              </div>
            </div>
          </form>
        ) : screen === 'stage2' ? (
          <form onSubmit={onSubmit}>
            <div className={AUTH_CARD}>
              {stage1.kind === 'resolved' && (
                <div className="px-4 py-2.5 border-b border-primary/6 bg-themewhite/30">
                  <p className="text-[9pt] text-tertiary uppercase tracking-widest">For</p>
                  <p className="text-sm font-medium text-primary">{stage1.clinicName}</p>
                </div>
              )}

              <Row>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name *"
                  required
                  className="w-full bg-transparent px-4 py-3 text-base md:text-sm text-primary placeholder:text-tertiary focus:outline-none"
                />
              </Row>
              <Row>
                <input
                  type="text"
                  value={org}
                  onChange={(e) => setOrg(e.target.value)}
                  placeholder="Organization"
                  className="w-full bg-transparent px-4 py-3 text-base md:text-sm text-primary placeholder:text-tertiary focus:outline-none"
                />
              </Row>
              <Row>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email *"
                  required
                  className="w-full bg-transparent px-4 py-3 text-base md:text-sm text-primary placeholder:text-tertiary focus:outline-none"
                />
              </Row>
              <DateTimeRow
                label="Start"
                date={startDate}
                time={startTime}
                onDateChange={setStartDate}
                onTimeChange={setStartTime}
              />
              <DateTimeRow
                label="End"
                date={endDate}
                time={endTime}
                onDateChange={setEndDate}
                onTimeChange={setEndTime}
                minDate={startDate}
              />
              <Row>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Event title *"
                  maxLength={120}
                  required
                  className="w-full bg-transparent px-4 py-3 text-base md:text-sm text-primary placeholder:text-tertiary focus:outline-none"
                />
              </Row>
              <div className="flex items-center justify-end gap-2 px-3 py-2">
                <button
                  type="button"
                  onClick={() => { setDir(-1); setShowStage2(false) }}
                  className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center text-tertiary active:scale-95 transition-all"
                >
                  <X size={16} />
                </button>
                <button
                  type="submit"
                  disabled={submit.kind === 'submitting' || !stage2Ready}
                  className={`shrink-0 h-9 rounded-full flex items-center justify-center bg-themeblue3 text-white overflow-hidden transition-all duration-300 ease-out active:scale-95 ${stage2Ready ? 'w-9 opacity-100' : 'w-0 opacity-0 pointer-events-none'}`}
                >
                  <Check size={16} />
                </button>
              </div>
            </div>
          </form>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); onContinue() }}>
            <div className={AUTH_CARD}>
              <Row>
                <input
                  type="text"
                  value={passcode}
                  onChange={(e) => { setPasscode(e.target.value); setStage1({ kind: 'idle' }) }}
                  onBlur={() => resolveCode(passcode)}
                  placeholder="Unit code *"
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full bg-transparent px-4 py-3 text-base md:text-sm text-primary placeholder:text-tertiary focus:outline-none font-mono tracking-widest"
                />
              </Row>

              {stage1.kind === 'resolving' && (
                <HintRow tone="muted">Checking…</HintRow>
              )}
              {stage1.kind === 'unknown' && (
                <HintRow tone="err">
                  No medical section is associated with this code. Confirm the code with your medical section POC.
                </HintRow>
              )}

              {stage1.kind === 'resolved' && (() => {
                const channels = [
                  ...(stage1.intakeEnabled ? [{ key: 'event' as const, label: 'Event request' }] : []),
                  ...(stage1.oncallEnabled ? [{ key: 'call' as const, label: 'Call' }] : []),
                  ...(stage1.messageEnabled ? [{ key: 'message' as const, label: 'Message' }] : []),
                ]

                if (channels.length === 0) {
                  return (
                    <HintRow tone="muted">
                      This medical section isn’t accepting outside submissions right now.
                    </HintRow>
                  )
                }

                return (
                  <>
                    <Row>
                      <input
                        type="text"
                        value={passphrase}
                        onChange={(e) => setPassphrase(e.target.value)}
                        placeholder="Passphrase *"
                        autoFocus
                        autoComplete="off"
                        spellCheck={false}
                        className="w-full bg-transparent px-4 py-3 text-base md:text-sm text-primary placeholder:text-tertiary focus:outline-none font-mono"
                      />
                    </Row>

                    {channels.length > 1 && channels.map(({ key, label }) => {
                      const selected = channel === key
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setChannel(key)}
                          className={`w-full flex items-center gap-3 py-2.5 px-4 text-left transition-colors active:scale-95 ${
                            selected
                              ? 'bg-themeblue3/8 border-l-2 border-l-themeblue3'
                              : 'hover:bg-secondary/5'
                          }`}
                        >
                          <span className="text-[10pt] font-medium text-primary truncate flex-1">{label}</span>
                          {selected && <Check size={14} className="text-themeblue2 shrink-0" />}
                        </button>
                      )
                    })}
                  </>
                )
              })()}

              <div className={`flex items-center justify-end gap-2 px-3 overflow-hidden transition-all duration-300 ease-out ${stage1Ready ? 'max-h-14 py-2 opacity-100' : 'max-h-0 py-0 opacity-0'}`}>
                <button
                  type="button"
                  onClick={() => setPassphrase('')}
                  className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center text-tertiary active:scale-95 transition-all"
                >
                  <X size={16} />
                </button>
                <button
                  type="submit"
                  className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center bg-themeblue3 text-white active:scale-95 transition-all"
                >
                  <Check size={16} />
                </button>
              </div>
            </div>
          </form>
        )}
      </StackBody>
    </Shell>
  )
}

export function Glitch404() {
  const BLUE = 'var(--color-themeblue2)'
  const RED = 'var(--color-themeredred)'
  const INK = 'var(--color-primary)'
  const BG = 'var(--color-themewhite3)'
  const CX = 120, CY = 110, R = 96, SW = 10

  const ringBands = [
    { y: 42, h: 11, dx: -14, c: BLUE },
    { y: 84, h: 7, dx: 16, c: RED },
    { y: 114, h: 12, dx: -18, c: BLUE },
    { y: 152, h: 8, dx: 13, c: RED },
    { y: 180, h: 12, dx: -10, c: BLUE },
  ]

  const ringCuts = [
    { y: 138, h: 4 },
  ]

  return (
    <div className="flex flex-col items-center justify-center select-none">
      <div className="relative w-full max-w-96 h-80">
        <svg viewBox="0 0 240 220" className="w-full h-full" fill="none">
          <defs>
            {ringBands.map((b, i) => (
              <clipPath key={i} id={`ringBand${i}`}>
                <rect x="0" y={b.y} width="240" height={b.h} />
              </clipPath>
            ))}
            <filter id="ringColorBlur" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2.2" />
            </filter>
          </defs>

          <g strokeWidth="3" strokeLinecap="round">
            <rect x="194" y="32" width="20" height="6" fill={BLUE} stroke="none" />
            <rect x="200" y="42" width="11" height="5" fill={RED} stroke="none" />
            <rect x="24" y="58" width="22" height="7" fill={RED} stroke="none" />
            <rect x="214" y="128" width="18" height="6" fill={RED} stroke="none" />
            <rect x="8" y="142" width="15" height="5" fill={BLUE} stroke="none" />
            <rect x="170" y="188" width="10" height="10" fill={BLUE} stroke="none" />
            <rect x="52" y="20" width="7" height="7" fill={RED} stroke="none" />
            <rect x="30" y="196" width="13" height="5" fill={BLUE} stroke="none" />
            <line x1="198" y1="178" x2="212" y2="178" stroke={RED} />
            <line x1="32" y1="168" x2="46" y2="168" stroke={BLUE} />
            <line x1="36" y1="174" x2="44" y2="174" stroke={BLUE} />
          </g>

          <g filter="url(#ringColorBlur)">
            <circle className="glitch-fringe-b" cx={CX} cy={CY} r={R} stroke={BLUE} strokeWidth={SW} />
            <circle className="glitch-fringe-r" cx={CX} cy={CY} r={R} stroke={RED} strokeWidth={SW} />
          </g>
          <circle className="glitch-ring" cx={CX} cy={CY} r={R} stroke={INK} strokeWidth={SW} />

          {ringBands.map((b, i) => (
            <g key={i} clipPath={`url(#ringBand${i})`}>
              <rect x="0" y={b.y} width="240" height={b.h} fill={BG} />
              <circle cx={CX} cy={CY} r={R} stroke={b.c} strokeWidth={SW} filter="url(#ringColorBlur)" transform={`translate(${b.dx},0)`} />
            </g>
          ))}

          {ringCuts.map((c, i) => (
            <rect key={i} x="0" y={c.y} width="240" height={c.h} fill={BG} />
          ))}
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span
            className="glitch-404 text-[56pt] font-semibold leading-none tracking-tight"
            style={{ color: INK, textShadow: `4px 0 ${BLUE}, -4px 0 ${RED}` }}
          >
            404
          </span>
          <div
            className="glitch-404-sub mt-2 text-[10pt] font-semibold tracking-[0.18em] lowercase"
            style={{ color: INK, textShadow: `1px 0 ${BLUE}, -1px 0 ${RED}` }}
          >
            page no longer exists
          </div>
        </div>
      </div>
    </div>
  )
}

export function Shell({ title, subtitle = TAGLINE, small = false, bare = false, onBack, children }: {
  title?: string
  subtitle?: React.ReactNode
  small?: boolean
  bare?: boolean
  onBack?: () => void
  children: React.ReactNode
}) {
  if (bare) {
    return (
      <div
        className="fixed inset-0 z-30 bg-themewhite dark:bg-themewhite3 overflow-x-hidden overflow-y-auto"
        style={{ paddingTop: 'var(--sat)', paddingBottom: 'var(--sab)' }}
      >
        <div className="min-h-full flex flex-col items-center justify-center px-5 py-8">
          <div className="w-full max-w-sm">{children}</div>
        </div>
      </div>
    )
  }
  return (
    <AuthShell title={title} subtitle={subtitle} smallMark={small} onBack={onBack}>
      {children}
    </AuthShell>
  )
}

function Row({ children }: { children: React.ReactNode }) {
  return <label className="block border-b border-primary/6 last:border-b-0">{children}</label>
}

function HintRow({ tone, children }: { tone: 'ok' | 'err' | 'muted'; children: React.ReactNode }) {
  const color =
    tone === 'ok' ? 'text-themegreen'
    : tone === 'err' ? 'text-themeredred'
    : 'text-tertiary'
  return (
    <div className={`px-4 py-2 text-[10pt] leading-relaxed border-b border-primary/6 ${color}`}>
      {children}
    </div>
  )
}

