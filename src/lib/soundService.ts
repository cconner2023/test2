const SOUNDS_KEY = 'messageSoundsEnabled'

export function isMessageSoundsEnabled(): boolean {
  try { return localStorage.getItem(SOUNDS_KEY) !== 'false' } catch { return true }
}

export function setMessageSoundsEnabled(enabled: boolean): void {
  try { localStorage.setItem(SOUNDS_KEY, String(enabled)) } catch { /* noop */ }
}

let ctx: AudioContext | null = null
let clickBuffer: AudioBuffer | null = null

function getContext(): AudioContext | null {
  try {
    if (!ctx) ctx = new AudioContext()
    if (ctx.state === 'suspended') ctx.resume()
    return ctx
  } catch {
    return null
  }
}

function getClickBuffer(ac: AudioContext): AudioBuffer {
  if (!clickBuffer || clickBuffer.sampleRate !== ac.sampleRate) {
    const frames = Math.max(1, Math.floor(ac.sampleRate * 0.012))
    const buf = ac.createBuffer(1, frames, ac.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < frames; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / frames, 3)
    }
    clickBuffer = buf
  }
  return clickBuffer
}

function transient(ac: AudioContext, at: number, peak: number): void {
  const src = ac.createBufferSource()
  src.buffer = getClickBuffer(ac)

  const band = ac.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.setValueAtTime(950, at)
  band.Q.setValueAtTime(0.9, at)

  const gain = ac.createGain()
  gain.gain.setValueAtTime(peak, at)

  src.connect(band)
  band.connect(gain)
  gain.connect(ac.destination)
  src.start(at)
}

function thud(ac: AudioContext, at: number, from: number, to: number, dur: number, peak: number): void {
  const osc = ac.createOscillator()
  const lp = ac.createBiquadFilter()
  const gain = ac.createGain()

  osc.type = 'triangle'
  osc.frequency.setValueAtTime(from, at)
  if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, at + dur)

  lp.type = 'lowpass'
  lp.frequency.setValueAtTime(775, at)
  lp.Q.setValueAtTime(0.5, at)

  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.linearRampToValueAtTime(peak, at + 0.016)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur)

  osc.connect(lp)
  lp.connect(gain)
  gain.connect(ac.destination)

  osc.start(at)
  osc.stop(at + dur + 0.02)
}

export function playSendSound(): void {
  try {
    if (!isMessageSoundsEnabled()) return
    const ac = getContext()
    if (!ac) return

    const t = ac.currentTime
    thud(ac, t, 220, 165, 0.08, 0.19)
    transient(ac, t, 0.061)
  } catch {
    /* noop */
  }
}

export function playReceiveSound(): void {
  try {
    if (!isMessageSoundsEnabled()) return
    const ac = getContext()
    if (!ac) return

    const t = ac.currentTime
    thud(ac, t, 147, 147, 0.12, 0.173)
    transient(ac, t, 0.082)
    thud(ac, t + 0.09, 196, 196, 0.12, 0.156)
    transient(ac, t + 0.09, 0.074)
  } catch {
    /* noop */
  }
}
