export type CacRead =
  | { kind: 'brn'; brn: string; dodid: string }
  | { kind: 'linear' }
  | { kind: 'unknown' }

type CacLayout = {
  edipi: readonly [number, number]
  first: readonly [number, number]
  last: readonly [number, number]
}

const PDF417_LAYOUTS: Record<number, CacLayout> = {
  88: { edipi: [8, 15], first: [15, 35], last: [35, 61] },
  89: { edipi: [8, 15], first: [15, 35], last: [35, 61] },
  99: { edipi: [1, 8], first: [16, 36], last: [37, 63] },
}

const CODE39_LENGTH = 18

function base32(s: string): number | null {
  if (!/^[0-9A-Va-v]+$/.test(s)) return null
  let n = 0
  for (const c of s.toUpperCase()) {
    const code = c.charCodeAt(0)
    n = n * 32 + (code <= 57 ? code - 48 : code - 55)
  }
  return n
}

function initial(field: string): string {
  const m = /[A-Za-z]/.exec(field)
  return m ? m[0].toUpperCase() : ''
}

export function readCacBrn(text: string): CacRead {
  const raw = text.replace(/[\s\u0000]+$/, '')
  if (raw.length === CODE39_LENGTH) return { kind: 'linear' }

  const layout = PDF417_LAYOUTS[raw.length]
  if (!layout) return { kind: 'unknown' }

  const edipi = base32(raw.slice(layout.edipi[0], layout.edipi[1]))
  if (edipi === null) return { kind: 'unknown' }

  const first = initial(raw.slice(layout.first[0], layout.first[1]))
  const last = initial(raw.slice(layout.last[0], layout.last[1]))
  if (!first || !last) return { kind: 'unknown' }

  return { kind: 'brn', brn: `${first}${last}${String(edipi % 10000).padStart(4, '0')}`, dodid: String(edipi).padStart(10, '0') }
}
