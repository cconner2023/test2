import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act, cleanup } from '@testing-library/react'

vi.mock('../useAuth', () => ({ useAuth: () => ({ user: { id: 'me' } }) }))
const sendCallSignal = vi.fn(async () => undefined)
const context = { sendCallSignal }
vi.mock('../MessagesContext', () => ({ useMessagesContext: () => context }))
vi.mock('../../lib/oncallService', () => ({ fetchSelfOnCall: vi.fn(async () => false) }))
vi.mock('../../stores/useAuthStore', async () => {
  const { create } = await import('zustand')
  return { useAuthStore: create(() => ({ profile: { lastName: 'Test', allowCalls: true }, clinicId: null, surrogateClinicIds: [] })) }
})

import { useCall } from '../useCall'
import { useCallStore } from '../../stores/useCallStore'
import { emitCallSignal } from '../../lib/webrtc/callSignalBus'

class FakePeer {
  static last: FakePeer | null = null
  remoteDescription: unknown = null
  connectionState = 'new'
  onconnectionstatechange: (() => void) | null = null
  added: string[] = []
  constructor() { FakePeer.last = this }
  addTrack() {}
  close() {}
  async setRemoteDescription(d: unknown) { this.remoteDescription = d }
  async setLocalDescription() {}
  async createOffer() { return { type: 'offer', sdp: 'o' } }
  async createAnswer() { return { type: 'answer', sdp: 'a' } }
  async addIceCandidate(c: { candidate: string }) {
    if (!this.remoteDescription) throw new Error('no remote description')
    this.added.push(c.candidate)
  }
  go(state: string) { this.connectionState = state; this.onconnectionstatechange?.() }
}

const stop = vi.fn()
const stream = { getTracks: () => [{ stop }], getAudioTracks: () => [], getVideoTracks: () => [] }
const getUserMedia = vi.fn(async () => stream as unknown)
const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0) })

const offer = () => emitCallSignal({ callId: 'c1', k: 'offer', senderId: 'peer', sdp: { type: 'offer', sdp: 'o' } })
const ice = (c: string) => emitCallSignal({ callId: 'c1', k: 'ice', senderId: 'peer', cand: { candidate: c } })

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  FakePeer.last = null
  getUserMedia.mockImplementation(async () => stream)
  vi.stubGlobal('RTCPeerConnection', FakePeer)
  vi.stubGlobal('RTCSessionDescription', class { constructor(d: object) { Object.assign(this, d) } })
  vi.stubGlobal('RTCIceCandidate', class { constructor(d: object) { Object.assign(this, d) } })
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })
  useCallStore.getState().reset()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function connect() {
  const hook = renderHook(() => useCall())
  act(() => { offer() })
  act(() => hook.result.current.acceptCall())
  await flush()
  act(() => FakePeer.last!.go('connected'))
  return hook
}

describe('useCall', () => {
  it('applies candidates that arrive before the offer and before accept', async () => {
    const { result } = renderHook(() => useCall())
    act(() => { ice('early'); offer(); ice('ringing') })
    act(() => result.current.acceptCall())
    act(() => ice('during-init'))
    await flush()
    expect(FakePeer.last!.added).toEqual(['early', 'ringing', 'during-init'])
  })

  it('keeps the call and its start time through a short disconnect', async () => {
    await connect()
    const startedAt = useCallStore.getState().connectedAt
    act(() => FakePeer.last!.go('disconnected'))
    await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
    act(() => FakePeer.last!.go('connected'))
    await act(async () => { await vi.advanceTimersByTimeAsync(20000) })
    expect(useCallStore.getState().status).toBe('connected')
    expect(useCallStore.getState().connectedAt).toBe(startedAt)
  })

  it('ends the call after the disconnect grace period', async () => {
    await connect()
    act(() => FakePeer.last!.go('disconnected'))
    await act(async () => { await vi.advanceTimersByTimeAsync(10000) })
    expect(useCallStore.getState().endReason).toBe('Disconnected')
  })

  it('ends the call at once on failure', async () => {
    await connect()
    act(() => FakePeer.last!.go('failed'))
    expect(useCallStore.getState().endReason).toBe('Connection failed')
  })

  it('releases the microphone when the user hangs up during the permission prompt', async () => {
    let grant: (s: unknown) => void = () => {}
    getUserMedia.mockImplementation(() => new Promise((r) => { grant = r }))
    const { result } = renderHook(() => useCall())
    act(() => result.current.startCall({ userId: 'peer', displayName: 'Peer' }))
    act(() => result.current.hangUp())
    grant(stream)
    await flush()
    expect(stop).toHaveBeenCalled()
    expect(FakePeer.last).toBeNull()
    expect(useCallStore.getState().endReason).toBe('Call ended')
  })
})
