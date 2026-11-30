export const OFM_HOST = 'https://tiles.openfreemap.org'
export const OFM_TILEJSON = `${OFM_HOST}/planet`
export const OFM_GLYPHS = `${OFM_HOST}/fonts/{fontstack}/{range}.pbf`
export const OFM_MAX_ZOOM = 14
const STORE_KEY = 'ofm-tile-template'

let pending: Promise<string> | null = null

function stored(): string | null {
  try { return localStorage.getItem(STORE_KEY) } catch { return null }
}

export function ofmTemplate(): Promise<string> {
  if (pending) return pending
  pending = fetch(OFM_TILEJSON)
    .then(r => (r.ok ? r.json() : Promise.reject(new Error(`tilejson ${r.status}`))))
    .then((j: { tiles?: string[] }) => {
      const t = j.tiles?.[0]
      if (!t) throw new Error('tilejson has no tiles')
      try { localStorage.setItem(STORE_KEY, t) } catch { return t }
      return t
    })
    .catch(err => {
      pending = null
      const s = stored()
      if (s) return s
      throw err
    })
  return pending
}

export async function ofmTileUrl(z: number, x: number, y: number): Promise<string> {
  const t = await ofmTemplate()
  return t.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y))
}
