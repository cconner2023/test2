import type { BodyRegion, EvacPriority, MechanismType, TC3VitalSet, TriageCategory } from '../../Types/TC3Types'
import { MARKER_TYPES, type MarkerCatalogItem } from '../../Utilities/tc3MarkerCatalog'
import { getRegionLabel } from '../../Utilities/bodyRegionMap'
import type { DictExtraction, Proposal, StatedAccess } from './types'
import {
  ACCESS_ALIASES, EVAC_ALIASES, FLUID_ALIASES, INJURY_ALIASES, MECHANISM_ALIASES, MED_ALIASES,
  TREATMENT_ALIASES, TRIAGE_ALIASES, anyPhrase, canonical, casualtyBloodType, digitTokens, normalizeDose,
  normalizeRoute, normalizeTime, normalizeTranscript, normalizeVolume, parseBloodType,
  resolveRegion, unitBloodType,
} from './vocab'

const ITEMS = MARKER_TYPES.flatMap((g) => g.items)
const itemById = (id: string) => ITEMS.find((i) => i.id === id)

const DEFAULT_REGION: Record<string, BodyRegion> = {
  'tx:npa': 'head-front',
  'tx:ett': 'head-front',
  'tx:supraglottic': 'head-front',
  'tx:chinLift': 'head-front',
  'tx:o2': 'head-front',
  'tx:eyeShield': 'head-front',
  'tx:cric': 'neck-front',
  'tx:hypothermia': 'abdomen',
  'acc:IV': 'forearm-left-front',
  'acc:IO': 'upper-arm-left-front',
}

const INJURY_FALLBACK: BodyRegion = 'abdomen'

const ROUTE_WORDS: Record<string, string[]> = {
  IV: ['iv', 'intravenous'],
  IM: ['im', 'intramuscular'],
  IO: ['io', 'intraosseous'],
  PO: ['po', 'oral', 'by mouth'],
  IN: ['intranasal', 'nasal'],
  PR: ['pr', 'rectal'],
  topical: ['topical'],
}

interface Check { grounded: boolean; issues: string[] }

function numbersGrounded(value: string, digits: Set<string>, what: string, c: Check) {
  for (const n of value.match(/\d+(?:\.\d+)?/g) ?? []) {
    const alt = n.replace(/^0+(?=\d)/, '')
    if (!digits.has(n) && !digits.has(alt)) {
      c.grounded = false
      c.issues.push(`${what} "${n}" not heard in transcript`)
    }
  }
}

function regionCheck(phrase: string, norm: string, c: Check, fallback?: { region?: BodyRegion }): BodyRegion | '' {
  if (!phrase.trim()) return ''
  const r = resolveRegion(phrase)
  if (r.issue) c.issues.push(r.issue)
  if (r.side) {
    const sideRe = new RegExp(`\\b(${r.side}|${r.side === 'left' ? 'lt' : 'rt'})\\b`)
    if (!sideRe.test(norm)) {
      c.grounded = false
      c.issues.push(`"${r.side}" not heard in transcript`)
    }
  }
  for (const w of r.partWords) {
    if (!anyPhrase(norm, [w])) {
      c.grounded = false
      c.issues.push(`"${w}" not heard in transcript`)
    }
  }
  if (fallback) fallback.region = r.fallback
  return r.region
}

function statedAccess(route: string, region: string | undefined): StatedAccess | undefined {
  if (route !== 'IV' && route !== 'IO') return undefined
  return { code: route, region: region ? resolveRegion(region).region : '' }
}

function hhmm(t: string): string {
  return t ? `${t.slice(0, 2)}:${t.slice(2)}` : ''
}

export function buildProposals(ext: DictExtraction, transcript: string): Proposal[] {
  const norm = normalizeTranscript(transcript)
  const digits = digitTokens(norm)
  const out: Proposal[] = []
  let n = 0
  const id = () => `p${n++}`

  const bloodType = parseBloodType(ext.bloodType)
  if (bloodType) {
    const c: Check = { grounded: casualtyBloodType(transcript) === bloodType, issues: [] }
    if (!c.grounded) c.issues.push(`Blood type "${bloodType}" not heard in transcript`)
    out.push({ id: id(), group: 'Casualty', label: 'Blood type', detail: bloodType, ...c, placeable: true, payload: { kind: 'bloodType', value: bloodType } })
  }

  for (const m of ext.mechanism) {
    const key = canonical(MECHANISM_ALIASES, m) as MechanismType | null
    if (!key || out.some((p) => p.payload.kind === 'mechanism' && p.payload.value === key)) continue
    const c: Check = { grounded: anyPhrase(norm, MECHANISM_ALIASES[key]), issues: [] }
    if (!c.grounded) c.issues.push(`"${m}" not heard in transcript`)
    out.push({ id: id(), group: 'Mechanism', label: key, detail: '', ...c, placeable: true, payload: { kind: 'mechanism', value: key } })
  }

  for (const inj of ext.injuries) {
    const c: Check = { grounded: true, issues: [] }
    let type = canonical(INJURY_ALIASES, inj.type)
    if (!type) {
      type = 'other'
      c.issues.push(`Injury "${inj.type}" mapped to other`)
    } else if (!anyPhrase(norm, INJURY_ALIASES[type])) {
      c.grounded = false
      c.issues.push(`"${inj.type}" not heard in transcript`)
    }
    const guess: { region?: BodyRegion } = {}
    let region = regionCheck(inj.region, norm, c, guess)
    if (!inj.region.trim()) c.issues.push('Location not stated')
    if (!region) {
      region = guess.region ?? INJURY_FALLBACK
      c.issues.push(`Default site ${getRegionLabel(region)}`)
    }
    const item = itemById(`inj:${type}`)
    if (!item) continue
    out.push({
      id: id(), group: 'Injury', label: item.label, detail: getRegionLabel(region),
      ...c, placeable: true, payload: { kind: 'marker', item, region, time: '' },
    })
  }

  for (const t of ext.treatments) {
    const c: Check = { grounded: true, issues: [] }
    const code = t.code.trim()
    const upper = code.toUpperCase()
    const itemId = upper === 'IV' || upper === 'IO' ? `acc:${upper}`
      : code === 'pressure' ? 'tx:pressure'
      : ITEMS.find((i) => i.kind === 'treatment' && i.code.toLowerCase() === code.toLowerCase())?.id
        ?? Object.entries(TREATMENT_ALIASES).find(([, a]) => a.includes(code.toLowerCase()))?.[0]
    const item = itemId ? itemById(itemId) : undefined
    if (!item || !itemId) continue
    const aliases = TREATMENT_ALIASES[itemId] ?? ACCESS_ALIASES[itemId] ?? []
    if (!anyPhrase(norm, aliases)) {
      c.grounded = false
      c.issues.push(`"${item.label}" not heard in transcript`)
    }
    let region = regionCheck(t.region, norm, c)
    if (!region && DEFAULT_REGION[itemId]) {
      region = DEFAULT_REGION[itemId]
      c.issues.push(`Default site ${getRegionLabel(region)}`)
    } else if (!t.region.trim()) {
      c.issues.push('Location not stated')
    }
    const time = normalizeTime(t.time)
    if (time) numbersGrounded(time, digits, 'Time', c)
    out.push({
      id: id(), group: item.kind === 'intervention' ? 'Access' : 'Treatment', label: item.label,
      detail: [getRegionLabel(region), hhmm(time)].filter(Boolean).join(' · '),
      ...c, placeable: !!region, payload: { kind: 'marker', item, region, time },
    })
  }

  for (const m of ext.meds) {
    const c: Check = { grounded: true, issues: [] }
    const name = canonical(MED_ALIASES, m.name)
    if (!name) {
      c.grounded = false
      c.issues.push(`"${m.name}" not in the med list`)
    } else if (!anyPhrase(norm, MED_ALIASES[name])) {
      c.grounded = false
      c.issues.push(`"${name}" not heard in transcript`)
    }
    const medName = name ?? m.name
    const dose = normalizeDose(m.dose)
    if (!dose) {
      c.grounded = false
      c.issues.push('Dose not stated')
    }
    numbersGrounded(dose, digits, 'Dose', c)
    const fromCatalog = ITEMS.filter((i) => i.kind === 'med' && i.code === medName)
    let route = normalizeRoute(m.route)
    if (!route) {
      route = fromCatalog.find((i) => i.dose === dose)?.route ?? fromCatalog[0]?.route ?? 'IV'
      c.issues.push(`Route not stated, used ${route}`)
    } else if (!anyPhrase(norm, ROUTE_WORDS[route] ?? [])) {
      c.grounded = false
      c.issues.push(`Route ${route} not heard in transcript`)
    }
    const time = normalizeTime(m.time)
    if (time) numbersGrounded(time, digits, 'Time', c)
    const item: MarkerCatalogItem = fromCatalog.find((i) => i.dose === dose && i.route === route) ?? {
      id: `med:${medName}-${dose}-${route}`, kind: 'med', code: medName, label: medName, short: medName,
      dose, route: route as MarkerCatalogItem['route'], medCategory: fromCatalog[0]?.medCategory ?? 'Other',
    }
    out.push({
      id: id(), group: 'Medication', label: medName, detail: [dose, route, hhmm(time)].filter(Boolean).join(' · '),
      ...c, placeable: !!name && !!dose, payload: { kind: 'marker', item, region: '', time, access: statedAccess(normalizeRoute(m.route), m.region) },
    })
  }

  for (const f of ext.fluids) {
    const c: Check = { grounded: true, issues: [] }
    const name = canonical(FLUID_ALIASES, f.name)
    if (!name) continue
    const base = ITEMS.find((i) => (i.kind === 'fluid' || i.kind === 'blood') && i.code === name)
    if (!base) continue
    if (!anyPhrase(norm, FLUID_ALIASES[name])) {
      c.grounded = false
      c.issues.push(`"${name}" not heard in transcript`)
    }
    let volume = normalizeVolume(f.volume)
    if (!volume) {
      volume = base.volume ?? ''
      c.issues.push(`Volume not stated, used ${volume}`)
    } else {
      numbersGrounded(volume, digits, 'Volume', c)
    }
    const route = normalizeRoute(f.route ?? '')
    if (route && !anyPhrase(norm, ROUTE_WORDS[route] ?? [])) {
      c.grounded = false
      c.issues.push(`Route ${route} not heard in transcript`)
    }
    const unitType = base.kind === 'blood' ? parseBloodType(f.bloodType ?? '') : ''
    if (unitType && !transcript.split(/[.;,!?\n]+/).some((s) => unitBloodType(s) === unitType)) {
      c.grounded = false
      c.issues.push(`Unit type "${unitType}" not heard in transcript`)
    }
    const time = normalizeTime(f.time)
    if (time) numbersGrounded(time, digits, 'Time', c)
    out.push({
      id: id(), group: 'Fluid', label: name, detail: [volume, unitType, route, hhmm(time)].filter(Boolean).join(' · '),
      ...c, placeable: true, payload: { kind: 'marker', item: { ...base, volume }, region: '', time, access: statedAccess(route, f.region), detail: unitType },
    })
  }

  if (ext.vitals) {
    const v = ext.vitals
    const c: Check = { grounded: true, issues: [] }
    const fields: Partial<TC3VitalSet> = {}
    const take = (key: 'pulse' | 'rr' | 'spo2' | 'painScale', raw: string, label: string) => {
      const val = raw.replace(/[^0-9.]/g, '')
      if (!val) return
      numbersGrounded(val, digits, label, c)
      fields[key] = val
    }
    take('pulse', v.pulse, 'Pulse')
    take('rr', v.rr, 'RR')
    take('spo2', v.spo2, 'SpO2')
    take('painScale', v.pain, 'Pain')
    const bp = v.bp.replace(/\s*(over|\/)\s*/i, '/').replace(/palp/i, 'p').trim()
    if (bp) {
      numbersGrounded(bp, digits, 'BP', c)
      fields.bp = bp
    }
    const avpu = v.avpu.trim().toUpperCase().charAt(0)
    if (avpu === 'A' || avpu === 'V' || avpu === 'P' || avpu === 'U') fields.avpu = avpu
    const time = normalizeTime(v.time)
    if (time) numbersGrounded(time, digits, 'Time', c)
    fields.time = hhmm(time)
    const parts = [
      fields.pulse && `HR ${fields.pulse}`, fields.bp && `BP ${fields.bp}`, fields.rr && `RR ${fields.rr}`,
      fields.spo2 && `SpO2 ${fields.spo2}`, fields.avpu && `AVPU ${fields.avpu}`, fields.painScale && `Pain ${fields.painScale}`,
    ].filter(Boolean)
    if (parts.length) {
      out.push({ id: id(), group: 'Vitals', label: 'Vital signs', detail: parts.join(' · '), ...c, placeable: true, payload: { kind: 'vitals', vitals: fields } })
    }
  }

  const tri = canonical(TRIAGE_ALIASES, ext.triage) as Exclude<TriageCategory, ''> | null
  if (tri) {
    const c: Check = { grounded: anyPhrase(norm, TRIAGE_ALIASES[tri]), issues: [] }
    if (!c.grounded) c.issues.push(`"${tri}" not heard in transcript`)
    out.push({ id: id(), group: 'Triage', label: tri, detail: '', ...c, placeable: true, payload: { kind: 'triage', value: tri } })
  }

  const evac = canonical(EVAC_ALIASES, ext.evac) as Exclude<EvacPriority, ''> | null
  if (evac) {
    const c: Check = { grounded: anyPhrase(norm, EVAC_ALIASES[evac]), issues: [] }
    if (!c.grounded) c.issues.push(`"${evac}" not heard in transcript`)
    out.push({ id: id(), group: 'Evac', label: evac, detail: '', ...c, placeable: true, payload: { kind: 'evac', value: evac } })
  }

  return out
}
