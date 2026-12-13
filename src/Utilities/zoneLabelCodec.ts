
const PREFIX = 'BCN-ZONE:'

export function parseZoneTag(text: string | null | undefined): string | null {
  if (!text) return null
  const trimmed = text.trim()
  if (!trimmed.startsWith(PREFIX)) return null
  const id = trimmed.slice(PREFIX.length).trim()
  return id.length > 0 ? id : null
}
