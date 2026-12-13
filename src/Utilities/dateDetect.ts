import * as chrono from 'chrono-node'

export interface DetectedDate {
  date: Date
  text: string
  hasTime: boolean
}

export function detectFirstDate(text: string, ref: Date = new Date()): DetectedDate | null {
  if (!text || text.trim().length < 3) return null

  const results = chrono.parse(text, ref, { forwardDate: true })
  for (const r of results) {
    const hasDay =
      r.start.isCertain('day') || r.start.isCertain('weekday') || r.start.isCertain('month')
    if (!hasDay) continue
    return { date: r.date(), text: r.text, hasTime: r.start.isCertain('hour') }
  }
  return null
}
