
import { RTC_CONFIG } from './types'

const GATHER_TIMEOUT_MS = 3000

function waitForGathering(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve()
  return new Promise((resolve) => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      pc.removeEventListener('icegatheringstatechange', onChange)
      resolve()
    }
    const onChange = () => {
      if (pc.iceGatheringState === 'complete') finish()
    }
    pc.addEventListener('icegatheringstatechange', onChange)
    setTimeout(finish, GATHER_TIMEOUT_MS)
  })
}

export interface OncallPeer {
  init: (callbacks: {
    onTrack: (stream: MediaStream) => void
    onConnectionStateChange: (state: RTCPeerConnectionState) => void
  }) => Promise<MediaStream>
  createOffer: () => Promise<RTCSessionDescriptionInit>
  createAnswer: (offer: RTCSessionDescriptionInit) => Promise<RTCSessionDescriptionInit>
  acceptAnswer: (answer: RTCSessionDescriptionInit) => Promise<void>
  setMuted: (muted: boolean) => void
  cleanup: () => void
}

export function createOncallPeer(): OncallPeer {
  let pc: RTCPeerConnection | null = null
  let localStream: MediaStream | null = null
  let closed = false

  return {
    init: async (callbacks) => {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
      if (closed) {
        for (const track of stream.getTracks()) track.stop()
        throw new Error('Call ended before media was ready')
      }
      localStream = stream
      pc = new RTCPeerConnection(RTC_CONFIG)
      for (const track of localStream.getTracks()) pc.addTrack(track, localStream)
      pc.ontrack = (e) => callbacks.onTrack(e.streams[0])
      pc.onconnectionstatechange = () => {
        if (pc) callbacks.onConnectionStateChange(pc.connectionState)
      }
      return localStream
    },

    createOffer: async () => {
      if (!pc) throw new Error('peer not initialized')
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      await waitForGathering(pc)
      return pc.localDescription?.toJSON() ?? offer
    },

    createAnswer: async (offer) => {
      if (!pc) throw new Error('peer not initialized')
      await pc.setRemoteDescription(new RTCSessionDescription(offer))
      const answer = await pc.createAnswer()
      await pc.setLocalDescription(answer)
      await waitForGathering(pc)
      return pc.localDescription?.toJSON() ?? answer
    },

    acceptAnswer: async (answer) => {
      if (!pc) throw new Error('peer not initialized')
      await pc.setRemoteDescription(new RTCSessionDescription(answer))
    },

    setMuted: (muted) => {
      if (!localStream) return
      for (const track of localStream.getAudioTracks()) track.enabled = !muted
    },

    cleanup: () => {
      closed = true
      if (localStream) {
        for (const track of localStream.getTracks()) track.stop()
        localStream = null
      }
      if (pc) {
        pc.ontrack = null
        pc.onconnectionstatechange = null
        pc.close()
        pc = null
      }
    },
  }
}
