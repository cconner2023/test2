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

export const CAC_ASPECT = 85.6 / 54

const CODE_WINDOW = { x0: 0.50, x1: 0.97, y0: 0.72, y1: 0.94 }
const CARD_FILL_H = 0.96
const CARD_FILL_W = 0.94

export interface FracRect { x: number; y: number; w: number; h: number }

export interface CacGuide {
  card: FracRect
  code: FracRect
}

export function cacGuide(frameAspect: number): CacGuide {
  const H = 1 / frameAspect
  let cardW = CARD_FILL_H * H * CAC_ASPECT
  let cardH = CARD_FILL_H * H
  if (cardW > CARD_FILL_W) {
    cardW = CARD_FILL_W
    cardH = CARD_FILL_W / CAC_ASPECT
  }
  const card: FracRect = {
    x: (1 - cardW) / 2,
    y: (H - cardH) / 2 / H,
    w: cardW,
    h: cardH / H,
  }
  const code: FracRect = {
    x: card.x + card.w * CODE_WINDOW.x0,
    y: card.y + card.h * CODE_WINDOW.y0,
    w: card.w * (CODE_WINDOW.x1 - CODE_WINDOW.x0),
    h: card.h * (CODE_WINDOW.y1 - CODE_WINDOW.y0),
  }
  return { card, code }
}
