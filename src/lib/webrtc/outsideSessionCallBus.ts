
export interface OutsideRingbackRequest {
  sessionId: string
  outsidePub: string
  requesterName: string
}

export type OutsideCallSignal =
  | { kind: 'answer'; callId: string; sessionId: string; sdp: RTCSessionDescriptionInit }
  | { kind: 'decline'; callId: string; sessionId: string }
  | { kind: 'hangup'; callId: string; sessionId: string }

type ReqListener = (r: OutsideRingbackRequest) => void
type SigListener = (s: OutsideCallSignal) => void

const reqListeners = new Set<ReqListener>()
const sigListeners = new Set<SigListener>()

export function onRingbackRequest(cb: ReqListener): () => void {
  reqListeners.add(cb)
  return () => reqListeners.delete(cb)
}
export function requestRingback(r: OutsideRingbackRequest): void {
  for (const l of [...reqListeners]) { try { l(r) } catch { } }
}

export function onOutsideCallSignal(cb: SigListener): () => void {
  sigListeners.add(cb)
  return () => sigListeners.delete(cb)
}
export function emitOutsideCallSignal(s: OutsideCallSignal): void {
  for (const l of [...sigListeners]) { try { l(s) } catch { } }
}
