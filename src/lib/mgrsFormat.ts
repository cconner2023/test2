
import { forward } from 'mgrs'

export function normalizeMgrs(input: string): string {
  return input.replace(/\s+/g, '').toUpperCase()
}

export function parseMgrsParts(input: string): {
  gzd: string
  square: string
  easting: string
  northing: string
} | null {
  const s = normalizeMgrs(input)
  const m = /^([0-9]{1,2}[C-X])([A-Z]{2})(\d*)$/.exec(s)
  if (!m) return null
  const [, gzd, square, digits] = m
  if (digits.length % 2 !== 0) return null
  const half = digits.length / 2
  return {
    gzd,
    square,
    easting: digits.slice(0, half),
    northing: digits.slice(half),
  }
}

export function formatMgrs(input: string): string {
  if (!input) return input
  const parts = parseMgrsParts(input)
  if (!parts) return input
  if (!parts.easting) return `${parts.gzd} ${parts.square}`
  return `${parts.gzd} ${parts.square} ${parts.easting} ${parts.northing}`
}

export function latLngToMgrs(lat: number, lng: number, precision = 5): string {
  try {
    return formatMgrs(forward([lng, lat], precision))
  } catch {
    return ''
  }
}

export function mgrsSquareLabel(lat: number, lng: number): string {
  try {
    const parts = parseMgrsParts(forward([lng, lat], 1))
    return parts ? `${parts.gzd} ${parts.square}` : ''
  } catch {
    return ''
  }
}
