import { useState, useEffect, useCallback, useRef } from 'react'
import { REALTIME_SUBSCRIBE_STATES } from '@supabase/realtime-js'
import { supabase } from '../lib/supabase'
import { generateHandoffKeypair, openHandoffSealed, sealToHandoffPub, type HandoffSealed } from '../lib/deviceHandoffSeal'
import { downloadAndApplyHandoff, prepareAndUploadHandoff } from '../lib/deviceHandoff'
import { holdLinkExchange, resolveForeignLink, releaseLinkGate } from '../lib/authLinkGate'
import { loadLocalSessionSync } from '../stores/useAuthStore'

export type LinkeeStatus = 'waiting' | 'receiving' | 'error'
export type ChannelState = 'connecting' | 'ready' | 'error'

export function useLinkeeChannel() {
  const [channelId, setChannelId] = useState(() => crypto.randomUUID())
  const [status, setStatus] = useState<LinkeeStatus>('waiting')
  const [error, setError] = useState<string | null>(null)
  const [channelState, setChannelState] = useState<ChannelState>('connecting')

  const [handoffPublicKey, setHandoffPublicKey] = useState<string | null>(null)
  const handoffPrivateKeyRef = useRef<CryptoKey | null>(null)

  const regenerate = useCallback(() => {
    setChannelId(crypto.randomUUID())
    setStatus('waiting')
    setError(null)
    setChannelState('connecting')
    setHandoffPublicKey(null)
    handoffPrivateKeyRef.current = null
  }, [])

  useEffect(() => {
    let cancelled = false
    setHandoffPublicKey(null)
    handoffPrivateKeyRef.current = null
    generateHandoffKeypair()
      .then((kp) => {
        if (cancelled) return
        handoffPrivateKeyRef.current = kp.privateKey
        setHandoffPublicKey(kp.publicKeyB64)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [channelId])

  useEffect(() => {
    setChannelState('connecting')
    const channel = supabase.channel(`device-link:${channelId}`)

    channel
      .on('broadcast', { event: 'credentials' }, async ({ payload }) => {

        const priv = handoffPrivateKeyRef.current
        const sealed = (payload as { sealed?: HandoffSealed } | null)?.sealed
        if (!priv || !sealed) return
        let creds: { access_token: string; refresh_token: string }
        try {
          creds = JSON.parse(await openHandoffSealed(priv, sealed))
        } catch {
          return
        }
        setStatus('receiving')

        const incumbent = loadLocalSessionSync()
        if (incumbent) {
          const { data: prior } = await supabase.auth.getSession()
          holdLinkExchange(
            { userId: incumbent.userId, email: incumbent.email },
            prior.session
              ? { access_token: prior.session.access_token, refresh_token: prior.session.refresh_token }
              : null,
          )
        }
        const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
          access_token: creds.access_token,
          refresh_token: creds.refresh_token,
        })
        if (sessionError) {
          if (incumbent) releaseLinkGate()
          setStatus('error')
          setError(sessionError.message)
          return
        }
        if (incumbent) {
          if (sessionData?.user && sessionData.user.id !== incumbent.userId) {

            resolveForeignLink({
              userId: sessionData.user.id,
              email: sessionData.user.email ?? '',
              kind: 'magiclink',
            })
            return
          }
          releaseLinkGate()
        }

        const uid = sessionData?.user?.id
        if (uid) {
          void downloadAndApplyHandoff(uid, channelId, priv)
        }
      })
      .subscribe((subStatus, err) => {
        if (subStatus === REALTIME_SUBSCRIBE_STATES.SUBSCRIBED) {
          setChannelState('ready')
        } else if (
          subStatus === REALTIME_SUBSCRIBE_STATES.CHANNEL_ERROR ||
          subStatus === REALTIME_SUBSCRIBE_STATES.TIMED_OUT
        ) {
          setChannelState('error')
          setStatus('error')
          setError(err?.message ?? 'Connection failed — tap to try again')
        }
      })

    return () => { supabase.removeChannel(channel) }
  }, [channelId])

  return { channelId, status, error, channelState, regenerate, handoffPublicKey }
}

export function useLinkerBroadcast() {
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [broadcastError, setBroadcastError] = useState<string | null>(null)

  const broadcast = useCallback(async (channelId: string, linkeePubB64?: string) => {
    setSending(true)
    setSent(false)
    setBroadcastError(null)

    const { data: { session } } = await supabase.auth.getSession()
    if (!session) {
      setSending(false)
      setBroadcastError('No active session')
      return
    }

    if (!linkeePubB64) {
      setSending(false)
      setBroadcastError('This code is out of date. Ask the other device to show a new one.')
      return
    }
    let sealedCreds: HandoffSealed
    try {
      sealedCreds = await sealToHandoffPub(
        linkeePubB64,
        JSON.stringify({ access_token: session.access_token, refresh_token: session.refresh_token }),
      )
    } catch {
      setSending(false)
      setBroadcastError('This code could not be read. Ask the other device to show a new one.')
      return
    }

    if (session.user?.id) {
      await prepareAndUploadHandoff(session.user.id, channelId, linkeePubB64).catch(() => null)
    }

    await new Promise<void>((resolve) => {
      const channel = supabase.channel(`device-link:${channelId}`)

      channel.subscribe(async (status) => {
        if (status !== REALTIME_SUBSCRIBE_STATES.SUBSCRIBED) return

        const sendResult = await channel.send({
          type: 'broadcast',
          event: 'credentials',
          payload: { sealed: sealedCreds },
        })

        await supabase.removeChannel(channel)

        if (sendResult === 'ok') {
          setSent(true)
        } else {
          setBroadcastError('Failed to send. Is the other device still waiting?')
        }
        setSending(false)
        resolve()
      })
    })
  }, [])

  return { broadcast, sending, sent, broadcastError }
}
