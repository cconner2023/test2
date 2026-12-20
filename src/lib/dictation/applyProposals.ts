import type { BodyRegion, MedRoute, TC3Marker } from '../../Types/TC3Types'
import { useTC3Store } from '../../stores/useTC3Store'
import { MARKER_TYPES, markerFromItem, stackOnAccess } from '../../Utilities/tc3MarkerCatalog'
import { getRegionCenter } from '../../Utilities/bodyRegionMap'
import { toDateKey, toLocalISOString } from '../../Utilities/dates'
import type { Proposal, ProposalGroup } from './types'

const ORDER: ProposalGroup[] = ['Mechanism', 'Injury', 'Treatment', 'Access', 'Medication', 'Fluid', 'Vitals', 'Triage', 'Evac']
const MED_FALLBACK: BodyRegion = 'upper-arm-left-front'
const IV_FALLBACK: BodyRegion = 'forearm-left-front'

function dateTimeFor(time: string): string {
  const now = new Date()
  return time ? `${toDateKey(now)}T${time.slice(0, 2)}:${time.slice(2)}` : toLocalISOString(now)
}

function placeAt(region: BodyRegion, markers: TC3Marker[]): { x: number; y: number } {
  const c = getRegionCenter(region) ?? { x: 50, y: 50 }
  const stacked = markers.filter((m) => Math.abs(m.x - c.x) < 0.01 && Math.abs(m.y - c.y) < 0.01).length
  return { x: c.x, y: Math.max(0, c.y - stacked * 1.6) }
}

function nowHHMM(): string {
  return new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' })
}

export function applyProposals(selected: Proposal[]): number {
  const store = useTC3Store.getState
  const sorted = [...selected].sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group))
  let lastAccessId = ''
  let applied = 0

  const accessFor = (create: boolean, dt: string): TC3Marker | null => {
    const markers = store().card.markers
    const byId = lastAccessId ? markers.find((m) => m.id === lastAccessId) : undefined
    const any = byId ?? [...markers].reverse().find((m) => m.kind === 'intervention')
    if (any || !create) return any ?? null
    const ivItem = MARKER_TYPES.find((g) => g.key === 'intervention')?.items[0]
    if (!ivItem) return null
    const pos = placeAt(IV_FALLBACK, markers)
    const iv = markerFromItem(ivItem, pos.x, pos.y, dt)
    lastAccessId = store().addMarker(iv)
    return store().card.markers.find((m) => m.id === lastAccessId) ?? null
  }

  for (const p of sorted) {
    const pl = p.payload
    if (pl.kind === 'mechanism') {
      if (!store().card.mechanism.types.includes(pl.value)) store().toggleMechanism(pl.value)
    } else if (pl.kind === 'triage') {
      store().setTriage(pl.value)
    } else if (pl.kind === 'evac') {
      store().updateEvacuation({ priority: pl.value })
    } else if (pl.kind === 'vitals') {
      store().addVitalSet({
        id: crypto.randomUUID(),
        time: pl.vitals.time || nowHHMM(),
        pulse: pl.vitals.pulse ?? '',
        pulseLocation: '',
        bp: pl.vitals.bp ?? '',
        rr: pl.vitals.rr ?? '',
        spo2: pl.vitals.spo2 ?? '',
        avpu: pl.vitals.avpu ?? '',
        painScale: pl.vitals.painScale ?? '',
        temp: '',
        tempRoute: '',
        gcs: null,
      })
    } else {
      const dt = dateTimeFor(pl.time)
      const kind = pl.item.kind
      if (kind === 'fluid' || kind === 'blood' || (kind === 'med' && (pl.item.route === 'IV' || pl.item.route === 'IO'))) {
        const access = accessFor(kind !== 'med', dt)
        if (access) {
          const marker: TC3Marker = {
            ...markerFromItem(pl.item, access.x, access.y, dt),
            ...stackOnAccess(access, store().card.markers),
            accessId: access.id,
            route: access.code as MedRoute,
          }
          store().addMarker(marker)
          applied++
          continue
        }
      }
      const region = pl.region || MED_FALLBACK
      const pos = placeAt(region, store().card.markers)
      const marker = markerFromItem(pl.item, pos.x, pos.y, dt)
      const placed = store().addMarker({ ...marker, bodyRegion: region })
      if (kind === 'intervention') lastAccessId = placed
    }
    applied++
  }
  return applied
}
