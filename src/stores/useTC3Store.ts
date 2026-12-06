/**
 * Zustand store for TC3 Card (DD Form 1380) state management.
 *
 * Manages the active TC3 casualty card: form data across all sections,
 * selected section for navigation, and CRUD operations for list items
 * (markers, tourniquets, medications, vitals, IV access).
 */

import { create } from 'zustand'
import type { MedevacRequest } from '../Types/MedevacTypes'
import type {
  TC3Card,
  TC3Section,
  BodyRegion,
  TC3Injury,
  TC3Marker,
  MarkerKind,
  InjuryType,
  TreatmentCategory,
  ProcedureType,
  IVType,
  MedCategory,
  TC3Tourniquet,
  TC3Hemostatic,
  TC3IVAccess,
  TC3Procedure,
  TC3Medication,
  TC3VitalSet,
  TC3InjuryTreatmentLink,
  TC3QueueEntry,
  MechanismType,
  TriageCategory,
  NeedleDecompSide,
  MedRoute,
} from '../Types/TC3Types'
import { getBodyRegion, getRegionCenter, getRegionLabel } from '../Utilities/bodyRegionMap'
import { AIRWAY_CODES, isAirwayMarker, isO2Marker } from '../Utilities/tc3MarkerCatalog'
import { toLocalISOString } from '../Utilities/dates'
import { migrateCardTriage, triageDefaultEvac } from '../Utilities/tc3Triage'
import {
  ampCuts,
  clearedByCuts,
  heirAmp,
  isAmputation,
  redundantAmps,
} from '../Components/TC3/tc3Amputation'
import {
  saveActiveCard,
  loadActiveCard,
  clearActiveCard,
  saveQueueEntry,
  loadQueue,
  removeQueueEntry,
  clearQueue as clearQueueIdb,
} from '../lib/tc3Db'

// ── Helpers ──────────────────────────────────────────────────────────────

function nowISO16(): string {
  return toLocalISOString(new Date())
}

function nowHHMM(): string {
  return new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' })
}

/** Blank pin fields — every kind carries the whole shape, only its own fields set. */
function markerShell(x: number, y: number, bodyRegion: TC3Marker['bodyRegion'], dateTime: string, description: string): Omit<TC3Marker, 'id' | 'kind' | 'code'> {
  return {
    x, y, bodyRegion,
    gauge: '', tqType: 'CAT', tqCategory: 'Extremity', dressingType: 'Hemostatic',
    dose: '', volume: '', route: '', medCategory: '',
    side: '', detail: '', accessId: '',
    priority: '', dateTime, description,
  }
}

type LegacyMarker = TC3Marker & {
  injuries?: InjuryType[]
  treatments?: TreatmentCategory[]
  procedures?: ProcedureType[]
}

/**
 * One pin = one item. Older cards (and older barcodes) carry either compound
 * markers (injuries[] + treatments[] + procedures[] on a single pin) or the
 * pre-marker injuries[]/procedures[] arrays. Both split into one pin per item,
 * stacked up the figure so their leader labels don't collide. The first pin of a
 * split keeps the original id so a MARCH row that already points at it survives.
 */
export function normalizeMarkers(card: TC3Card): TC3Marker[] {
  const fallbackDT = card.casualty.dateTimeOfTreatment || nowISO16()
  const out: TC3Marker[] = []

  for (const raw of card.markers ?? []) {
    const m = raw as LegacyMarker
    if (m.kind) { out.push(raw); continue }

    const items: { kind: MarkerKind; code: string; extra?: Partial<TC3Marker> }[] = [
      ...(m.injuries ?? []).map(i => ({ kind: 'injury' as MarkerKind, code: i })),
      ...(m.treatments ?? []).map(t => ({
        kind: 'treatment' as MarkerKind,
        code: t,
        extra: { tqType: m.tqType, tqCategory: m.tqCategory, dressingType: m.dressingType },
      })),
      ...(m.procedures ?? []).map(p => ({
        kind: 'intervention' as MarkerKind,
        code: p,
        extra: { gauge: m.gauge },
      })),
    ]
    if (items.length === 0) continue

    items.forEach((it, i) => {
      out.push({
        ...markerShell(m.x, Math.max(0, m.y - i * 1.6), m.bodyRegion ?? getBodyRegion(m.x, m.y), m.dateTime || fallbackDT, i === 0 ? m.description : ''),
        ...it.extra,
        id: i === 0 ? m.id : crypto.randomUUID(),
        kind: it.kind,
        code: it.code,
        priority: m.priority,
      })
    })
  }

  for (const inj of card.injuries ?? []) {
    out.push({
      ...markerShell(inj.x, inj.y, inj.bodyRegion || getBodyRegion(inj.x, inj.y), fallbackDT, inj.description),
      id: inj.id,
      kind: 'injury',
      code: inj.type,
    })
    ;(inj.treatmentLinks ?? []).forEach((l, i) => {
      out.push({
        ...markerShell(inj.x, Math.max(0, inj.y - (i + 1) * 1.6), inj.bodyRegion || getBodyRegion(inj.x, inj.y), fallbackDT, ''),
        id: crypto.randomUUID(),
        kind: 'treatment',
        code: l.treatmentCategory,
      })
    })
  }

  for (const proc of card.procedures ?? []) {
    out.push({
      ...markerShell(proc.x, proc.y, proc.bodyRegion || getBodyRegion(proc.x, proc.y), proc.time ? `${fallbackDT.slice(0, 11)}${proc.time}` : fallbackDT, ''),
      id: proc.id,
      kind: 'intervention',
      code: proc.type,
      gauge: proc.gauge,
    })
  }

  return out
}

const FLAG_REGION: Record<string, BodyRegion> = {
  npa: 'head-front',
  ett: 'head-front',
  supraglottic: 'head-front',
  chinLift: 'head-front',
  cric: 'neck-front',
  chestTube: 'chest-left',
  o2: 'head-front',
  eyeShield: 'head-front',
  hypothermia: 'abdomen',
}

const EXTREMITY = ['upper-arm', 'forearm', 'hand', 'upper-leg', 'lower-leg', 'foot']

/**
 * A legacy card's loose flags become pins, placed where each one lives on the
 * body. Splint is the one with no site recorded anywhere, so it lands on an
 * extremity that already carries an injury pin (you splint a fracture) and falls
 * back to the left thigh.
 */
function flagPins(card: TC3Card, existing: TC3Marker[], fallbackDT: string): TC3Marker[] {
  const carried = new Set(existing.filter(m => m.kind === 'treatment').map(m => m.code))
  const set: string[] = []
  const a = card.march.airway
  if (a.npa) set.push('npa')
  if (a.cric) set.push('cric')
  if (a.ett) set.push('ett')
  if (a.supraglottic) set.push('supraglottic')
  if (a.chinLift) set.push('chinLift')
  if (card.march.respiration.chestTube) set.push('chestTube')
  if (card.march.respiration.o2) set.push('o2')
  if (card.other.splint) set.push('splint')
  if (card.other.eyeShield.applied) set.push('eyeShield')
  if (card.other.hypothermiaPrevention.applied) set.push('hypothermia')

  const splintRegion = existing.find(m => m.kind === 'injury' && EXTREMITY.some(e => m.bodyRegion.includes(e)))?.bodyRegion
    || 'upper-leg-left-front'

  const pin = (code: string, region: BodyRegion, side: TC3Marker['side'] = ''): TC3Marker => {
    const center = getRegionCenter(region)
    return {
      ...markerShell(center?.x ?? 50, center?.y ?? 50, region, fallbackDT, ''),
      id: crypto.randomUUID(),
      kind: 'treatment' as MarkerKind,
      code,
      side,
    }
  }

  // The legacy free text rides onto the pin that now owns it — airwayType onto the
  // first airway pin, o2Method onto the O2 pin — so deriving them back out of the
  // pins loses nothing.
  let airwayTypeTaken = false
  const pins = set
    .filter(code => !carried.has(code))
    .map(code => {
      const p = pin(
        code,
        (code === 'splint' ? splintRegion : FLAG_REGION[code]) as BodyRegion,
        code === 'eyeShield' ? card.other.eyeShield.side : '',
      )
      if (code === 'o2') return { ...p, detail: card.march.respiration.o2Method }
      if (!airwayTypeTaken && AIRWAY_CODES.includes(code)) {
        airwayTypeTaken = true
        return { ...p, detail: card.march.airway.airwayType }
      }
      return p
    })

  // Chest seal and needle decomp already carry a side, so a legacy one lands on
  // the chest half it was recorded on (a bilateral record becomes two pins).
  const chestSides = (side: NeedleDecompSide): BodyRegion[] =>
    side === 'bilateral' ? ['chest-left', 'chest-right']
      : side === 'left' ? ['chest-left']
      : side === 'right' ? ['chest-right']
      : []
  const { chestSeal, needleDecomp } = card.march.respiration
  if (chestSeal.applied && !chestSeal.markerId && !carried.has('chestSeal')) {
    for (const region of chestSides(chestSeal.side)) pins.push(pin('chestSeal', region))
  }
  if (needleDecomp.performed && !needleDecomp.markerId && !carried.has('needleDecomp')) {
    for (const region of chestSides(needleDecomp.side)) pins.push(pin('needleDecomp', region))
  }

  return pins
}

/**
 * Bring a persisted or decoded card onto the one-item-per-pin model. When a
 * split happened, every marker-derived MARCH/med row is dropped and rebuilt from
 * the new pins — keeping them would leave rows pointing at ids that no longer
 * exist, or duplicate a row the re-sync adds.
 */
export function normalizeCard(input: TC3Card): TC3Card {
  const card = migrateCardTriage(input)
  const compound = (card.markers ?? []).some(m => !(m as LegacyMarker).kind)
  const fallbackDT = card.casualty.dateTimeOfTreatment || nowISO16()
  const normalized = normalizeMarkers(card)
  const fromFlags = flagPins(card, normalized, fallbackDT)
  const legacy = compound
    || (card.injuries?.length ?? 0) > 0
    || (card.procedures?.length ?? 0) > 0
    || fromFlags.length > 0
  if (!legacy) return settleAmputations(card, '').card

  const markers = [...normalized, ...fromFlags]
  let next: TC3Card = {
    ...card,
    markers,
    injuries: [],
    procedures: [],
    march: {
      ...card.march,
      massiveHemorrhage: {
        tourniquets: card.march.massiveHemorrhage.tourniquets.filter(t => !t.injuryId),
        hemostatics: card.march.massiveHemorrhage.hemostatics.filter(h => !h.injuryId),
      },
      respiration: {
        ...card.march.respiration,
        chestSeal: card.march.respiration.chestSeal.markerId
          ? { applied: false, side: 'none' as NeedleDecompSide }
          : card.march.respiration.chestSeal,
        needleDecomp: card.march.respiration.needleDecomp.markerId
          ? { performed: false, side: 'none' as NeedleDecompSide }
          : card.march.respiration.needleDecomp,
      },
      circulation: {
        ...card.march.circulation,
        ivAccess: card.march.circulation.ivAccess.filter(iv => !markers.some(m => m.id === iv.id)),
        fluids: card.march.circulation.fluids.filter(f => !f.markerId),
        bloodProducts: card.march.circulation.bloodProducts.filter(b => !b.markerId),
      },
    },
    medications: card.medications.filter(med => !markers.some(m => m.id === med.id)),
  }
  for (const m of markers) next = syncMarkerToCard(next, m)
  return settleAmputations(next, '').card
}

/**
 * Airway, chest tube, O2 and the DD1380 "other" boxes are single booleans, not
 * rows, so they cannot carry a marker backref the way a tourniquet row does.
 * They are DERIVED from the pins instead: a pin with that code means the box is
 * checked, no pin means it is not. normalizeCard migrates a legacy card's loose
 * flags into pins first, so nothing is lost on the way in.
 */
function deriveTreatmentFlags(card: TC3Card): TC3Card {
  const has = (code: string) => card.markers.some(m => m.kind === 'treatment' && m.code === code)
  const eyePins = card.markers.filter(m => m.kind === 'treatment' && m.code === 'eyeShield')
  const eyeSides = new Set(eyePins.map(m => m.side).filter(Boolean))
  const eyeSide: TC3Card['other']['eyeShield']['side'] =
    eyePins.length === 0 ? ''
      : eyeSides.has('both') || eyeSides.size > 1 ? 'both'
      : ((eyePins[0].side || '') as TC3Card['other']['eyeShield']['side'])

  return {
    ...card,
    march: {
      ...card.march,
      airway: {
        ...card.march.airway,
        npa: has('npa'),
        cric: has('cric'),
        ett: has('ett'),
        supraglottic: has('supraglottic'),
        chinLift: has('chinLift'),
        airwayType: card.markers.filter(isAirwayMarker).map(m => m.detail).filter(Boolean).join(', '),
      },
      respiration: {
        ...card.march.respiration,
        chestTube: has('chestTube'),
        o2: has('o2'),
        o2Method: card.markers.find(isO2Marker)?.detail ?? '',
      },
    },
    other: {
      ...card.other,
      splint: has('splint'),
      eyeShield: { applied: eyePins.length > 0, side: eyeSide },
      hypothermiaPrevention: { applied: has('hypothermia'), type: card.other.hypothermiaPrevention.type },
    },
  }
}

function regionLabelOf(m: TC3Marker): string {
  return m.bodyRegion ? getRegionLabel(m.bodyRegion) : `(${Math.round(m.x)}%, ${Math.round(m.y)}%)`
}

/**
 * Push a pin into the canonical rows the rest of the card reads: MARCH for
 * treatments and access, card.medications for a drug, circulation.fluids /
 * bloodProducts for a product. The rows stay the single source of truth for
 * their own detail (a tourniquet's type and time, a dose) — this only creates
 * the row, keeps its location in step, and drops the row the pin no longer owns
 * after the medic swaps what it holds.
 */
function syncMarkerToCard(card: TC3Card, marker: TC3Marker): TC3Card {
  const id = marker.id
  const regionLabel = regionLabelOf(marker)
  const time = marker.dateTime.slice(11, 16) || nowHHMM()
  const isTx = (code: string) => marker.kind === 'treatment' && marker.code === code

  let { massiveHemorrhage, respiration, circulation } = card.march
  let medications = card.medications

  // Tourniquet
  const existingTQ = massiveHemorrhage.tourniquets.find(t => t.injuryId === id)
  if (isTx('tourniquet')) {
    massiveHemorrhage = existingTQ
      ? { ...massiveHemorrhage, tourniquets: massiveHemorrhage.tourniquets.map(t => t.injuryId === id ? { ...t, location: regionLabel } : t) }
      : {
        ...massiveHemorrhage,
        tourniquets: [...massiveHemorrhage.tourniquets, {
          id: crypto.randomUUID(), location: regionLabel, time,
          type: marker.tqType, tqCategory: marker.tqCategory, injuryId: id,
        }],
      }
  } else if (existingTQ) {
    massiveHemorrhage = { ...massiveHemorrhage, tourniquets: massiveHemorrhage.tourniquets.filter(t => t.injuryId !== id) }
  }

  // Dressing — hemostatic or pressure, the pin's dressingType picks which
  const existingHemo = massiveHemorrhage.hemostatics.find(h => h.injuryId === id)
  if (isTx('hemostatic')) {
    massiveHemorrhage = existingHemo
      ? { ...massiveHemorrhage, hemostatics: massiveHemorrhage.hemostatics.map(h => h.injuryId === id ? { ...h, location: regionLabel, dressingType: marker.dressingType } : h) }
      : {
        ...massiveHemorrhage,
        hemostatics: [...massiveHemorrhage.hemostatics, {
          id: crypto.randomUUID(), applied: true,
          type: marker.dressingType === 'Pressure' ? 'Pressure Dressing' : 'Combat Gauze',
          location: regionLabel, dressingType: marker.dressingType, time, injuryId: id,
        }],
      }
  } else if (existingHemo) {
    massiveHemorrhage = { ...massiveHemorrhage, hemostatics: massiveHemorrhage.hemostatics.filter(h => h.injuryId !== id) }
  }

  // Chest seal / needle decomp — tag the slot with this pin's id so we can clear
  // it when the pin changes kind or is removed.
  const side: NeedleDecompSide = marker.bodyRegion === 'chest-right' ? 'right' : 'left'
  if (isTx('chestSeal')) {
    respiration = { ...respiration, chestSeal: { applied: true, side, markerId: id } }
  } else if (respiration.chestSeal.markerId === id) {
    respiration = { ...respiration, chestSeal: { applied: false, side: 'none', markerId: undefined } }
  }
  if (isTx('needleDecomp')) {
    respiration = { ...respiration, needleDecomp: { performed: true, side, markerId: id } }
  } else if (respiration.needleDecomp.markerId === id) {
    respiration = { ...respiration, needleDecomp: { performed: false, side: 'none', markerId: undefined } }
  }

  // IV / IO access
  const existingIV = circulation.ivAccess.find(iv => iv.id === id)
  if (marker.kind === 'intervention') {
    circulation = existingIV
      ? { ...circulation, ivAccess: circulation.ivAccess.map(iv => iv.id === id ? { ...iv, type: marker.code as IVType, gauge: marker.gauge, site: regionLabel, time: marker.dateTime.slice(11, 16) || iv.time } : iv) }
      : { ...circulation, ivAccess: [...circulation.ivAccess, { id, type: marker.code as IVType, site: regionLabel, gauge: marker.gauge, time }] }
  } else if (existingIV) {
    circulation = { ...circulation, ivAccess: circulation.ivAccess.filter(iv => iv.id !== id) }
  }

  // Fluids / blood products — index-based arrays, so the pin id rides along as
  // `markerId` rather than the row id the other sections use.
  const access = marker.accessId ? card.markers.find(m => m.id === marker.accessId) : undefined
  const fluidRoute = (access?.code || marker.route || 'IV') as MedRoute

  const existingFluid = circulation.fluids.some(f => f.markerId === id)
  if (marker.kind === 'fluid') {
    const row = { type: marker.code, volume: marker.volume, route: fluidRoute, time, markerId: id }
    circulation = existingFluid
      ? { ...circulation, fluids: circulation.fluids.map(f => f.markerId === id ? { ...f, ...row } : f) }
      : { ...circulation, fluids: [...circulation.fluids, row] }
  } else if (existingFluid) {
    circulation = { ...circulation, fluids: circulation.fluids.filter(f => f.markerId !== id) }
  }

  const existingBlood = circulation.bloodProducts.some(b => b.markerId === id)
  if (marker.kind === 'blood') {
    const row = { type: marker.code, volume: marker.volume, route: fluidRoute, time, markerId: id }
    circulation = existingBlood
      ? { ...circulation, bloodProducts: circulation.bloodProducts.map(b => b.markerId === id ? { ...b, ...row } : b) }
      : { ...circulation, bloodProducts: [...circulation.bloodProducts, row] }
  } else if (existingBlood) {
    circulation = { ...circulation, bloodProducts: circulation.bloodProducts.filter(b => b.markerId !== id) }
  }

  // Medication — the pin id IS the medication row id
  const existingMed = medications.some(med => med.id === id)
  if (marker.kind === 'med') {
    const row: TC3Medication = {
      id, name: marker.code, dose: marker.dose,
      route: (marker.route || 'IV') as MedRoute, time,
      category: (marker.medCategory || 'Other') as MedCategory,
    }
    medications = existingMed ? medications.map(med => med.id === id ? { ...med, ...row } : med) : [...medications, row]
  } else if (existingMed) {
    medications = medications.filter(med => med.id !== id)
  }

  return deriveTreatmentFlags({ ...card, march: { ...card.march, massiveHemorrhage, respiration, circulation }, medications })
}

/** Drop every canonical row a pin owns. */
function removeMarkerFromCard(card: TC3Card, markerId: string): TC3Card {
  const { chestSeal, needleDecomp } = card.march.respiration
  return deriveTreatmentFlags({
    ...card,
    // A fluid or blood pin outlives the line it ran through; it just loses the link.
    markers: card.markers.map(m => (m.accessId === markerId ? { ...m, accessId: '' } : m)),
    march: {
      ...card.march,
      massiveHemorrhage: {
        ...card.march.massiveHemorrhage,
        tourniquets: card.march.massiveHemorrhage.tourniquets.filter(t => t.injuryId !== markerId),
        hemostatics: card.march.massiveHemorrhage.hemostatics.filter(h => h.injuryId !== markerId),
      },
      respiration: {
        ...card.march.respiration,
        chestSeal: chestSeal.markerId === markerId ? { applied: false, side: 'none', markerId: undefined } : chestSeal,
        needleDecomp: needleDecomp.markerId === markerId ? { performed: false, side: 'none', markerId: undefined } : needleDecomp,
      },
      circulation: {
        ...card.march.circulation,
        ivAccess: card.march.circulation.ivAccess.filter(iv => iv.id !== markerId),
        fluids: card.march.circulation.fluids.filter(f => f.markerId !== markerId),
        bloodProducts: card.march.circulation.bloodProducts.filter(b => b.markerId !== markerId),
      },
    },
    medications: card.medications.filter(med => med.id !== markerId),
  })
}

function settleAmputations(card: TC3Card, focusId: string): { card: TC3Card; focus: string } {
  const drop = new Set<string>([
    ...redundantAmps(card.markers),
    ...clearedByCuts(card.markers, ampCuts(card.markers)),
  ])
  if (drop.size === 0) return { card, focus: focusId }

  let focus = focusId
  const loser = drop.has(focusId) ? card.markers.find(m => m.id === focusId) : null
  if (loser && isAmputation(loser)) {
    focus = heirAmp(card.markers, loser, drop)?.id ?? focusId
  }

  let next: TC3Card = { ...card, markers: card.markers.filter(m => !drop.has(m.id)) }
  for (const id of drop) next = removeMarkerFromCard(next, id)
  return { card: next, focus }
}

// ── Empty card ───────────────────────────────────────────────────────────

export function createEmptyCard(): TC3Card {
  return {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    casualty: {
      battleRosterNo: '',
      lastName: '',
      firstName: '',
      last4: '',
      unit: '',
      sex: 'M',
      bloodType: 'A+',
      service: '',
      allergies: '',
      ht: '',
      wt: '',
      lmp: '',
      dateTimeOfInjury: '',
      dateTimeOfTreatment: '',
    },
    mechanism: {
      types: [],
      otherDescription: '',
    },
    markers: [],
    injuries: [],
    procedures: [],
    march: {
      massiveHemorrhage: {
        tourniquets: [],
        hemostatics: [],
      },
      airway: {
        intact: false,
        npa: false,
        cric: false,
        ett: false,
        supraglottic: false,
        chinLift: false,
        airwayType: '',
      },
      respiration: {
        needleDecomp: { performed: false, side: 'none' },
        chestSeal: { applied: false, side: 'none' },
        chestTube: false,
        o2: false,
        o2Method: '',
      },
      circulation: {
        ivAccess: [],
        fluids: [],
        bloodProducts: [],
      },
    },
    medications: [],
    vitals: [],
    evacuation: {
      priority: 'Urgent',
    },
    triage: 'Immediate',
    other: {
      combatPillPack: false,
      eyeShield: { applied: false, side: '' },
      splint: false,
      hypothermiaPrevention: { applied: false, type: '' },
    },
    firstResponder: {
      lastName: '',
      firstName: '',
      last4: '',
    },
    notes: '',
  }
}

// ── Store types ──────────────────────────────────────────────────────────

interface TC3State {
  card: TC3Card
  selectedSection: TC3Section
  wizardStep: number
  showExport: boolean
  exportCard: TC3Card | null
  casualtyQueue: TC3QueueEntry[]
  /** Per-MASCAL-session 9-line overrides (medic input over derived projection). In-memory; resets when queue cleared. */
  medevacOverrides: Partial<MedevacRequest>
}

interface TC3Actions {
  // Section navigation
  setSelectedSection: (section: TC3Section) => void

  // Wizard navigation
  nextWizardStep: () => void
  prevWizardStep: () => void
  setWizardStep: (step: number) => void

  // Export drawer
  openExport: () => void
  openExportForCard: (card: TC3Card) => void
  closeExport: () => void

  // Card lifecycle
  resetCard: () => void

  // Casualty info
  updateCasualty: (fields: Partial<TC3Card['casualty']>) => void

  // Mechanism of injury
  toggleMechanism: (type: MechanismType) => void
  setMechanismOther: (description: string) => void

  // Unified markers
  addMarker: (marker: Omit<TC3Marker, 'bodyRegion'> & { bodyRegion?: TC3Marker['bodyRegion'] }) => string
  updateMarker: (id: string, fields: Partial<TC3Marker>) => void
  removeMarker: (id: string) => void

  // Legacy injuries (kept for codec/import compat)
  addInjury: (injury: Omit<TC3Injury, 'bodyRegion' | 'treatmentLinks'> & { bodyRegion?: TC3Injury['bodyRegion']; treatmentLinks?: TC3Injury['treatmentLinks'] }) => void
  updateInjury: (id: string, fields: Partial<TC3Injury>) => void
  removeInjury: (id: string) => void

  // Legacy procedures (kept for codec/import compat)
  addProcedure: (proc: Omit<TC3Procedure, 'bodyRegion'> & { bodyRegion?: TC3Procedure['bodyRegion'] }) => void
  updateProcedure: (id: string, fields: Partial<TC3Procedure>) => void
  removeProcedure: (id: string) => void

  // Injury-treatment linking (legacy)
  linkTreatmentToInjury: (injuryId: string, link: TC3InjuryTreatmentLink) => void
  unlinkTreatmentFromInjury: (injuryId: string, treatmentId: string) => void

  // Treatments — Massive Hemorrhage
  addTourniquet: (tq: TC3Tourniquet) => void
  updateTourniquet: (id: string, fields: Partial<TC3Tourniquet>) => void
  removeTourniquet: (id: string) => void
  addHemostatic: (h: TC3Hemostatic) => void
  updateHemostatic: (id: string, fields: Partial<TC3Hemostatic>) => void
  removeHemostatic: (id: string) => void

  // Treatments — Airway
  updateAirway: (fields: Partial<TC3Card['march']['airway']>) => void

  // Treatments — Respiration
  updateNeedleDecomp: (fields: { performed?: boolean; side?: NeedleDecompSide }) => void
  updateChestSeal: (fields: { applied?: boolean; side?: NeedleDecompSide }) => void
  updateChestTube: (v: boolean) => void
  updateRespirationO2: (o2: boolean, method?: string) => void

  // Treatments — Circulation
  addIVAccess: (iv: TC3IVAccess) => void
  removeIVAccess: (id: string) => void
  addFluid: (fluid: { type: string; volume: string; route: MedRoute; time: string }) => void
  removeFluid: (index: number) => void
  addBloodProduct: (product: { type: string; volume: string; route: MedRoute; time: string }) => void
  removeBloodProduct: (index: number) => void

  // Medications
  addMedication: (med: TC3Medication) => void
  updateMedication: (id: string, fields: Partial<TC3Medication>) => void
  removeMedication: (id: string) => void

  // Vitals
  addVitalSet: (vitals: TC3VitalSet) => void
  updateVitalSet: (id: string, fields: Partial<TC3VitalSet>) => void
  removeVitalSet: (id: string) => void

  // Evacuation
  updateEvacuation: (fields: Partial<TC3Card['evacuation']>) => void

  setTriage: (value: TriageCategory) => void

  // OTHER section
  updateOther: (fields: Partial<TC3Card['other']>) => void

  // First Responder
  updateFirstResponder: (fields: Partial<TC3Card['firstResponder']>) => void

  // Notes
  setNotes: (notes: string) => void

  // Casualty queue (MASCAL)
  pushToQueue: () => void
  restoreFromQueue: (cardId: string) => void
  discardFromQueue: (cardId: string) => void
  discardActive: () => void
  clearQueue: () => void
  pushBlankCasualties: (count: number) => void
  setMedevacOverride: <K extends keyof MedevacRequest>(field: K, value: MedevacRequest[K] | undefined) => void
  clearMedevacOverrides: () => void
  hydrateFromIDB: () => Promise<void>
  hydrateQueueFromIDB: () => Promise<void>
}

export type TC3Store = TC3State & TC3Actions

const WIZARD_PAGE_COUNT = 2

export const useTC3Store = create<TC3Store>()((set, get) => ({
  card: createEmptyCard(),
  selectedSection: 'casualty',
  wizardStep: 0,
  showExport: false,
  exportCard: null,
  casualtyQueue: [],
  medevacOverrides: {},

  // Section navigation
  setSelectedSection: (section) => set({ selectedSection: section }),

  // Wizard navigation
  nextWizardStep: () => set((s) => ({ wizardStep: Math.min(s.wizardStep + 1, WIZARD_PAGE_COUNT - 1) })),
  prevWizardStep: () => set((s) => ({ wizardStep: Math.max(s.wizardStep - 1, 0) })),
  setWizardStep: (step) => set({ wizardStep: step }),

  // Export drawer
  openExport: () => set({ showExport: true, exportCard: null }),
  openExportForCard: (card) => set({ showExport: true, exportCard: card }),
  closeExport: () => set({ showExport: false, exportCard: null }),

  // Card lifecycle
  resetCard: () => {
    const fresh = createEmptyCard()
    set({ card: fresh, selectedSection: 'casualty', wizardStep: 0 })
    clearActiveCard()
  },

  // Casualty info
  updateCasualty: (fields) => {
    set((s) => ({ card: { ...s.card, casualty: { ...s.card.casualty, ...fields } } }))
    saveActiveCard(get().card)
  },

  // Mechanism of injury
  toggleMechanism: (type) => {
    set((s) => {
      const types = s.card.mechanism.types.includes(type)
        ? s.card.mechanism.types.filter(t => t !== type)
        : [...s.card.mechanism.types, type]
      return { card: { ...s.card, mechanism: { ...s.card.mechanism, types } } }
    })
    saveActiveCard(get().card)
  },
  setMechanismOther: (description) => {
    set((s) => ({ card: { ...s.card, mechanism: { ...s.card.mechanism, otherDescription: description } } }))
    saveActiveCard(get().card)
  },

  // ── Unified markers ──────────────────────────────────────────────────

  addMarker: (marker) => {
    let placedId = marker.id
    set((s) => {
      const fullMarker: TC3Marker = {
        ...marker,
        bodyRegion: marker.bodyRegion ?? getBodyRegion(marker.x, marker.y),
      }
      const casualty = !s.card.casualty.dateTimeOfTreatment
        ? { ...s.card.casualty, dateTimeOfTreatment: fullMarker.dateTime }
        : s.card.casualty
      const card = { ...s.card, markers: [...s.card.markers, fullMarker], casualty }
      const synced = syncMarkerToCard(card, fullMarker)
      if (!isAmputation(fullMarker)) return { card: synced }
      const settled = settleAmputations(synced, fullMarker.id)
      placedId = settled.focus
      return { card: settled.card }
    })
    saveActiveCard(get().card)
    return placedId
  },

  updateMarker: (id, fields) => {
    set((s) => {
      const markers = s.card.markers.map(m => m.id === id ? { ...m, ...fields } : m)
      const updated = markers.find(m => m.id === id)
      if (!updated) return { card: { ...s.card, markers } }
      let card = syncMarkerToCard({ ...s.card, markers }, updated)
      // Swapping an IV for an IO re-routes everything given through it.
      if (updated.kind === 'intervention') {
        for (const dep of markers.filter(m => m.accessId === id)) card = syncMarkerToCard(card, dep)
      }
      card = settleAmputations(card, id).card
      return { card }
    })
    saveActiveCard(get().card)
  },

  removeMarker: (id) => {
    set((s) => ({
      card: removeMarkerFromCard(
        { ...s.card, markers: s.card.markers.filter(m => m.id !== id) },
        id,
      ),
    }))
    saveActiveCard(get().card)
  },

  // ── Legacy injury actions (preserved for codec/MARCHForm compat) ─────

  addInjury: (injury) => {
    set((s) => {
      const fullInjury: TC3Injury = {
        ...injury,
        bodyRegion: injury.bodyRegion ?? getBodyRegion(injury.x, injury.y),
        treatmentLinks: injury.treatmentLinks ?? [],
      }
      return { card: { ...s.card, injuries: [...s.card.injuries, fullInjury] } }
    })
    saveActiveCard(get().card)
  },
  updateInjury: (id, fields) => {
    set((s) => ({
      card: {
        ...s.card,
        injuries: s.card.injuries.map(inj => inj.id === id ? { ...inj, ...fields } : inj),
      },
    }))
    saveActiveCard(get().card)
  },
  removeInjury: (id) => {
    set((s) => {
      const tourniquets = s.card.march.massiveHemorrhage.tourniquets.map(tq =>
        tq.injuryId === id ? { ...tq, injuryId: undefined } : tq
      )
      const hemostatics = s.card.march.massiveHemorrhage.hemostatics.map(h =>
        h.injuryId === id ? { ...h, injuryId: undefined } : h
      )
      return {
        card: {
          ...s.card,
          injuries: s.card.injuries.filter(inj => inj.id !== id),
          march: {
            ...s.card.march,
            massiveHemorrhage: { ...s.card.march.massiveHemorrhage, tourniquets, hemostatics },
          },
        },
      }
    })
    saveActiveCard(get().card)
  },

  // Legacy procedures
  addProcedure: (proc) => {
    set((s) => {
      const fullProc: TC3Procedure = {
        ...proc,
        bodyRegion: proc.bodyRegion ?? getBodyRegion(proc.x, proc.y),
      }
      const regionLabel = fullProc.bodyRegion
        ? getRegionLabel(fullProc.bodyRegion)
        : `(${Math.round(fullProc.x)}%, ${Math.round(fullProc.y)}%)`
      const ivEntry: TC3IVAccess = {
        id: fullProc.id,
        type: fullProc.type,
        site: regionLabel,
        gauge: fullProc.gauge,
        time: fullProc.time,
      }
      return {
        card: {
          ...s.card,
          procedures: [...s.card.procedures, fullProc],
          march: {
            ...s.card.march,
            circulation: {
              ...s.card.march.circulation,
              ivAccess: [...s.card.march.circulation.ivAccess, ivEntry],
            },
          },
        },
      }
    })
    saveActiveCard(get().card)
  },
  updateProcedure: (id, fields) => {
    set((s) => {
      const procedures = s.card.procedures.map(p => p.id === id ? { ...p, ...fields } : p)
      const updated = procedures.find(p => p.id === id)
      const ivAccess = s.card.march.circulation.ivAccess.map(iv => {
        if (iv.id !== id) return iv
        const patch: Partial<TC3IVAccess> = {}
        if (fields.type) patch.type = fields.type
        if (fields.gauge !== undefined) patch.gauge = fields.gauge
        if (fields.time !== undefined) patch.time = fields.time
        if (updated && fields.bodyRegion !== undefined) {
          patch.site = fields.bodyRegion ? getRegionLabel(fields.bodyRegion) : iv.site
        }
        return { ...iv, ...patch }
      })
      return {
        card: {
          ...s.card,
          procedures,
          march: { ...s.card.march, circulation: { ...s.card.march.circulation, ivAccess } },
        },
      }
    })
    saveActiveCard(get().card)
  },
  removeProcedure: (id) => {
    set((s) => ({
      card: {
        ...s.card,
        procedures: s.card.procedures.filter(p => p.id !== id),
        march: {
          ...s.card.march,
          circulation: {
            ...s.card.march.circulation,
            ivAccess: s.card.march.circulation.ivAccess.filter(iv => iv.id !== id),
          },
        },
      },
    }))
    saveActiveCard(get().card)
  },

  // Injury-treatment linking (legacy)
  linkTreatmentToInjury: (injuryId, link) => {
    set((s) => ({
      card: {
        ...s.card,
        injuries: s.card.injuries.map(inj =>
          inj.id === injuryId
            ? { ...inj, treatmentLinks: [...inj.treatmentLinks, link] }
            : inj
        ),
      },
    }))
    saveActiveCard(get().card)
  },
  unlinkTreatmentFromInjury: (injuryId, treatmentId) => {
    set((s) => ({
      card: {
        ...s.card,
        injuries: s.card.injuries.map(inj =>
          inj.id === injuryId
            ? { ...inj, treatmentLinks: inj.treatmentLinks.filter(l => l.treatmentId !== treatmentId) }
            : inj
        ),
      },
    }))
    saveActiveCard(get().card)
  },

  // Treatments — Massive Hemorrhage
  addTourniquet: (tq) => {
    set((s) => ({ card: { ...s.card, march: { ...s.card.march, massiveHemorrhage: { ...s.card.march.massiveHemorrhage, tourniquets: [...s.card.march.massiveHemorrhage.tourniquets, tq] } } } }))
    saveActiveCard(get().card)
  },
  updateTourniquet: (id, fields) => {
    set((s) => ({ card: { ...s.card, march: { ...s.card.march, massiveHemorrhage: { ...s.card.march.massiveHemorrhage, tourniquets: s.card.march.massiveHemorrhage.tourniquets.map(tq => tq.id === id ? { ...tq, ...fields } : tq) } } } }))
    saveActiveCard(get().card)
  },
  removeTourniquet: (id) => {
    set((s) => ({ card: { ...s.card, march: { ...s.card.march, massiveHemorrhage: { ...s.card.march.massiveHemorrhage, tourniquets: s.card.march.massiveHemorrhage.tourniquets.filter(tq => tq.id !== id) } } } }))
    saveActiveCard(get().card)
  },
  addHemostatic: (h) => {
    set((s) => ({ card: { ...s.card, march: { ...s.card.march, massiveHemorrhage: { ...s.card.march.massiveHemorrhage, hemostatics: [...s.card.march.massiveHemorrhage.hemostatics, h] } } } }))
    saveActiveCard(get().card)
  },
  updateHemostatic: (id, fields) => {
    set((s) => ({ card: { ...s.card, march: { ...s.card.march, massiveHemorrhage: { ...s.card.march.massiveHemorrhage, hemostatics: s.card.march.massiveHemorrhage.hemostatics.map(h => h.id === id ? { ...h, ...fields } : h) } } } }))
    saveActiveCard(get().card)
  },
  removeHemostatic: (id) => {
    set((s) => ({ card: { ...s.card, march: { ...s.card.march, massiveHemorrhage: { ...s.card.march.massiveHemorrhage, hemostatics: s.card.march.massiveHemorrhage.hemostatics.filter(h => h.id !== id) } } } }))
    saveActiveCard(get().card)
  },

  // Treatments — Airway
  updateAirway: (fields) => {
    set((s) => ({ card: { ...s.card, march: { ...s.card.march, airway: { ...s.card.march.airway, ...fields } } } }))
    saveActiveCard(get().card)
  },

  // Treatments — Respiration
  updateNeedleDecomp: (fields) => {
    set((s) => ({ card: { ...s.card, march: { ...s.card.march, respiration: { ...s.card.march.respiration, needleDecomp: { ...s.card.march.respiration.needleDecomp, ...fields } } } } }))
    saveActiveCard(get().card)
  },
  updateChestSeal: (fields) => {
    set((s) => ({ card: { ...s.card, march: { ...s.card.march, respiration: { ...s.card.march.respiration, chestSeal: { ...s.card.march.respiration.chestSeal, ...fields } } } } }))
    saveActiveCard(get().card)
  },
  updateChestTube: (v) => {
    set((s) => ({ card: { ...s.card, march: { ...s.card.march, respiration: { ...s.card.march.respiration, chestTube: v } } } }))
    saveActiveCard(get().card)
  },
  updateRespirationO2: (o2, method) => {
    set((s) => ({ card: { ...s.card, march: { ...s.card.march, respiration: { ...s.card.march.respiration, o2, ...(method !== undefined ? { o2Method: method } : {}) } } } }))
    saveActiveCard(get().card)
  },

  // Treatments — Circulation
  addIVAccess: (iv) => {
    set((s) => ({ card: { ...s.card, march: { ...s.card.march, circulation: { ...s.card.march.circulation, ivAccess: [...s.card.march.circulation.ivAccess, iv] } } } }))
    saveActiveCard(get().card)
  },
  removeIVAccess: (id) => {
    set((s) => ({ card: { ...s.card, march: { ...s.card.march, circulation: { ...s.card.march.circulation, ivAccess: s.card.march.circulation.ivAccess.filter(iv => iv.id !== id) } } } }))
    saveActiveCard(get().card)
  },
  addFluid: (fluid) => {
    set((s) => ({ card: { ...s.card, march: { ...s.card.march, circulation: { ...s.card.march.circulation, fluids: [...s.card.march.circulation.fluids, fluid] } } } }))
    saveActiveCard(get().card)
  },
  removeFluid: (index) => {
    set((s) => ({ card: { ...s.card, march: { ...s.card.march, circulation: { ...s.card.march.circulation, fluids: s.card.march.circulation.fluids.filter((_, i) => i !== index) } } } }))
    saveActiveCard(get().card)
  },
  addBloodProduct: (product) => {
    set((s) => ({ card: { ...s.card, march: { ...s.card.march, circulation: { ...s.card.march.circulation, bloodProducts: [...s.card.march.circulation.bloodProducts, product] } } } }))
    saveActiveCard(get().card)
  },
  removeBloodProduct: (index) => {
    set((s) => ({ card: { ...s.card, march: { ...s.card.march, circulation: { ...s.card.march.circulation, bloodProducts: s.card.march.circulation.bloodProducts.filter((_, i) => i !== index) } } } }))
    saveActiveCard(get().card)
  },

  // Medications
  addMedication: (med) => {
    set((s) => ({ card: { ...s.card, medications: [...s.card.medications, med] } }))
    saveActiveCard(get().card)
  },
  updateMedication: (id, fields) => {
    set((s) => ({ card: { ...s.card, medications: s.card.medications.map(m => m.id === id ? { ...m, ...fields } : m) } }))
    saveActiveCard(get().card)
  },
  removeMedication: (id) => {
    set((s) => ({ card: { ...s.card, medications: s.card.medications.filter(m => m.id !== id) } }))
    saveActiveCard(get().card)
  },

  // Vitals
  addVitalSet: (vitals) => {
    set((s) => ({ card: { ...s.card, vitals: [...s.card.vitals, vitals] } }))
    saveActiveCard(get().card)
  },
  updateVitalSet: (id, fields) => {
    set((s) => ({ card: { ...s.card, vitals: s.card.vitals.map(v => v.id === id ? { ...v, ...fields } : v) } }))
    saveActiveCard(get().card)
  },
  removeVitalSet: (id) => {
    set((s) => ({ card: { ...s.card, vitals: s.card.vitals.filter(v => v.id !== id) } }))
    saveActiveCard(get().card)
  },

  // Evacuation
  updateEvacuation: (fields) => {
    set((s) => ({ card: { ...s.card, evacuation: { ...s.card.evacuation, ...fields } } }))
    saveActiveCard(get().card)
  },

  setTriage: (value) => {
    set((s) => ({
      card: {
        ...s.card,
        triage: value,
        evacuation: value
          ? { ...s.card.evacuation, priority: triageDefaultEvac(value) }
          : s.card.evacuation,
      },
    }))
    saveActiveCard(get().card)
  },

  // OTHER section
  updateOther: (fields) => {
    set((s) => ({ card: { ...s.card, other: { ...s.card.other, ...fields } } }))
    saveActiveCard(get().card)
  },

  // First Responder
  updateFirstResponder: (fields) => {
    set((s) => ({ card: { ...s.card, firstResponder: { ...s.card.firstResponder, ...fields } } }))
    saveActiveCard(get().card)
  },

  // Notes
  setNotes: (notes) => {
    set((s) => ({ card: { ...s.card, notes } }))
    saveActiveCard(get().card)
  },

  // Casualty queue (MASCAL)
  pushToQueue: () => {
    const currentCard = get().card
    const entry: TC3QueueEntry = { card: currentCard, queuedAt: new Date().toISOString() }
    const fresh = createEmptyCard()
    set((s) => ({
      card: fresh,
      casualtyQueue: [entry, ...s.casualtyQueue],
      selectedSection: 'casualty',
      wizardStep: 0,
    }))
    saveQueueEntry(entry)
    saveActiveCard(fresh)
  },

  restoreFromQueue: (cardId) => {
    const s = get()
    const target = s.casualtyQueue.find(e => e.card.id === cardId)
    if (!target) return
    const displaced = s.card
    const displacedEntry: TC3QueueEntry = { card: displaced, queuedAt: new Date().toISOString() }
    const newQueue = s.casualtyQueue
      .filter(e => e.card.id !== cardId)
      .concat(displacedEntry)
    set({ card: target.card, casualtyQueue: newQueue })
    saveActiveCard(target.card)
    saveQueueEntry(displacedEntry)
    removeQueueEntry(cardId)
  },

  discardFromQueue: (cardId) => {
    set((s) => ({ casualtyQueue: s.casualtyQueue.filter(e => e.card.id !== cardId) }))
    removeQueueEntry(cardId)
  },

  discardActive: () => {
    const s = get()
    if (s.casualtyQueue.length > 0) {
      const [next, ...rest] = s.casualtyQueue
      set({ card: next.card, casualtyQueue: rest, selectedSection: 'casualty', wizardStep: 0 })
      removeQueueEntry(next.card.id)
      saveActiveCard(next.card)
    } else {
      const fresh = createEmptyCard()
      set({ card: fresh, selectedSection: 'casualty', wizardStep: 0 })
      clearActiveCard()
      saveActiveCard(fresh)
    }
  },

  clearQueue: () => {
    set({ casualtyQueue: [], medevacOverrides: {} })
    clearQueueIdb()
  },

  pushBlankCasualties: (count) => {
    if (count <= 0) return
    const now = new Date().toISOString()
    const blanks: TC3QueueEntry[] = []
    for (let i = 0; i < count; i++) {
      blanks.push({ card: createEmptyCard(), queuedAt: now })
    }
    set((s) => ({ casualtyQueue: [...blanks, ...s.casualtyQueue] }))
    blanks.forEach(saveQueueEntry)
  },

  setMedevacOverride: (field, value) => {
    set((s) => {
      const next = { ...s.medevacOverrides }
      if (value === undefined) delete next[field]
      else next[field] = value
      return { medevacOverrides: next }
    })
  },

  clearMedevacOverrides: () => set({ medevacOverrides: {} }),

  hydrateFromIDB: async () => {
    const card = await loadActiveCard()
    if (card) set({ card: normalizeCard(card) })
    const queue = await loadQueue()
    if (queue.length > 0) set({ casualtyQueue: queue.map(e => ({ ...e, card: normalizeCard(e.card) })) })
  },

  hydrateQueueFromIDB: async () => {
    const queue = await loadQueue()
    if (queue.length > 0) set({ casualtyQueue: queue.map(e => ({ ...e, card: normalizeCard(e.card) })) })
  },

}))

export function hydrateTC3Store(): Promise<void> {
  return useTC3Store.getState().hydrateFromIDB()
}
