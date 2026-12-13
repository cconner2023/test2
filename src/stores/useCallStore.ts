
import { create } from 'zustand'
import type { CallStatus, CallDirection, CallMode, CallPeer } from '../lib/webrtc/types'

interface CallState {
  status: CallStatus
  direction: CallDirection | null
  peer: CallPeer | null
  connectedAt: number | null
  endReason: string | null
  isMuted: boolean
  callMode: CallMode
  isVideoOff: boolean
}

interface CallActions {
  startRinging: (direction: CallDirection, peer: CallPeer, callMode?: CallMode) => void
  setConnecting: () => void
  setConnected: () => void
  endCall: (reason: string) => void
  toggleMute: () => void
  toggleVideo: () => void
  reset: () => void
}

const initialState: CallState = {
  status: 'idle',
  direction: null,
  peer: null,
  connectedAt: null,
  endReason: null,
  isMuted: false,
  callMode: 'audio',
  isVideoOff: false,
}

const VOICEMAIL_REASONS = new Set(['No answer', 'Call declined', 'Failed to connect', 'Connection failed'])

export const useCallStore = create<CallState & CallActions>()((set, get) => ({
  ...initialState,

  startRinging: (direction, peer, callMode) => {
    set({ status: 'ringing', direction, peer, connectedAt: null, endReason: null, isMuted: false, callMode: callMode ?? 'audio', isVideoOff: false })
  },

  setConnecting: () => {
    set({ status: 'connecting' })
  },

  setConnected: () => {
    set({ status: 'connected', connectedAt: Date.now() })
  },

  endCall: (reason) => {
    const st = get()
    set({ status: 'ended', endReason: reason })
    const canVoicemail = st.direction === 'outgoing' && st.connectedAt === null && VOICEMAIL_REASONS.has(reason)
    if (canVoicemail) return
    setTimeout(() => {
      set((state) => (state.status === 'ended' ? initialState : state))
    }, 2000)
  },

  toggleMute: () => {
    set((state) => ({ isMuted: !state.isMuted }))
  },

  toggleVideo: () => {
    set((state) => ({ isVideoOff: !state.isVideoOff }))
  },

  reset: () => {
    set(initialState)
  },
}))

export const selectIsInCall = (state: CallState) =>
  state.status === 'ringing' || state.status === 'connecting' || state.status === 'connected'

export const selectShowCallUI = (state: CallState) => state.status !== 'idle'

export const selectCanLeaveVoicemail = (state: CallState) =>
  state.status === 'ended' &&
  state.direction === 'outgoing' &&
  state.connectedAt === null &&
  !!state.endReason &&
  VOICEMAIL_REASONS.has(state.endReason)
