import type { DictExtraction, DictVitals } from './types'
import { emptyExtraction } from './types'
import {
  ACCESS_ALIASES, EVAC_ALIASES, FLUID_ALIASES, INJURY_ALIASES, MECHANISM_ALIASES, MED_ALIASES,
  TREATMENT_ALIASES, TRIAGE_ALIASES, casualtyBloodType, hasPhrase, normalizeDose, normalizeRoute, normalizeTime,
  normalizeTranscript, normalizeVolume, resolveRegion, unitBloodType,
} from './vocab'

function firstHit(norm: string, table: Record<string, string[]>): { key: string; at: number }[] {
  const hits: { key: string; at: number }[] = []
  for (const [key, aliases] of Object.entries(table)) {
    for (const a of aliases) {
      const p = a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const m = new RegExp(`(^|[^a-z0-9])${p}([^a-z0-9]|$)`).exec(norm)
      if (m) { hits.push({ key, at: m.index }); break }
    }
  }
  return hits.sort((a, b) => a.at - b.at)
}

function clauseTime(norm: string): string {
  const at = norm.match(/(?:\bat|@|\btime)\s+(\d{3,4})\b(?!\s*(?:mg|mcg|ml|cc|g\b))/)
  if (at) return normalizeTime(at[1])
  const hrs = norm.match(/\b(\d{4})\s*hours?\b/)
  return hrs ? normalizeTime(hrs[1]) : ''
}

function regionPhrase(norm: string): string {
  const r = resolveRegion(norm)
  return r.partWords.length ? norm.trim() : ''
}

function splitClauses(raw: string): string[] {
  return raw
    .replace(/(\d),(\d{3})/g, '$1$2')
    .split(/[.;,!?\n]+|\band then\b|\bthen\b|\balso\b/i)
    .map((c) => c.trim())
    .filter(Boolean)
}

function extractVitals(norm: string): DictVitals | null {
  const grab = (re: RegExp) => norm.match(re)?.[1] ?? ''
  const v: DictVitals = {
    time: '',
    pulse: grab(/\b(?:pulse|heart rate|hr)\s*(?:carotid|radial|femoral|brachial|pedal)?\s*(?:is|of|at|rate)?\s*(\d{2,3})\b/),
    bp: (() => {
      const m = norm.match(/\b(\d{2,3})\/(\d{2,3}|p|palp)\b/)
      return m ? `${m[1]}/${m[2].startsWith('p') ? 'p' : m[2]}` : ''
    })(),
    rr: grab(/\b(?:respirations?|resp(?:iratory)? rate|resps?|rr|breathing)\s*(?:is|of|at|rate)?\s*(\d{1,2})\b/),
    spo2: grab(/\b(?:spo2|sat|sats|saturation|pulse ox)\s*(?:is|of|at)?\s*(\d{2,3})\b/),
    avpu: /\bunresponsive\b/.test(norm) ? 'U'
      : /\b(?:responds? to pain|response to pain|painful stimul)/.test(norm) ? 'P'
      : /\b(?:responds? to voice|verbal|response to voice)\b/.test(norm) ? 'V'
      : /\b(?:alert|a and o|a o x|aox)/.test(norm) ? 'A' : '',
    pain: grab(/\bpain\s*(?:is|of|scale|level|at)?\s*(\d{1,2})(?:\/10|\s*out of\s*10)?\b/),
  }
  const any = v.pulse || v.bp || v.rr || v.spo2 || v.avpu || v.pain
  if (!any) return null
  const vt = norm.match(/\bvitals?\s*(?:at|@)\s*(\d{3,4})\b/)
  v.time = vt ? normalizeTime(vt[1]) : ''
  return v
}

export function ruleExtract(raw: string): DictExtraction {
  const out = emptyExtraction()
  const whole = normalizeTranscript(raw)
  out.bloodType = casualtyBloodType(raw)

  for (const [mech, aliases] of Object.entries(MECHANISM_ALIASES)) {
    if (aliases.some((a) => hasPhrase(whole, a))) out.mechanism.push(mech)
  }

  let lastRegion = ''
  let unplaced: { region: string }[] = []
  for (const clause of splitClauses(raw)) {
    const n = normalizeTranscript(clause)
    const here = regionPhrase(n)
    const time = clauseTime(n)
    const injBefore = out.injuries.length
    const txBefore = out.treatments.length

    for (const hit of firstHit(n, INJURY_ALIASES)) {
      out.injuries.push({ type: hit.key, region: here || lastRegion })
    }
    for (const hit of firstHit(n, TREATMENT_ALIASES)) {
      out.treatments.push({ code: hit.key.slice(3), region: here || lastRegion, time })
    }
    for (const hit of firstHit(n, ACCESS_ALIASES)) {
      const route = hit.key === 'acc:IO' ? 'IO' : 'IV'
      const medInClause = firstHit(n, MED_ALIASES).length > 0 || firstHit(n, FLUID_ALIASES).length > 0
      const siteOfAccess = !!here && out.injuries.length === injBefore && out.treatments.length === txBefore
      const known = medInClause && out.treatments.some((t) => t.code === route && resolveRegion(t.region).region === resolveRegion(here).region)
      if (!known && (!medInClause || siteOfAccess || /\b(access|line|established|placed|started|gauge)\b/.test(n))) {
        out.treatments.push({ code: route, region: here, time })
      }
    }
    for (const hit of firstHit(n, MED_ALIASES)) {
      const dose = n.match(/(\d+(?:\.\d+)?)\s*(mcg|micrograms?|mg|milligrams?|g|grams?)\b/)
      const route = n.match(/\b(iv|im|io|po|pr|intranasal|oral|intramuscular|intravenous)\b/)
      out.meds.push({
        name: hit.key,
        dose: dose ? normalizeDose(dose[0]) : '',
        route: route ? normalizeRoute(route[1]) : '',
        time,
        region: here,
      })
    }
    for (const hit of firstHit(n, FLUID_ALIASES)) {
      const vol = n.match(/(\d+(?:\.\d+)?)\s*(ml|cc|milliliters?|units?)\b/)
      const route = n.match(/\b(iv|io|intravenous|intraosseous)\b/)
      out.fluids.push({
        name: hit.key,
        volume: vol ? normalizeVolume(vol[0]) : '',
        time,
        route: route ? normalizeRoute(route[1]) : '',
        region: here,
        bloodType: unitBloodType(clause),
      })
    }
    const added = [...out.injuries.slice(injBefore), ...out.treatments.slice(txBefore)]
    if (here && added.length === 0) {
      unplaced.forEach((x) => { x.region = here })
      unplaced = []
    } else {
      unplaced = added.filter((x) => x.region === '')
    }
    if (here) lastRegion = here
  }

  out.vitals = extractVitals(whole)
  out.triage = Object.entries(TRIAGE_ALIASES).find(([, a]) => a.some((w) => hasPhrase(whole, w)))?.[0] ?? ''
  const evacCtx = whole.match(/\b(?:evac|medevac|casevac|precedence)\b[^.]{0,40}/)?.[0] ?? ''
  out.evac = Object.entries(EVAC_ALIASES).find(([, a]) => a.some((w) => hasPhrase(evacCtx || whole, w)))?.[0] ?? ''
  if (out.evac === 'Priority' && !evacCtx) out.evac = ''
  return out
}
