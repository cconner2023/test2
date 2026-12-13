
interface MeasurableFont {
  widthOfTextAtSize: (text: string, size: number) => number
}

const REPLACEMENTS: Record<string, string> = {
  '♀': 'F', '♂': 'M',
  '→': '->', '←': '<-', '↑': '^', '↓': 'v', '↔': '<->',
  '≥': '>=', '≤': '<=', '≠': '!=', '≈': '~',
  '✓': 'x', '✔': 'x', '✗': 'x', '✘': 'x',
  ' ': ' ', '\t': ' ', '\r': '',
}

const INVISIBLE = /[\p{M}\p{Cf}]/u

const cache = new WeakMap<MeasurableFont, Map<string, boolean>>()

function encodable(ch: string, font: MeasurableFont): boolean {
  let known = cache.get(font)
  if (!known) cache.set(font, (known = new Map()))
  let ok = known.get(ch)
  if (ok === undefined) {
    try { font.widthOfTextAtSize(ch, 1); ok = true } catch { ok = false }
    known.set(ch, ok)
  }
  return ok
}

export function toWinAnsi(text: string, font: MeasurableFont): string {
  let out = ''
  for (const ch of text) {
    if (ch === '\n' || encodable(ch, font)) { out += ch; continue }
    if (INVISIBLE.test(ch)) continue
    const sub = REPLACEMENTS[ch]
    out += sub !== undefined && [...sub].every(c => encodable(c, font)) ? sub : '?'
  }
  return out
}

function splitWideWord(
  word: string,
  font: MeasurableFont,
  fontSize: number,
  maxWidth: number,
): string[] {
  const parts: string[] = []
  let rest = word
  while (rest) {
    if (font.widthOfTextAtSize(rest, fontSize) <= maxWidth) {
      parts.push(rest)
      break
    }
    let cut = Math.max(1, rest.length - 1)
    while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), fontSize) > maxWidth) cut--
    parts.push(rest.slice(0, cut))
    rest = rest.slice(cut)
  }
  return parts.length ? parts : ['']
}

export function wrapText(
  text: string,
  font: MeasurableFont,
  fontSize: number,
  maxWidth: number,
): string[] {
  const lines: string[] = []

  for (const paragraph of text.split('\n')) {
    if (!paragraph) {
      lines.push('')
      continue
    }
    const words = paragraph.split(/\s+/)
    let current = ''

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate
        continue
      }
      if (current) lines.push(current)
      if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
        current = word
        continue
      }
      const parts = splitWideWord(word, font, fontSize, maxWidth)
      for (let i = 0; i < parts.length - 1; i++) lines.push(parts[i])
      current = parts[parts.length - 1]
    }
    if (current) lines.push(current)
  }

  return lines
}

export function clipToWidth(
  text: string,
  font: MeasurableFont,
  fontSize: number,
  maxWidth: number,
): string {
  if (font.widthOfTextAtSize(text, fontSize) <= maxWidth) return text
  const tail = '...'
  let cut = text.length
  while (cut > 0 && font.widthOfTextAtSize(text.slice(0, cut) + tail, fontSize) > maxWidth) cut--
  return cut > 0 ? text.slice(0, cut) + tail : text.slice(0, 1)
}
