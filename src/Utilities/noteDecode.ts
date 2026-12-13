
export interface EncodedNoteHit {
  token: string
}

export function detectEncodedNote(text: string): EncodedNoteHit | null {
  if (!text) return null
  const trimmed = text.trim()
  if (!trimmed) return null

  const enc = /enc:[A-Za-z0-9+/=_-]{16,}/.exec(trimmed)
  if (enc) return { token: enc[0] }

  const firstLine = trimmed.split(/\r?\n/)[0].trim()
  if (firstLine.startsWith('9L:')) return { token: firstLine }
  if (firstLine.startsWith('TC3|')) return { token: firstLine }
  if (/^(PRV|[A-Z]\d{1,2})\|/.test(firstLine)) return { token: firstLine }

  return null
}
