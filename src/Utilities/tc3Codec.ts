// Utilities/tc3Codec.ts
// Compact encoding/decoding for TC3 Card barcode — mirrors noteParser pattern.
// Encoded string starts with "TC3|" prefix so the decoder knows the path.

import { compressText, decompressText } from './textCodec'
import type {
  TC3Card, TC3Marker, MarkerKind, MechanismType, InjuryType, BodyRegion, TourniquetType,
  TreatmentCategory, TC3InjuryTreatmentLink, TriagePriority,
  AVPU, EvacPriority, MedRoute, MedCategory, IVType, NeedleDecompSide,
  TQCategory, DressingType,
} from '../Types/TC3Types'
import { triageCode, triageFromCode } from './tc3Triage'

const KIND_CODE: Record<MarkerKind, string> = {
  injury: 'i', treatment: 't', intervention: 'a', med: 'm', fluid: 'f', blood: 'b',
}
const CODE_KIND: Record<string, MarkerKind> = {
  i: 'injury', t: 'treatment', a: 'intervention', m: 'med', f: 'fluid', b: 'blood',
}

/** Pin fields every kind carries — only its own are populated. */
function blankPin(x: number, y: number, bodyRegion: BodyRegion | '', dateTime: string): TC3Marker {
  return {
    id: crypto.randomUUID(), x, y, bodyRegion,
    kind: 'injury', code: '',
    gauge: '', tqType: 'CAT', tqCategory: 'Extremity', dressingType: 'Hemostatic',
    dose: '', volume: '', route: '', medCategory: '',
    side: '', detail: '', accessId: '',
    priority: '', dateTime, description: '',
  }
}

// ── Encoding ──────────────────────────────────────────────────

/** Encode a TC3Card into a compact pipe-delimited string with TC3| prefix. */
export function encodeTC3Card(card: TC3Card, userId?: string): string {
  const parts: string[] = ['TC3']

  // C: Casualty info (compressed) — now includes sex, service, allergies
  const c = card.casualty
  const casualtyStr = [c.battleRosterNo, c.lastName, c.firstName, c.last4, c.unit, c.dateTimeOfInjury, c.dateTimeOfTreatment, c.sex, c.service, c.allergies, c.ht, c.wt, c.lmp].join('~')
  if (casualtyStr.replace(/~/g, '')) parts.push(`C${compressText(casualtyStr)}`)

  // M: Mechanism types + other
  if (card.mechanism.types.length > 0) {
    let seg = `M${card.mechanism.types.join(',')}`
    if (card.mechanism.otherDescription) seg += `~${compressText(card.mechanism.otherDescription)}`
    parts.push(seg)
  }

  // J: Injuries (id not needed for encoding — positional)
  if (card.injuries.length > 0) {
    const injStrs = card.injuries.map(inj => {
      let s = `${Math.round(inj.x)},${Math.round(inj.y)},${inj.type}`
      const hasDesc = !!inj.description
      const hasRegion = !!inj.bodyRegion
      const hasLinks = inj.treatmentLinks && inj.treatmentLinks.length > 0
      if (hasDesc || hasRegion || hasLinks) {
        s += ',' + (inj.description ? compressText(inj.description) : '')
      }
      if (hasRegion || hasLinks) {
        s += ',' + (inj.bodyRegion || '')
      }
      if (hasLinks) {
        const linkStr = inj.treatmentLinks.map(l =>
          `${l.treatmentCategory}:${l.treatmentId}:${compressText(l.description)}`
        ).join('&')
        s += ',' + linkStr
      }
      return s
    })
    parts.push(`J${injStrs.join(';')}`)
  }

  // P: Pins — one placed item each (kind + code). Supersedes the X record, whose
  // compound markers decode by splitting one pin per item.
  if (card.markers.length > 0) {
    const mStrs = card.markers.map(m => [
      Math.round(m.x),
      Math.round(m.y),
      KIND_CODE[m.kind],
      m.code,
      m.gauge || '-',
      m.tqType,
      m.tqCategory,
      m.dressingType,
      m.dose || '-',
      m.volume || '-',
      m.route || '-',
      m.medCategory || '-',
      m.priority || '-',
      m.dateTime || '-',
      m.bodyRegion || '-',
      m.description ? compressText(m.description) : '-',
      m.side || '-',
      m.detail ? compressText(m.detail) : '-',
    ].join(','))
    parts.push(`P${mStrs.join(';')}`)
  }

  // T: Tourniquets — now includes tqCategory
  if (card.march.massiveHemorrhage.tourniquets.length > 0) {
    const tqStrs = card.march.massiveHemorrhage.tourniquets.map(tq =>
      `${tq.type},${tq.location},${tq.time},${tq.tqCategory}`
    )
    parts.push(`T${tqStrs.join(';')}`)
  }

  // K: Hemostatics / Dressings — now includes dressingType
  if (card.march.massiveHemorrhage.hemostatics.length > 0) {
    const hStrs = card.march.massiveHemorrhage.hemostatics.map(h =>
      `${h.type},${h.location},${h.dressingType}`
    )
    parts.push(`K${hStrs.join(';')}`)
  }

  // A: Airway (bitmask: intact=1, npa=2, cric=4, ett=8, supraglottic=16, chinLift=32)
  // + airwayType
  {
    const a = card.march.airway
    let mask = 0
    if (a.intact) mask |= 1
    if (a.npa) mask |= 2
    if (a.cric) mask |= 4
    if (a.ett) mask |= 8
    if (a.supraglottic) mask |= 16
    if (a.chinLift) mask |= 32
    if (mask || a.airwayType) {
      let seg = `A${mask.toString(36)}`
      if (a.airwayType) seg += `~${compressText(a.airwayType)}`
      parts.push(seg)
    }
  }

  // R: Respiration — now includes chestTube
  {
    const r = card.march.respiration
    const rParts: string[] = []
    if (r.needleDecomp.performed) rParts.push(`N${encodeSide(r.needleDecomp.side)}`)
    if (r.chestSeal.applied) rParts.push(`S${encodeSide(r.chestSeal.side)}`)
    if (r.o2) rParts.push(`O${compressText(r.o2Method)}`)
    if (r.chestTube) rParts.push('CT')
    if (rParts.length) parts.push(`R${rParts.join(',')}`)
  }

  // V: IV/IO access
  if (card.march.circulation.ivAccess.length > 0) {
    const ivStrs = card.march.circulation.ivAccess.map(iv =>
      `${iv.type},${iv.site},${iv.gauge}`
    )
    parts.push(`V${ivStrs.join(';')}`)
  }

  // L: Fluids — now includes route, time
  if (card.march.circulation.fluids.length > 0) {
    const fStrs = card.march.circulation.fluids.map(f => `${f.type},${f.volume},${f.route},${f.time}`)
    parts.push(`L${fStrs.join(';')}`)
  }

  // B: Blood products — now includes route, time
  if (card.march.circulation.bloodProducts.length > 0) {
    const bStrs = card.march.circulation.bloodProducts.map(b => `${b.type},${b.volume},${b.route},${b.time}`)
    parts.push(`B${bStrs.join(';')}`)
  }

  // D: Medications administered — now includes category
  if (card.medications.length > 0) {
    const mStrs = card.medications.map(m =>
      `${m.name},${m.dose},${m.route},${m.time},${m.category}`
    )
    parts.push(`D${compressText(mStrs.join(';'))}`)
  }

  // W: Vitals — pulseLocation + per-set AVPU/GCS (eye, verbal, motor)
  if (card.vitals.length > 0) {
    const vStrs = card.vitals.map(v => {
      const e = v.gcs?.eye ?? ''
      const ve = v.gcs?.verbal ?? ''
      const m = v.gcs?.motor ?? ''
      return `${v.time},${v.pulse},${v.bp},${v.rr},${v.spo2},${v.avpu},${v.painScale},${v.pulseLocation},${e},${ve},${m},${v.temp ?? ''},${v.tempRoute ?? ''}`
    })
    parts.push(`W${compressText(vStrs.join(';'))}`)
  }

  if (card.evacuation.priority || card.triage) {
    parts.push(`E${card.evacuation.priority || '-'}${card.triage ? `~${triageCode(card.triage)}` : ''}`)
  }

  // N: Notes
  if (card.notes.trim()) {
    parts.push(`N${compressText(card.notes.trim())}`)
  }

  // O: Other section
  {
    const o = card.other
    const oParts: string[] = []
    if (o.combatPillPack) oParts.push('P')
    if (o.eyeShield.applied) oParts.push(`E${o.eyeShield.side || '-'}`)
    if (o.splint) oParts.push('S')
    if (o.hypothermiaPrevention.applied) oParts.push(`H${compressText(o.hypothermiaPrevention.type)}`)
    if (oParts.length) parts.push(`O${oParts.join(',')}`)
  }

  // F: First Responder
  {
    const fr = card.firstResponder
    if (fr.lastName || fr.firstName || fr.last4) {
      parts.push(`F${compressText([fr.lastName, fr.firstName, fr.last4].join('~'))}`)
    }
  }

  // I: User ID
  if (userId) {
    parts.push(`I${userId.replace(/-/g, '')}`)
  }

  return parts.join('|')
}

// ── Decoding ──────────────────────────────────────────────────

export interface ParsedTC3 {
  card: TC3Card
  userId: string | null
}

/** Detect whether an encoded string is a TC3 card (starts with "TC3|"). */
export function isTC3Encoding(encoded: string): boolean {
  return encoded.startsWith('TC3|')
}

/** Parse a TC3-encoded pipe-delimited string back into a TC3Card. */
export function parseTC3Encoding(encoded: string): ParsedTC3 | null {
  if (!isTC3Encoding(encoded)) return null

  const parts = encoded.split('|')
  // parts[0] === 'TC3'

  const card: TC3Card = {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    casualty: { battleRosterNo: '', lastName: '', firstName: '', last4: '', unit: '', sex: '', bloodType: '', service: '', allergies: '', ht: '', wt: '', lmp: '', dateTimeOfInjury: '', dateTimeOfTreatment: '' },
    mechanism: { types: [], otherDescription: '' },
    injuries: [],
    procedures: [],
    markers: [],
    march: {
      massiveHemorrhage: { tourniquets: [], hemostatics: [] },
      airway: { intact: false, npa: false, cric: false, ett: false, supraglottic: false, chinLift: false, airwayType: '' },
      respiration: { needleDecomp: { performed: false, side: 'none' }, chestSeal: { applied: false, side: 'none' }, chestTube: false, o2: false, o2Method: '' },
      circulation: { ivAccess: [], fluids: [], bloodProducts: [] },
    },
    medications: [],
    vitals: [],
    evacuation: { priority: '' },
    triage: '',
    other: {
      combatPillPack: false,
      eyeShield: { applied: false, side: '' },
      splint: false,
      hypothermiaPrevention: { applied: false, type: '' },
    },
    firstResponder: { lastName: '', firstName: '', last4: '' },
    notes: '',
  }
  let userId: string | null = null

  for (let i = 1; i < parts.length; i++) {
    const part = parts[i]
    if (!part) continue
    const prefix = part[0]
    const value = part.substring(1)

    switch (prefix) {
      case 'C': {
        const segs = decompressText(value).split('~')
        card.casualty.battleRosterNo = segs[0] ?? ''
        card.casualty.lastName = segs[1] ?? ''
        card.casualty.firstName = segs[2] ?? ''
        card.casualty.last4 = segs[3] ?? ''
        card.casualty.unit = segs[4] ?? ''
        card.casualty.dateTimeOfInjury = segs[5] ?? ''
        card.casualty.dateTimeOfTreatment = segs[6] ?? ''
        card.casualty.sex = (segs[7] ?? '') as '' | 'M' | 'F'
        card.casualty.service = segs[8] ?? ''
        card.casualty.allergies = segs[9] ?? ''
        card.casualty.ht = segs[10] ?? ''
        card.casualty.wt = segs[11] ?? ''
        card.casualty.lmp = segs[12] ?? ''
        break
      }
      case 'M': {
        const [typesStr, otherCompressed] = value.split('~')
        card.mechanism.types = typesStr.split(',') as MechanismType[]
        if (otherCompressed) card.mechanism.otherDescription = decompressText(otherCompressed)
        break
      }
      case 'J': {
        const injStrs = value.split(';')
        card.injuries = injStrs.map(s => {
          const segs = s.split(',')
          let treatmentLinks: TC3InjuryTreatmentLink[] = []
          if (segs[5]) {
            treatmentLinks = segs.slice(5).join(',').split('&').map(linkStr => {
              const [cat, tid, descComp] = linkStr.split(':')
              return {
                treatmentCategory: (cat || 'other') as TreatmentCategory,
                treatmentId: tid || '',
                description: descComp ? decompressText(descComp) : '',
              }
            }).filter(l => l.treatmentId)
          }
          return {
            id: crypto.randomUUID(),
            x: parseInt(segs[0], 10),
            y: parseInt(segs[1], 10),
            type: segs[2] as InjuryType,
            description: segs[3] ? decompressText(segs[3]) : '',
            bodyRegion: (segs[4] || '') as BodyRegion | '',
            treatmentLinks,
          }
        })
        break
      }
      case 'P': {
        card.markers = value.split(';').map(str => {
          const segs = str.split(',')
          const pin = blankPin(
            parseInt(segs[0], 10),
            parseInt(segs[1], 10),
            (segs[14] === '-' ? '' : (segs[14] ?? '')) as BodyRegion | '',
            segs[13] === '-' ? '' : (segs[13] ?? ''),
          )
          return {
            ...pin,
            kind: CODE_KIND[segs[2]] ?? 'injury',
            code: segs[3] ?? '',
            gauge: segs[4] === '-' ? '' : (segs[4] ?? ''),
            tqType: (segs[5] ?? 'CAT') as TourniquetType,
            tqCategory: (segs[6] ?? 'Extremity') as TQCategory,
            dressingType: (segs[7] ?? 'Hemostatic') as DressingType,
            dose: segs[8] === '-' ? '' : (segs[8] ?? ''),
            volume: segs[9] === '-' ? '' : (segs[9] ?? ''),
            route: (segs[10] === '-' ? '' : (segs[10] ?? '')) as MedRoute | '',
            medCategory: (segs[11] === '-' ? '' : (segs[11] ?? '')) as MedCategory | '',
            priority: (segs[12] === '-' ? '' : (segs[12] ?? '')) as TriagePriority,
            description: segs[15] && segs[15] !== '-' ? decompressText(segs[15]) : '',
            side: (segs[16] === '-' ? '' : (segs[16] ?? '')) as TC3Marker['side'],
            detail: segs[17] && segs[17] !== '-' ? decompressText(segs[17]) : '',
          }
        })
        break
      }
      case 'X': {
        // Legacy compound markers — one pin per item, stacked up the figure so
        // the split pins don't land on top of each other.
        const out: TC3Marker[] = []
        for (const str of value.split(';')) {
          const segs = str.split(',')
          const x = parseInt(segs[0], 10)
          const y = parseInt(segs[1], 10)
          const region = (segs[11] === '-' ? '' : (segs[11] ?? '')) as BodyRegion | ''
          const dateTime = segs[10] === '-' ? '' : (segs[10] ?? '')
          const description = segs[12] && segs[12] !== '-' ? decompressText(segs[12]) : ''
          const items: { kind: MarkerKind; code: string }[] = [
            ...(segs[2] === '-' || !segs[2] ? [] : segs[2].split('+').map(c => ({ kind: 'injury' as MarkerKind, code: c }))),
            ...(segs[3] === '-' || !segs[3] ? [] : segs[3].split('+').map(c => ({ kind: 'treatment' as MarkerKind, code: c }))),
            ...(segs[4] === '-' || !segs[4] ? [] : segs[4].split('+').map(c => ({ kind: 'intervention' as MarkerKind, code: c }))),
          ]
          items.forEach((it, idx) => {
            out.push({
              ...blankPin(x, Math.max(0, y - idx * 2), region, dateTime),
              kind: it.kind,
              code: it.code,
              gauge: segs[5] === '-' ? '' : (segs[5] ?? ''),
              tqType: (segs[6] ?? 'CAT') as TourniquetType,
              tqCategory: (segs[7] ?? 'Extremity') as TQCategory,
              dressingType: (segs[8] ?? 'Hemostatic') as DressingType,
              priority: (segs[9] === '-' ? '' : (segs[9] ?? '')) as TriagePriority,
              description: idx === 0 ? description : '',
            })
          })
        }
        card.markers = out
        break
      }
      case 'T': {
        const tqStrs = value.split(';')
        card.march.massiveHemorrhage.tourniquets = tqStrs.map(s => {
          const segs = s.split(',')
          return {
            id: crypto.randomUUID(),
            type: segs[0] as TourniquetType,
            location: segs[1] ?? '',
            time: segs[2] ?? '',
            tqCategory: (segs[3] ?? 'Extremity') as TQCategory,
          }
        })
        break
      }
      case 'K': {
        const hStrs = value.split(';')
        card.march.massiveHemorrhage.hemostatics = hStrs.map(s => {
          const segs = s.split(',')
          return {
            id: crypto.randomUUID(),
            applied: true,
            type: segs[0] ?? '',
            location: segs[1] ?? '',
            dressingType: (segs[2] ?? 'Hemostatic') as DressingType,
          }
        })
        break
      }
      case 'A': {
        const [maskStr, typeCompressed] = value.split('~')
        const mask = parseInt(maskStr, 36)
        card.march.airway.intact = !!(mask & 1)
        card.march.airway.npa = !!(mask & 2)
        card.march.airway.cric = !!(mask & 4)
        card.march.airway.ett = !!(mask & 8)
        card.march.airway.supraglottic = !!(mask & 16)
        card.march.airway.chinLift = !!(mask & 32)
        if (typeCompressed) card.march.airway.airwayType = decompressText(typeCompressed)
        break
      }
      case 'R': {
        const rParts = value.split(',')
        for (const rp of rParts) {
          if (rp === 'CT') {
            card.march.respiration.chestTube = true
          } else if (rp.startsWith('N')) {
            card.march.respiration.needleDecomp = { performed: true, side: decodeSide(rp[1]) }
          } else if (rp.startsWith('S')) {
            card.march.respiration.chestSeal = { applied: true, side: decodeSide(rp[1]) }
          } else if (rp.startsWith('O')) {
            card.march.respiration.o2 = true
            card.march.respiration.o2Method = decompressText(rp.substring(1))
          }
        }
        break
      }
      case 'V': {
        const ivStrs = value.split(';')
        card.march.circulation.ivAccess = ivStrs.map(s => {
          const segs = s.split(',')
          return { id: crypto.randomUUID(), type: segs[0] as IVType, site: segs[1] ?? '', gauge: segs[2] ?? '', time: '' }
        })
        break
      }
      case 'L': {
        const fStrs = value.split(';')
        card.march.circulation.fluids = fStrs.map(s => {
          const segs = s.split(',')
          return { type: segs[0] ?? '', volume: segs[1] ?? '', route: (segs[2] ?? 'IV') as MedRoute, time: segs[3] ?? '' }
        })
        break
      }
      case 'B': {
        const bStrs = value.split(';')
        card.march.circulation.bloodProducts = bStrs.map(s => {
          const segs = s.split(',')
          return { type: segs[0] ?? '', volume: segs[1] ?? '', route: (segs[2] ?? 'IV') as MedRoute, time: segs[3] ?? '' }
        })
        break
      }
      case 'D': {
        const mStrs = decompressText(value).split(';')
        card.medications = mStrs.map(s => {
          const segs = s.split(',')
          return {
            id: crypto.randomUUID(),
            name: segs[0] ?? '',
            dose: segs[1] ?? '',
            route: (segs[2] ?? 'IV') as MedRoute,
            time: segs[3] ?? '',
            category: (segs[4] ?? 'Other') as MedCategory,
          }
        })
        break
      }
      case 'W': {
        const vStrs = decompressText(value).split(';')
        card.vitals = vStrs.map(s => {
          const segs = s.split(',')
          const eye = segs[8] ? parseInt(segs[8], 10) : NaN
          const verbal = segs[9] ? parseInt(segs[9], 10) : NaN
          const motor = segs[10] ? parseInt(segs[10], 10) : NaN
          const gcs = (!isNaN(eye) || !isNaN(verbal) || !isNaN(motor))
            ? { eye: eye || 0, verbal: verbal || 0, motor: motor || 0 }
            : null
          return {
            id: crypto.randomUUID(),
            time: segs[0] ?? '',
            pulse: segs[1] ?? '',
            bp: segs[2] ?? '',
            rr: segs[3] ?? '',
            spo2: segs[4] ?? '',
            avpu: (segs[5] || '') as AVPU | '',
            painScale: segs[6] ?? '',
            pulseLocation: segs[7] ?? '',
            temp: segs[11] ?? '',
            tempRoute: (segs[12] ?? '') as 'oral' | 'rectal' | '',
            gcs,
          }
        })
        break
      }
      case 'E': {
        const subs = value.split('~')
        const prio = subs[0]
        card.evacuation.priority = (prio === '-' ? '' : prio) as EvacPriority
        const tcode = subs[1] ?? ''
        card.triage = tcode === 'X' ? 'Expectant' : triageFromCode(tcode)
        break
      }
      case 'N':
        card.notes = decompressText(value)
        break
      case 'O': {
        const oParts = value.split(',')
        for (const op of oParts) {
          if (op === 'P') card.other.combatPillPack = true
          else if (op === 'S') card.other.splint = true
          else if (op.startsWith('E')) {
            card.other.eyeShield.applied = true
            card.other.eyeShield.side = (op.substring(1) === '-' ? '' : op.substring(1)) as '' | 'R' | 'L' | 'both'
          }
          else if (op.startsWith('H')) {
            card.other.hypothermiaPrevention.applied = true
            card.other.hypothermiaPrevention.type = decompressText(op.substring(1))
          }
        }
        break
      }
      case 'F': {
        const frSegs = decompressText(value).split('~')
        card.firstResponder.lastName = frSegs[0] ?? ''
        card.firstResponder.firstName = frSegs[1] ?? ''
        card.firstResponder.last4 = frSegs[2] ?? ''
        break
      }
      case 'I':
        if (value.length === 32) {
          userId = `${value.slice(0,8)}-${value.slice(8,12)}-${value.slice(12,16)}-${value.slice(16,20)}-${value.slice(20)}`
        }
        break
    }
  }

  // accessId is a local uuid, so it is never encoded — each decoded product
  // re-binds to the nearest IV/IO on the card instead.
  const lines = card.markers.filter(m => m.kind === 'intervention')
  if (lines.length > 0) {
    card.markers = card.markers.map(m => {
      if (m.kind !== 'fluid' && m.kind !== 'blood') return m
      const d2 = (a: TC3Marker) => (a.x - m.x) ** 2 + (a.y - m.y) ** 2
      const nearest = lines.reduce((best, a) => (d2(a) < d2(best) ? a : best))
      return { ...m, accessId: nearest.id, route: nearest.code as TC3Marker['route'] }
    })
  }

  // Auto-migrate legacy injuries/procedures → pins
  if (card.markers.length === 0 && (card.injuries.length > 0 || (card as any).procedures?.length > 0)) {
    const fallbackDT = card.casualty.dateTimeOfTreatment || new Date().toISOString().slice(0, 16)
    for (const inj of card.injuries) {
      card.markers.push({
        ...blankPin(inj.x, inj.y, inj.bodyRegion, fallbackDT),
        id: inj.id,
        kind: 'injury',
        code: inj.type,
        description: inj.description,
      })
      ;(inj.treatmentLinks ?? []).forEach((l, idx) => {
        card.markers.push({
          ...blankPin(inj.x, Math.max(0, inj.y - (idx + 1) * 2), inj.bodyRegion, fallbackDT),
          kind: 'treatment',
          code: l.treatmentCategory,
        })
      })
    }
  }

  return { card, userId }
}

// ── Side encoding helpers ─────────────────────────────────────

function encodeSide(side: NeedleDecompSide): string {
  switch (side) {
    case 'left': return 'L'
    case 'right': return 'R'
    case 'bilateral': return 'B'
    default: return '-'
  }
}

function decodeSide(ch: string | undefined): NeedleDecompSide {
  switch (ch) {
    case 'L': return 'left'
    case 'R': return 'right'
    case 'B': return 'bilateral'
    default: return 'none'
  }
}
