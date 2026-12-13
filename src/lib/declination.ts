import geomagnetism from 'geomagnetism'

export type BearingReference = 'true' | 'grid' | 'magnetic'

export function magneticDeclination(lat: number, lng: number, date: Date = new Date()): number {
  const m = geomagnetism.model(date, { allowOutOfBoundsModel: true })
  return m.point([lat, lng]).decl
}

export function gridConvergence(lat: number, lng: number): number {
  const zone = Math.floor((lng + 180) / 6) + 1
  const centralMeridian = -177 + (zone - 1) * 6
  const dLng = lng - centralMeridian
  const phi = (lat * Math.PI) / 180
  const conv = dLng * Math.sin(phi)
  return conv
}

export function applyBearingReference(
  trueBearing: number,
  ref: BearingReference,
  lat: number,
  lng: number,
  date: Date = new Date(),
): number {
  let out = trueBearing
  if (ref === 'magnetic') out = trueBearing - magneticDeclination(lat, lng, date)
  else if (ref === 'grid') out = trueBearing - gridConvergence(lat, lng)
  return ((out % 360) + 360) % 360
}

export function bearingSuffix(ref: BearingReference): 'T' | 'G' | 'M' {
  if (ref === 'magnetic') return 'M'
  if (ref === 'grid') return 'G'
  return 'T'
}

export function formatBearing(trueBearing: number, ref: BearingReference, lat: number, lng: number, date?: Date): string {
  const v = applyBearingReference(trueBearing, ref, lat, lng, date)
  return `${Math.round(v).toString().padStart(3, '0')}°${bearingSuffix(ref)}`
}
