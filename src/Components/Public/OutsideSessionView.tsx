import { useState, useEffect, useRef, useCallback } from 'react'
import { X, RefreshCw, Radio } from 'lucide-react'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  generateOutsideSessionKeypair,
  registerOutsideSession,
  pollOutsideSession,
  ackOutsideSessionReplies,
  endOutsideSession,
  type OutsideSessionReply,
} from '../../lib/outsideSessionAnonService'
import { openSealed, type SealedPayload } from '../../lib/outsideSeal'
import { OutsideSessionCallView } from './OutsideSessionCallView'
import { AUTH_CARD } from '@/Components/AuthChrome'

interface OutsideSessionViewProps {
  supabase: SupabaseClient
  passcode: string

  passphrase: string
  requesterName: string
  clinicName: string

  onEnd: () => void
}

interface RenderedReply {
  id: string
  fromName: string
  text: string
  at: string
}

const POLL_MS = 3000

export function OutsideSessionView({
  supabase,
  passcode,
  passphrase,
  requesterName,
  clinicName,
  onEnd,
}: OutsideSessionViewProps) {
  const [phase, setPhase] = useState<'registering' | 'active' | 'ended' | 'failed'>('registering')
  const [replies, setReplies] = useState<RenderedReply[]>([])
  const [call, setCall] = useState<{ callId: string; offer: RTCSessionDescriptionInit; fromName: string } | null>(null)

  const sessionIdRef = useRef<string | null>(null)
  const privateKeyRef = useRef<CryptoKey | null>(null)
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const endedRef = useRef(false)

  const teardown = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current)
      pollTimerRef.current = null
    }
  }, [])

  const finish = useCallback((reason: 'ended' | 'failed') => {
    if (endedRef.current) return
    endedRef.current = true
    teardown()
    const sid = sessionIdRef.current

    if (sid) void endOutsideSession(supabase, sid).catch(() => {})
    setPhase(reason)
  }, [supabase, teardown])

  const onPoll = useCallback(async () => {
    const sid = sessionIdRef.current
    if (!sid || endedRef.current) return
    const res = await pollOutsideSession(supabase, sid)
    if (!res) return
    if (!res.active) {
      endedRef.current = true
      teardown()
      setPhase('ended')
      return
    }
    const pending: OutsideSessionReply[] = res.replies ?? []
    if (pending.length === 0) return

    const ackIds: string[] = []
    const fresh: RenderedReply[] = []
    const key = privateKeyRef.current
    for (const r of pending) {
      ackIds.push(r.reply_id)
      if (r.kind === 'outside-session-inbox-text' && r.sealed && key) {
        try {
          const text = await openSealed(key, r.sealed as SealedPayload)
          fresh.push({ id: r.reply_id, fromName: r.from_name ?? 'Medical section', text, at: r.created_at })
        } catch { }
      } else if (r.kind === 'outside-session-inbox-call-offer' && r.call_id && r.sdp) {
        const callId = r.call_id, offer = r.sdp, fromName = r.from_name ?? 'Medical section'
        setCall((cur) => cur ?? { callId, offer, fromName })
      } else if ((r.kind === 'outside-session-inbox-call-hangup' || r.kind === 'outside-session-inbox-call-cancel') && r.call_id) {
        const ended = r.call_id
        setCall((cur) => (cur && cur.callId === ended ? null : cur))
      }
    }
    if (fresh.length) {
      setReplies((prev) => {
        const have = new Set(prev.map((p) => p.id))
        const add = fresh.filter((f) => !have.has(f.id))
        return add.length ? [...prev, ...add] : prev
      })
    }
    void ackOutsideSessionReplies(supabase, sid, ackIds).catch(() => {})
  }, [supabase, teardown])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const kp = await generateOutsideSessionKeypair()
      if (cancelled) return
      privateKeyRef.current = kp.privateKey
      const res = await registerOutsideSession(supabase, passcode, passphrase, kp.publicKeyB64, requesterName)
      if (cancelled) return
      if (!res.ok) {
        setPhase('failed')
        return
      }
      sessionIdRef.current = res.data.session_id
      setPhase('active')
      pollTimerRef.current = setInterval(() => { void onPoll() }, POLL_MS)
    })()

    return () => {
      cancelled = true
      finish('ended')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const end = () => finish('ended')
    window.addEventListener('beforeunload', end)
    return () => window.removeEventListener('beforeunload', end)
  }, [finish])

  if (phase === 'failed') {
    return (
      <div className={`${AUTH_CARD} px-4 py-4`}>
        <p className="text-sm font-medium text-primary mb-1.5">Reply lane unavailable</p>
        <p className="text-[10pt] text-secondary leading-relaxed">
          Your message was delivered. A live reply session could not be opened — the medical
          section will follow up through the contact details you provided.
        </p>
        <div className="flex items-center justify-end pt-3">
          <button
            type="button"
            onClick={onEnd}
            className="shrink-0 h-9 px-4 rounded-full flex items-center justify-center bg-themeblue3 text-white text-[10pt] active:scale-95 transition-all"
          >
            Done
          </button>
        </div>
      </div>
    )
  }

  if (phase === 'ended') {
    return (
      <div className={`${AUTH_CARD} px-4 py-4`}>
        <p className="text-sm font-medium text-primary mb-1.5">Session ended</p>
        <p className="text-[10pt] text-secondary leading-relaxed">
          The reply session with {clinicName || 'the medical section'} has closed.
        </p>
        <div className="flex items-center justify-end pt-3">
          <button
            type="button"
            onClick={onEnd}
            className="shrink-0 h-9 px-4 rounded-full flex items-center justify-center bg-themeblue3 text-white text-[10pt] active:scale-95 transition-all"
          >
            Done
          </button>
        </div>
      </div>
    )
  }

  return (
    <>
      {call && sessionIdRef.current && (
        <OutsideSessionCallView
          supabase={supabase}
          sessionId={sessionIdRef.current}
          callId={call.callId}
          offer={call.offer}
          fromName={call.fromName}
          onEnded={() => setCall(null)}
        />
      )}
      <div className={AUTH_CARD}>
        <div className="px-4 py-3 border-b border-primary/6 bg-themewhite/30 flex items-center gap-2.5">
          {phase === 'registering' ? (
            <RefreshCw size={14} className="text-tertiary animate-spin shrink-0" />
          ) : (
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="absolute inline-flex h-full w-full rounded-full bg-themegreen opacity-60 animate-ping" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-themegreen" />
            </span>
          )}
          <div className="min-w-0">
            <p className="text-sm font-medium text-primary truncate">
              {phase === 'registering' ? 'Opening reply session…' : 'Session active'}
            </p>
            <p className="text-[9pt] text-tertiary truncate">
              {clinicName ? `${clinicName} can reply or call back` : 'The medical section can reply or call back'}
            </p>
          </div>
        </div>

        <div className="px-4 py-3">
          {replies.length === 0 ? (
            <p className="text-[10pt] text-tertiary leading-relaxed flex items-center gap-2">
              <Radio size={13} className="shrink-0" />
              Keep this page open to receive a reply or a call back.
            </p>
          ) : (
            <div className="space-y-2.5">
              {replies.map((r) => (
                <div key={r.id} className="rounded-xl bg-themewhite px-3 py-2">
                  <p className="text-[9pt] text-tertiary uppercase tracking-widest mb-0.5">{r.fromName}</p>
                  <p className="text-[11pt] text-primary leading-snug whitespace-pre-wrap break-words">{r.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-3 py-2 border-t border-primary/6">
          <button
            type="button"
            onClick={() => finish('ended')}
            className="shrink-0 h-9 px-4 rounded-full flex items-center gap-1.5 text-themeredred text-[10pt] active:scale-95 transition-all"
          >
            <X size={14} /> End session
          </button>
        </div>
      </div>
    </>
  )
}
