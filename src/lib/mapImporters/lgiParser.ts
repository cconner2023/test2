
export interface DetectedGeoRef {
  bounds: [number, number, number, number]
  source: 'vp-measure-gpts' | 'lgi-registration'
}

export function detectGeoRef(bytes: Uint8Array): DetectedGeoRef | null {
  const text = bytesToLatin1(bytes)

  return detectViewportMeasure(text) ?? detectLgiRegistration(text)
}


function detectViewportMeasure(text: string): DetectedGeoRef | null {
  const subtypeRe = /\/Subtype\s*\/GEO/g
  let match: RegExpExecArray | null
  while ((match = subtypeRe.exec(text)) !== null) {
    const window = text.slice(match.index, match.index + 4096)
    const gpts = window.match(/\/GPTS\s*\[\s*([-+0-9eE.\s]+?)\s*\]/)
    if (!gpts) continue
    const nums = gpts[1].trim().split(/\s+/).map(Number)
    if (nums.length < 8 || nums.some(n => !Number.isFinite(n))) continue

    const pairs: [number, number][] = []
    for (let i = 0; i < 8; i += 2) pairs.push([nums[i], nums[i + 1]])

    const interpret = (swap: boolean) => {
      let minLat = Infinity, maxLat = -Infinity
      let minLng = Infinity, maxLng = -Infinity
      for (const [a, b] of pairs) {
        const lat = swap ? b : a
        const lng = swap ? a : b
        if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null
        if (lat < minLat) minLat = lat
        if (lat > maxLat) maxLat = lat
        if (lng < minLng) minLng = lng
        if (lng > maxLng) maxLng = lng
      }
      if (!(maxLat > minLat) || !(maxLng > minLng)) return null
      return [minLng, minLat, maxLng, maxLat] as [number, number, number, number]
    }

    const a = interpret(false)
    const b = interpret(true)
    let bbox: [number, number, number, number] | null = null
    if (a && b) {
      const aLatMag = Math.max(Math.abs(a[1]), Math.abs(a[3]))
      const bLatMag = Math.max(Math.abs(b[1]), Math.abs(b[3]))
      bbox = aLatMag <= bLatMag ? a : b
    } else {
      bbox = a ?? b
    }
    if (!bbox) continue
    const [minLng, minLat, maxLng, maxLat] = bbox

    return {
      bounds: [minLng, minLat, maxLng, maxLat],
      source: 'vp-measure-gpts',
    }
  }
  return null
}


function detectLgiRegistration(text: string): DetectedGeoRef | null {
  const lgi = text.search(/\/LGIDict\b/)
  if (lgi < 0) return null
  const window = text.slice(lgi, lgi + 8192)

  const reg = window.match(/\/Registration\s*\[\s*((?:\[[-+0-9eE.\s]+\]\s*)+)\]/)
  if (!reg) return null

  const innerRe = /\[\s*([-+0-9eE.\s]+?)\s*\]/g
  let inner: RegExpExecArray | null
  let minLat = Infinity, maxLat = -Infinity
  let minLng = Infinity, maxLng = -Infinity
  let count = 0

  while ((inner = innerRe.exec(reg[1])) !== null) {
    const nums = inner[1].trim().split(/\s+/).map(Number)
    if (nums.length < 4 || nums.some(n => !Number.isFinite(n))) continue
    const lng = nums[nums.length - 2]
    const lat = nums[nums.length - 1]
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) continue
    if (lat < minLat) minLat = lat
    if (lat > maxLat) maxLat = lat
    if (lng < minLng) minLng = lng
    if (lng > maxLng) maxLng = lng
    count++
  }

  if (count < 2 || !(maxLat > minLat) || !(maxLng > minLng)) return null

  return {
    bounds: [minLng, minLat, maxLng, maxLat],
    source: 'lgi-registration',
  }
}


function bytesToLatin1(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') {
    try { return new TextDecoder('latin1').decode(bytes) }
    catch { }
  }
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return s
}

export async function detectGeoRefFromFile(file: File): Promise<DetectedGeoRef | null> {
  const buf = await file.arrayBuffer()
  return detectGeoRef(new Uint8Array(buf))
}
