const SOUNDS_KEY = 'messageSoundsEnabled'

export function isMessageSoundsEnabled(): boolean {
  try { return localStorage.getItem(SOUNDS_KEY) !== 'false' } catch { return true }
}

export function setMessageSoundsEnabled(enabled: boolean): void {
  try { localStorage.setItem(SOUNDS_KEY, String(enabled)) } catch { }
}

const PING_HZ = 180
const PING_ATTACK = 0.0105
const PING_DECAY = 0.4
const PING_GAIN = 0.34
const PING_HARMONICS = 0.06
const PARTIALS: Array<[number, number]> = [
  [1, 1],
  [2, PING_HARMONICS * 0.35],
  [3, PING_HARMONICS * 0.5],
  [5, PING_HARMONICS * 0.22],
]

const RECEIVE_GRID = 0.09
const RECEIVE_LEVELS = [1, 0.602560, 0.442588, 0.324846]

const BED_GAIN = 0.015
const BED_SPACING = 37.5
const BED_TREMOLO = 7.1
const BED_LENGTH = 0.42
const BED_LEVELS = [0.5, 0.35, 0.38, 0.8, 1, 0.42, 0.26, 0.24, 0.26, 0.14]

let ctx: AudioContext | null = null

function getContext(): AudioContext | null {
  try {
    if (!ctx) ctx = new AudioContext()
    if (ctx.state === 'suspended') ctx.resume()
    return ctx
  } catch {
    return null
  }
}

function ping(ac: AudioContext, at: number, level: number): void {
  const peak = PING_GAIN * level
  if (peak <= 0) return

  for (const [mult, amp] of PARTIALS) {
    if (amp <= 0) continue
    const osc = ac.createOscillator()
    const gain = ac.createGain()

    osc.type = 'sine'
    osc.frequency.setValueAtTime(PING_HZ * mult, at)

    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.linearRampToValueAtTime(peak * amp, at + PING_ATTACK)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + PING_DECAY)

    osc.connect(gain)
    gain.connect(ac.destination)

    osc.start(at)
    osc.stop(at + PING_DECAY + 0.02)
  }
}

function bed(ac: AudioContext, at: number): void {
  if (BED_GAIN <= 0) return

  const trem = ac.createGain()
  trem.gain.setValueAtTime(0.0001, at)
  trem.gain.linearRampToValueAtTime(1, at + 0.02)
  trem.gain.setValueAtTime(1, at + BED_LENGTH * 0.6)
  trem.gain.exponentialRampToValueAtTime(0.0001, at + BED_LENGTH)
  trem.connect(ac.destination)

  const lfo = ac.createOscillator()
  const depth = ac.createGain()
  lfo.type = 'sine'
  lfo.frequency.setValueAtTime(BED_TREMOLO, at)
  depth.gain.setValueAtTime(0.55, at)
  lfo.connect(depth)
  depth.connect(trem.gain)
  lfo.start(at)
  lfo.stop(at + BED_LENGTH + 0.05)

  BED_LEVELS.forEach((level, i) => {
    const osc = ac.createOscillator()
    const gain = ac.createGain()

    osc.type = 'sine'
    osc.frequency.setValueAtTime(BED_SPACING * 1.5 + i * BED_SPACING, at)
    gain.gain.setValueAtTime(BED_GAIN * level, at)

    osc.connect(gain)
    gain.connect(trem)

    osc.start(at)
    osc.stop(at + BED_LENGTH + 0.05)
  })
}

export function playSendSound(): void {
  try {
    if (!isMessageSoundsEnabled()) return
    const ac = getContext()
    if (!ac) return

    const t = ac.currentTime
    bed(ac, t)
    ping(ac, t, 1)
  } catch {
  }
}

export function playReceiveSound(): void {
  try {
    if (!isMessageSoundsEnabled()) return
    const ac = getContext()
    if (!ac) return

    const t = ac.currentTime
    bed(ac, t)
    for (let i = 0; i < RECEIVE_LEVELS.length; i++) {
      ping(ac, t + i * RECEIVE_GRID, RECEIVE_LEVELS[i])
    }
  } catch {
  }
}
