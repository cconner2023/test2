
export type OncallRingEvent =
  | {
      kind: 'ring'
      callId: string
      clinicId: string
      requesterName: string
      sdpOffer: RTCSessionDescriptionInit
    }
  | { kind: 'cancel'; callId: string }

type Listener = (e: OncallRingEvent) => void

const listeners = new Set<Listener>()

export function onOncallRing(cb: Listener): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

export function emitOncallRing(e: OncallRingEvent): void {
  for (const l of [...listeners]) {
    try {
      l(e)
    } catch {
    }
  }
}
