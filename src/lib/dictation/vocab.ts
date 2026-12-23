import type { BloodType, BodyRegion, MechanismType } from '../../Types/TC3Types'

const NUMBER_WORDS: Record<string, string> = {
  zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9',
  ten: '10', eleven: '11', twelve: '12', fifteen: '15', twenty: '20', thirty: '30', forty: '40', fifty: '50',
  hundred: '100',
}

export function normalizeTranscript(raw: string): string {
  let t = ` ${raw.toLowerCase()} `
  t = t.replace(/(\d)\s*:\s*(\d\d)/g, '$1$2')
  t = t.replace(/(\d),(\d{3})/g, '$1$2')
  t = t.replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|hundred)\b/g, (w) => NUMBER_WORDS[w])
  t = t.replace(/\b([lr])([lu])e\b/g, (_m, s: string, u: string) => `${s === 'l' ? 'left' : 'right'} ${u === 'l' ? 'lower' : 'upper'} extremity`)
  t = t.replace(/\bover\b/g, '/')
  t = t.replace(/\s*\/\s*/g, '/')
  t = t.replace(/[^a-z0-9/.%\- ]+/g, ' ')
  t = t.replace(/\s+/g, ' ')
  return ` ${t.trim()} `
}

export function hasPhrase(norm: string, phrase: string): boolean {
  const p = phrase.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^a-z0-9])${p}([^a-z0-9]|$)`).test(norm)
}

export function anyPhrase(norm: string, phrases: readonly string[]): boolean {
  return phrases.some((p) => hasPhrase(norm, p))
}

export function digitTokens(norm: string): Set<string> {
  return new Set(norm.match(/\d+(?:\.\d+)?/g) ?? [])
}

export const MECHANISM_ALIASES: Record<MechanismType, string[]> = {
  Artillery: ['artillery', 'mortar', 'indirect fire'],
  Blunt: ['blunt'],
  Burn: ['burn', 'burns', 'burned'],
  Fall: ['fall', 'fell'],
  Grenade: ['grenade'],
  GSW: ['gsw', 'gunshot', 'gun shot', 'shot'],
  IED: ['ied', 'improvised explosive'],
  Landmine: ['landmine', 'land mine', 'mine'],
  MVC: ['mvc', 'vehicle', 'rollover', 'car accident', 'vehicle accident'],
  RPG: ['rpg'],
  Other: [],
}

export const INJURY_ALIASES: Record<string, string[]> = {
  GSW: ['gsw', 'gunshot', 'gun shot', 'gunshot wound', 'bullet'],
  blast: ['blast', 'shrapnel', 'fragment', 'fragmentation', 'frag'],
  burn: ['burn', 'burns', 'burned'],
  laceration: ['laceration', 'lac', 'cut'],
  fracture: ['fracture', 'fractured', 'broken', 'fx'],
  amputation: ['amputation', 'amputated', 'amp', 'traumatic amputation'],
}

export const TREATMENT_ALIASES: Record<string, string[]> = {
  'tx:tourniquet': ['tourniquet', 'tourniquets', 'tourniqueted', 'turniquet', 'tournaquet', 'tourney kit', 'tq', 'cat'],
  'tx:hemostatic': ['hemostatic', 'combat gauze', 'gauze', 'packed', 'wound packing', 'quikclot'],
  'tx:pressure': ['pressure dressing', 'israeli', 'emergency bandage'],
  'tx:chinLift': ['chin lift', 'jaw thrust'],
  'tx:npa': ['npa', 'nasopharyngeal', 'nasal airway', 'nasal trumpet'],
  'tx:supraglottic': ['supraglottic', 'igel', 'i-gel', 'king airway'],
  'tx:cric': ['cric', 'cricothyrotomy', 'surgical airway'],
  'tx:ett': ['ett', 'intubated', 'endotracheal'],
  'tx:chestSeal': ['chest seal', 'occlusive', 'hyfin', 'vented seal'],
  'tx:needleDecomp': ['needle decompression', 'needle decomp', 'ncd', 'needle d', 'needle chest'],
  'tx:chestTube': ['chest tube'],
  'tx:o2': ['oxygen', 'o2'],
  'tx:hypothermia': ['hypothermia', 'hpmk', 'blizzard', 'ready heat'],
  'tx:eyeShield': ['eye shield'],
  'tx:splint': ['splint', 'splinted', 'sam splint'],
}

export const ACCESS_ALIASES: Record<string, string[]> = {
  'acc:IV': ['iv', 'saline lock', 'iv access', '18 gauge', '18g'],
  'acc:IO': ['io', 'ez-io', 'ezio', 'fast1', 'fast 1', 'intraosseous'],
}

export const MED_ALIASES: Record<string, string[]> = {
  Ketamine: ['ketamine', 'ket'],
  Fentanyl: ['fentanyl', 'fent', 'otfc', 'lollipop'],
  Morphine: ['morphine'],
  Acetaminophen: ['acetaminophen', 'tylenol'],
  Meloxicam: ['meloxicam', 'mobic'],
  Moxifloxacin: ['moxifloxacin', 'moxi'],
  Ertapenem: ['ertapenem', 'invanz'],
  TXA: ['txa', 'tranexamic'],
  Ondansetron: ['ondansetron', 'zofran'],
}

export const FLUID_ALIASES: Record<string, string[]> = {
  'Whole Blood': ['whole blood', 'low titer', 'ltowb', 'lto'],
  pRBC: ['prbc', 'prbcs', 'packed red', 'red cells'],
  FFP: ['ffp', 'fresh frozen'],
  Platelets: ['platelets'],
  'Normal Saline': ['normal saline', 'saline', 'ns'],
  'Lactated Ringers': ['lactated ringers', 'ringers', 'lr'],
  Hextend: ['hextend'],
  'Plasma-Lyte': ['plasma-lyte', 'plasmalyte', 'plasma lyte'],
}

export const TRIAGE_ALIASES: Record<string, string[]> = {
  Immediate: ['immediate'],
  Delayed: ['delayed'],
  Minor: ['minor', 'minimal'],
  Expectant: ['expectant'],
}

export const EVAC_ALIASES: Record<string, string[]> = {
  Urgent: ['urgent', 'urgent surgical'],
  Priority: ['priority'],
  Routine: ['routine'],
  Convenience: ['convenience'],
}

export function canonical(table: Record<string, string[]>, value: string): string | null {
  const v = value.trim().toLowerCase()
  if (!v) return null
  for (const [key, aliases] of Object.entries(table)) {
    if (key.toLowerCase() === v || aliases.includes(v)) return key
  }
  for (const [key, aliases] of Object.entries(table)) {
    if (aliases.some((a) => a.length > 2 && v.includes(a))) return key
  }
  return null
}

const PARTS: { part: string; words: string[]; sided: boolean; faced: boolean; fixed?: BodyRegion }[] = [
  { part: 'lower-leg', words: ['lower leg', 'calf', 'shin', 'knee', 'tibia', 'tibial'], sided: true, faced: true },
  { part: 'upper-leg', words: ['thigh', 'upper leg', 'femur', 'lower extremity', 'lower limb', 'leg'], sided: true, faced: true },
  { part: 'foot', words: ['foot', 'ankle', 'toe', 'toes'], sided: true, faced: true },
  { part: 'forearm', words: ['forearm', 'wrist', 'elbow'], sided: true, faced: true },
  { part: 'upper-arm', words: ['upper arm', 'bicep', 'upper extremity', 'upper limb', 'arm', 'humerus'], sided: true, faced: true },
  { part: 'hand', words: ['hand', 'finger', 'fingers'], sided: true, faced: true },
  { part: 'shoulder', words: ['shoulder', 'axilla', 'armpit'], sided: true, faced: true },
  { part: 'pelvis', words: ['pelvis', 'hip', 'groin', 'buttock', 'butt'], sided: true, faced: true },
  { part: 'chest', words: ['chest', 'thorax', 'nipple'], sided: true, faced: false },
  { part: 'back-upper', words: ['upper back', 'shoulder blade', 'scapula'], sided: false, faced: false, fixed: 'back-upper' },
  { part: 'back-lower', words: ['lower back', 'flank'], sided: false, faced: false, fixed: 'back-lower' },
  { part: 'abdomen', words: ['abdomen', 'abdominal', 'belly', 'stomach', 'abd'], sided: false, faced: false, fixed: 'abdomen' },
  { part: 'genitalia', words: ['genitalia', 'genitals', 'genital'], sided: false, faced: false, fixed: 'genitalia' },
  { part: 'neck', words: ['neck', 'throat'], sided: false, faced: true },
  { part: 'head', words: ['head', 'face', 'scalp', 'eye', 'jaw', 'forehead'], sided: false, faced: true },
]

export interface RegionResult { region: BodyRegion | ''; side: 'left' | 'right' | ''; partWords: string[]; issue: string; fallback?: BodyRegion }

export function resolveRegion(phrase: string): RegionResult {
  const n = normalizeTranscript(phrase)
  const side = /\b(left|lt|l)\b/.test(n) ? 'left' : /\b(right|rt|r)\b/.test(n) ? 'right' : ''
  const back = /\b(back of|posterior|rear)\b/.test(n) || hasPhrase(n, 'buttock') || hasPhrase(n, 'butt')
  for (const p of PARTS) {
    const hit = p.words.find((w) => hasPhrase(n, w))
    if (!hit) continue
    if (p.fixed) return { region: p.fixed, side: '', partWords: [hit], issue: '' }
    if (p.part === 'chest') {
      if (!side) return { region: '', side: '', partWords: [hit], issue: 'Chest side not stated', fallback: 'chest-left' }
      return { region: `chest-${side}` as BodyRegion, side, partWords: [hit], issue: '' }
    }
    const face = back ? 'back' : 'front'
    if (!p.sided) return { region: `${p.part}-${face}` as BodyRegion, side: '', partWords: [hit], issue: '' }
    if (!side) return { region: '', side: '', partWords: [hit], issue: `Side not stated for ${hit}`, fallback: `${p.part}-left-${face}` as BodyRegion }
    return { region: `${p.part}-${side}-${face}` as BodyRegion, side, partWords: [hit], issue: '' }
  }
  return { region: '', side: '', partWords: [], issue: phrase.trim() ? `Location "${phrase.trim()}" not recognized` : 'Location not stated' }
}

export function normalizeDose(raw: string): string {
  const m = raw.toLowerCase().replace(/\s+/g, ' ').match(/(\d+(?:\.\d+)?)\s*(mcg|micrograms?|mg|milligrams?|g|grams?)\b/)
  if (!m) return raw.trim()
  const unit = m[2].startsWith('mic') || m[2] === 'mcg' ? 'mcg' : m[2].startsWith('mil') || m[2] === 'mg' ? 'mg' : 'g'
  return `${m[1]}${unit}`
}

export function normalizeVolume(raw: string): string {
  const m = raw.toLowerCase().match(/(\d+(?:\.\d+)?)\s*(ml|cc|milliliters?|units?|u)\b/)
  if (!m) return raw.trim()
  if (m[2].startsWith('u')) return `${m[1]} unit${m[1] === '1' ? '' : 's'}`
  return `${m[1]}mL`
}

export type KnownBloodType = Exclude<BloodType, '' | 'Unk'>

const TYPED = '(ab|a|b|oh|o|zero|0)\\s*(?:(pos(?:itive)?|plus|neg(?:ative)?|minus)\\b|([+\\-−–])(?![a-z0-9]))'
const BLOOD_TYPE_RE = new RegExp(`\\b${TYPED}`, 'i')
const CASUALTY_TYPE_RE = new RegExp(`(whole\\s+)?\\bblood\\s+(?:type|group)[\\s,:]*(?:(?:is|of)\\s+)?${TYPED}`, 'gi')

export function parseBloodType(raw: string): KnownBloodType | '' {
  const m = BLOOD_TYPE_RE.exec(raw)
  if (!m) return ''
  const abo = /^(?:o|oh|zero|0)$/i.test(m[1]) ? 'O' : m[1].toUpperCase()
  const rh = /^(?:pos|plus|\+)/i.test(m[2] ?? m[3]) ? '+' : '-'
  return `${abo}${rh}` as KnownBloodType
}

export function casualtyBloodType(raw: string): KnownBloodType | '' {
  const hit = [...raw.matchAll(CASUALTY_TYPE_RE)].find((m) => !m[1])
  return hit ? parseBloodType(hit[0].replace(/^.*?(?:type|group)[\s,:]*(?:(?:is|of)\s+)?/i, '')) : ''
}

export function unitBloodType(raw: string): KnownBloodType | '' {
  return parseBloodType(raw.replace(CASUALTY_TYPE_RE, (all, whole?: string) => (whole ? all : ' ')))
}

export function normalizeTime(raw: string): string {
  const m = raw.replace(/[^0-9]/g, '')
  if (m.length === 3) return `0${m}`
  if (m.length !== 4) return ''
  const h = Number(m.slice(0, 2))
  const mm = Number(m.slice(2))
  return h < 24 && mm < 60 ? m : ''
}

export const ROUTES = ['IV', 'IM', 'IO', 'PO', 'IN', 'PR', 'topical'] as const

export function normalizeRoute(raw: string): string {
  const v = raw.trim().toLowerCase()
  if (v === 'intranasal' || v === 'nasal') return 'IN'
  if (v === 'oral' || v === 'by mouth' || v === 'otfc') return 'PO'
  if (v === 'intramuscular') return 'IM'
  if (v === 'intravenous') return 'IV'
  if (v === 'intraosseous') return 'IO'
  return ROUTES.find((r) => r.toLowerCase() === v) ?? ''
}
