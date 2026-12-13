
import type { CallMode } from './types'

export type CallSignalKind = 'offer' | 'answer' | 'ice' | 'hangup' | 'decline'

export interface CallSignalBody {
  callId: string
  k: CallSignalKind
  sdp?: RTCSessionDescriptionInit
  cand?: RTCIceCandidateInit
  mode?: CallMode
  callerName?: string
}

export interface IncomingCallSignal extends CallSignalBody {
  senderId: string
}

type Listener = (sig: IncomingCallSignal) => void

const listeners = new Set<Listener>()

export function onCallSignal(cb: Listener): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

export function emitCallSignal(sig: IncomingCallSignal): void {
  for (const l of [...listeners]) {
    try {
      l(sig)
    } catch {
    }
  }
}
