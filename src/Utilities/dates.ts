const pad2 = (n: number) => String(n).padStart(2, '0')

export const MONTHS_UPPER = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'] as const

export function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

export function toLocalISOString(date: Date): string {
  return `${toDateKey(date)}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

export function militaryToHHMM(mil: string): string {
  return `${mil.slice(0, 2)}:${mil.slice(2)}`
}

export function hhmmToMilitary(hhmm: string): string {
  return hhmm.replace(':', '')
}

export function formatDtg(iso: string): string {
  const d = new Date(iso.length <= 10 ? `${iso}T00:00:00` : iso)
  if (!Number.isFinite(d.getTime())) return iso
  return `${pad2(d.getDate())}${MONTHS_UPPER[d.getMonth()]}${pad2(d.getFullYear() % 100)}`
}

export function formatDtgTime(iso: string): string {
  const d = new Date(iso)
  if (isNaN(d.getTime())) return '—'
  return `${pad2(d.getDate())}${pad2(d.getHours())}${pad2(d.getMinutes())}${MONTHS_UPPER[d.getMonth()]}${pad2(d.getFullYear() % 100)}`
}

export function formatShortDate(iso: string): string {
  const d = new Date(iso.length <= 10 ? `${iso}T00:00:00` : iso)
  if (!Number.isFinite(d.getTime())) return iso
  const sameYear = d.getFullYear() === new Date().getFullYear()
  return d.toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }),
  })
}

export function parseLocalDate(iso: string): Date {
  return new Date(iso.length <= 10 ? `${iso}T00:00:00` : iso)
}
