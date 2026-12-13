import { listIntakeLines, type IntakeLine } from './eventIntakeService'
import { listLineOncallRosters, type LineOncallSummary } from './oncallService'

interface WarmEntry {
  lines?: IntakeLine[] | null
  lineRosters?: LineOncallSummary[]
  warmedAt?: number
}

const cache = new Map<string, WarmEntry>()
const inflight = new Map<string, Promise<void>>()

const WARM_TTL_MS = 45_000

export function getWarmLines(clinicId: string | null): IntakeLine[] | null | undefined {
  return clinicId ? cache.get(clinicId)?.lines : undefined
}
export function getWarmLineRosters(clinicId: string | null): LineOncallSummary[] | undefined {
  return clinicId ? cache.get(clinicId)?.lineRosters : undefined
}

export function setWarmLines(clinicId: string, lines: IntakeLine[] | null): void {
  cache.set(clinicId, { ...cache.get(clinicId), lines })
}
export function setWarmLineRosters(clinicId: string, lineRosters: LineOncallSummary[]): void {
  cache.set(clinicId, { ...cache.get(clinicId), lineRosters })
}

export function prewarmMessagingSettings(clinicId: string | null, includeLines: boolean): Promise<void> {
  if (!clinicId) return Promise.resolve()
  const existing = inflight.get(clinicId)
  if (existing) return existing
  const warm = cache.get(clinicId)
  if (warm?.warmedAt && Date.now() - warm.warmedAt < WARM_TTL_MS) return Promise.resolve()
  const p = (async () => {
    const [rostersRes, linesRes] = await Promise.all([
      listLineOncallRosters(clinicId),
      includeLines ? listIntakeLines(clinicId) : Promise.resolve(null),
    ])
    const entry: WarmEntry = { ...cache.get(clinicId) }
    if (rostersRes.ok) entry.lineRosters = rostersRes.data
    if (linesRes && linesRes.ok) entry.lines = linesRes.data
    entry.warmedAt = Date.now()
    cache.set(clinicId, entry)
  })().finally(() => { inflight.delete(clinicId) })
  inflight.set(clinicId, p)
  return p
}
