const STORAGE_KEY = 'signal.serverClockOffset'
const MAX_SAMPLE_RTT_MS = 2000
const RESAMPLE_AFTER_MS = 60_000
const PERSIST_MAX_AGE_MS = 24 * 60 * 60 * 1000
const DEADBAND_MS = 1500

let offsetMs = 0
let sampleRttMs = Infinity
let sampleAtMs = 0
let lastIssuedMs = 0

function readPersisted(): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as { offsetMs?: unknown; at?: unknown }
    if (typeof parsed.offsetMs !== 'number' || !Number.isFinite(parsed.offsetMs)) return
    if (typeof parsed.at !== 'number' || Date.now() - parsed.at > PERSIST_MAX_AGE_MS) return
    offsetMs = parsed.offsetMs
  } catch { /* storage unavailable or malformed */ }
}

function persist(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ offsetMs, at: Date.now() }))
  } catch { /* storage unavailable */ }
}

if (typeof localStorage !== 'undefined') readPersisted()

export function noteServerDate(dateHeader: string | null, startedAtMs: number, finishedAtMs: number): void {
  if (!dateHeader) return
  const rtt = finishedAtMs - startedAtMs
  if (!Number.isFinite(rtt) || rtt < 0 || rtt > MAX_SAMPLE_RTT_MS) return
  const serverMs = Date.parse(dateHeader)
  if (!Number.isFinite(serverMs)) return

  const estimate = serverMs + 500 - (startedAtMs + finishedAtMs) / 2
  const stale = Date.now() - sampleAtMs > RESAMPLE_AFTER_MS
  if (!stale && rtt > sampleRttMs) return

  offsetMs = Math.abs(estimate) < DEADBAND_MS ? 0 : Math.round(estimate)
  sampleRttMs = rtt
  sampleAtMs = Date.now()
  persist()
}

export function serverClockOffsetMs(): number {
  return offsetMs
}

export function serverNowMs(): number {
  const t = Math.max(Date.now() + offsetMs, lastIssuedMs + 1)
  lastIssuedMs = t
  return t
}

export function serverNowIso(): string {
  return new Date(serverNowMs()).toISOString()
}
