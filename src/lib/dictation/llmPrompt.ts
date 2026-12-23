import type { DictExtraction } from './types'
import { emptyExtraction } from './types'

export const LLM_SYSTEM = `You turn a combat medic's spoken report into JSON for a TCCC casualty card.
Output one JSON object and nothing else. Use this shape:
{"bloodType":string,"mechanism":[string],"injuries":[{"type":string,"region":string}],"treatments":[{"code":string,"region":string,"time":string}],"meds":[{"name":string,"dose":string,"route":string,"time":string}],"fluids":[{"name":string,"volume":string,"route":string,"bloodType":string,"time":string}],"vitals":{"time":string,"pulse":string,"bp":string,"rr":string,"spo2":string,"avpu":string,"pain":string},"triage":string,"evac":string}
Rules:
- Copy every number exactly as spoken. Never guess a value that was not said. Use "" or [] when not said.
- bloodType: the blood type of the casualty, for example "O+". Do not use the type of a blood unit. fluids.bloodType: the type of that blood unit.
- mechanism: Artillery, Blunt, Burn, Fall, Grenade, GSW, IED, Landmine, MVC, RPG.
- injuries.type: GSW, blast, burn, laceration, fracture, amputation, other.
- treatments.code: tourniquet, hemostatic, pressure, chinLift, npa, supraglottic, cric, ett, chestSeal, needleDecomp, chestTube, o2, hypothermia, eyeShield, splint, IV, IO.
- region: the body location in plain words with side, for example "left thigh". Use "" when not said.
- time: 24 hour HHMM, for example "1420".
- meds.route: IV, IM, IO, PO, IN. meds.dose keeps the unit, for example "50mg".
- avpu: A, V, P, or U. triage: Immediate, Delayed, Minor, Expectant. evac: Urgent, Priority, Routine.`

export const LLM_EXAMPLE_USER = 'IED blast, right lower leg amputation, CAT tourniquet right thigh at 0905. IO left humerus, TXA 2 grams IO. Pulse 124, BP 90 over 60, resps 22. Urgent.'

export const LLM_EXAMPLE_ASSISTANT = '{"bloodType":"","mechanism":["IED"],"injuries":[{"type":"amputation","region":"right lower leg"}],"treatments":[{"code":"tourniquet","region":"right thigh","time":"0905"},{"code":"IO","region":"left humerus","time":""}],"meds":[{"name":"TXA","dose":"2g","route":"IO","time":""}],"fluids":[],"vitals":{"time":"","pulse":"124","bp":"90/60","rr":"22","spo2":"","avpu":"","pain":""},"triage":"","evac":"Urgent"}'

export function llmMessages(transcript: string): { role: 'system' | 'user' | 'assistant'; content: string }[] {
  return [
    { role: 'system', content: LLM_SYSTEM },
    { role: 'user', content: LLM_EXAMPLE_USER },
    { role: 'assistant', content: LLM_EXAMPLE_ASSISTANT },
    { role: 'user', content: `${transcript.trim()} /no_think` },
  ]
}

function balancedObject(text: string): string | null {
  const start = text.indexOf('{')
  if (start < 0) return null
  let depth = 0
  let inStr = false
  let esc = false
  for (let i = start; i < text.length; i++) {
    const c = text[i]
    if (inStr) {
      if (esc) esc = false
      else if (c === '\\') esc = true
      else if (c === '"') inStr = false
      continue
    }
    if (c === '"') inStr = true
    else if (c === '{') depth++
    else if (c === '}') {
      depth--
      if (depth === 0) return text.slice(start, i + 1)
    }
  }
  return null
}

const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')
const arr = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : []

export function parseLlmOutput(text: string): { extraction: DictExtraction; error: string } {
  const cleaned = text.replace(/<think>[\s\S]*?<\/think>/g, '')
  const body = balancedObject(cleaned)
  if (!body) return { extraction: emptyExtraction(), error: 'Model output had no JSON object' }
  let raw: Record<string, unknown>
  try {
    raw = JSON.parse(body) as Record<string, unknown>
  } catch {
    return { extraction: emptyExtraction(), error: 'Model output was not valid JSON' }
  }
  const v = raw.vitals && typeof raw.vitals === 'object' ? raw.vitals as Record<string, unknown> : null
  const vitals = v
    ? { time: str(v.time), pulse: str(v.pulse), bp: str(v.bp), rr: str(v.rr), spo2: str(v.spo2), avpu: str(v.avpu), pain: str(v.pain) }
    : null
  const hasVitals = vitals && Object.values(vitals).some(Boolean)
  return {
    error: '',
    extraction: {
      bloodType: str(raw.bloodType),
      mechanism: Array.isArray(raw.mechanism) ? raw.mechanism.map(str).filter(Boolean) : [],
      injuries: arr(raw.injuries).map((i) => ({ type: str(i.type), region: str(i.region) })),
      treatments: arr(raw.treatments).map((t) => ({ code: str(t.code), region: str(t.region), time: str(t.time) })),
      meds: arr(raw.meds).map((m) => ({ name: str(m.name), dose: str(m.dose), route: str(m.route), time: str(m.time) })),
      fluids: arr(raw.fluids).map((f) => ({ name: str(f.name), volume: str(f.volume), time: str(f.time), route: str(f.route), bloodType: str(f.bloodType) })),
      vitals: hasVitals ? vitals : null,
      triage: str(raw.triage),
      evac: str(raw.evac),
    },
  }
}
