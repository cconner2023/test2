// Utilities/tc3MarkerCatalog.ts
// Single source of truth for what can be placed on the TC3 body diagram.

import type {
  BodyRegion,
  DressingType,
  MarkerKind,
  MedCategory,
  MedRoute,
  TC3Marker,
  TriagePriority,
} from '../Types/TC3Types'
import { getBodyRegion } from './bodyRegionMap'

/** Coarse region class a treatment is allowed on. No `regions` = anywhere. */
export type RegionClass = 'head' | 'neck' | 'thorax' | 'torso' | 'extremity' | 'junctional'

export interface MarkerCatalogItem {
  /** Stable menu key — unique across the whole catalog. */
  id: string
  kind: MarkerKind
  /** MARCH section this treatment belongs to — prefixes its menu row. */
  letter?: 'M' | 'A' | 'R' | 'C' | 'H'
  /** Regions this item may be placed on. Omitted = anywhere on the figure. */
  regions?: RegionClass[]
  /** Value stored on the marker's `code`. */
  code: string
  /** Full name, shown in the context menu and the editor title. */
  label: string
  /** Mono leader-line code on the figure. */
  short: string
  /** Secondary line in the context menu (dose · route, volume). */
  sub?: string
  dose?: string
  volume?: string
  route?: MedRoute
  medCategory?: MedCategory
  dressingType?: DressingType
  gauge?: string
}

export interface MarkerTypeGroup {
  key: string
  label: string
  items: MarkerCatalogItem[]
}

/* ── Injuries ─────────────────────────────────────────────────────────────── */

const INJURIES: MarkerCatalogItem[] = [
  { id: 'inj:GSW', kind: 'injury', code: 'GSW', label: 'Gunshot wound', short: 'GSW' },
  { id: 'inj:blast', kind: 'injury', code: 'blast', label: 'Blast', short: 'BLST' },
  { id: 'inj:burn', kind: 'injury', code: 'burn', label: 'Burn', short: 'BURN' },
  { id: 'inj:laceration', kind: 'injury', code: 'laceration', label: 'Laceration', short: 'LAC' },
  { id: 'inj:fracture', kind: 'injury', code: 'fracture', label: 'Fracture', short: 'FX' },
  { id: 'inj:amputation', kind: 'injury', code: 'amputation', label: 'Amputation', short: 'AMP' },
  { id: 'inj:other', kind: 'injury', code: 'other', label: 'Other injury', short: 'OTH' },
]

/* ── Treatments — MARCH ───────────────────────────────────────────────────── */

/** Treatment IS the MARCH axis. C lives in its own two menu types (Intervention
 *  for IV/IO access, Fluid / blood for products), so this set is M · A · R · H.
 *  `code` doubles as the march field key for the flag-backed rows (npa, cric,
 *  ett, supraglottic, chinLift, chestTube, o2, splint, eyeShield, hypothermia) —
 *  the store derives those booleans from the pins that carry them. */
const TREATMENTS: MarkerCatalogItem[] = [
  { id: 'tx:tourniquet', kind: 'treatment', letter: 'M', code: 'tourniquet', label: 'Tourniquet', short: 'TQ', regions: ['extremity', 'junctional'] },
  { id: 'tx:hemostatic', kind: 'treatment', letter: 'M', code: 'hemostatic', label: 'Hemostatic dressing', short: 'HEM', dressingType: 'Hemostatic' },
  { id: 'tx:pressure', kind: 'treatment', letter: 'M', code: 'hemostatic', label: 'Pressure dressing', short: 'PRS', dressingType: 'Pressure' },

  { id: 'tx:chinLift', kind: 'treatment', letter: 'A', code: 'chinLift', label: 'Chin lift / jaw thrust', short: 'CHIN', regions: ['head', 'neck'] },
  { id: 'tx:npa', kind: 'treatment', letter: 'A', code: 'npa', label: 'Nasopharyngeal airway', short: 'NPA', regions: ['head'] },
  { id: 'tx:supraglottic', kind: 'treatment', letter: 'A', code: 'supraglottic', label: 'Supraglottic airway', short: 'SGA', regions: ['head', 'neck'] },
  { id: 'tx:cric', kind: 'treatment', letter: 'A', code: 'cric', label: 'Cricothyrotomy', short: 'CRIC', regions: ['neck'] },
  { id: 'tx:ett', kind: 'treatment', letter: 'A', code: 'ett', label: 'Endotracheal tube', short: 'ETT', regions: ['head', 'neck'] },

  { id: 'tx:chestSeal', kind: 'treatment', letter: 'R', code: 'chestSeal', label: 'Chest seal', short: 'SEAL', regions: ['thorax'] },
  { id: 'tx:needleDecomp', kind: 'treatment', letter: 'R', code: 'needleDecomp', label: 'Needle decompression', short: 'NCD', regions: ['thorax'] },
  { id: 'tx:chestTube', kind: 'treatment', letter: 'R', code: 'chestTube', label: 'Chest tube', short: 'TUBE', regions: ['thorax'] },
  { id: 'tx:o2', kind: 'treatment', letter: 'R', code: 'o2', label: 'Oxygen', short: 'O2', regions: ['head', 'neck'] },

  { id: 'tx:hypothermia', kind: 'treatment', letter: 'H', code: 'hypothermia', label: 'Hypothermia prevention', short: 'HYPO', regions: ['torso'] },
  { id: 'tx:eyeShield', kind: 'treatment', letter: 'H', code: 'eyeShield', label: 'Eye shield', short: 'EYE', regions: ['head'] },
  { id: 'tx:splint', kind: 'treatment', letter: 'H', code: 'splint', label: 'Splint', short: 'SPLINT', regions: ['extremity', 'junctional'] },
]

/** Airway pins — these are the codes whose `detail` feeds march.airway.airwayType. */
export const AIRWAY_CODES = ['chinLift', 'npa', 'supraglottic', 'cric', 'ett']

/** O2 delivery methods — an O2 pin's `detail` feeds march.respiration.o2Method. */
export const O2_METHODS = ['Nasal cannula', 'NRB mask', 'BVM', 'Ventilator', 'Blow-by']

export function isAirwayMarker(m: TC3Marker): boolean {
  return m.kind === 'treatment' && AIRWAY_CODES.includes(m.code)
}

export function isO2Marker(m: TC3Marker): boolean {
  return m.kind === 'treatment' && m.code === 'o2'
}

/* ── Interventions — access established AT the site ───────────────────────── */

const INTERVENTIONS: MarkerCatalogItem[] = [
  { id: 'acc:IV', kind: 'intervention', code: 'IV', label: 'IV access', short: 'IV', gauge: '18g' },
  { id: 'acc:IO', kind: 'intervention', code: 'IO', label: 'IO access', short: 'IO', gauge: '15g' },
]

/* ── Medications ──────────────────────────────────────────────────────────── */

const MED_CATALOG: { name: string; dose: string; route: MedRoute; category: MedCategory; short: string }[] = [
  { name: 'Ketamine', dose: '50mg', route: 'IV', category: 'Analgesic', short: 'KET' },
  { name: 'Ketamine', dose: '300mg', route: 'IM', category: 'Analgesic', short: 'KET' },
  { name: 'Fentanyl', dose: '50mcg', route: 'IV', category: 'Analgesic', short: 'FENT' },
  { name: 'Fentanyl', dose: '800mcg', route: 'PO', category: 'Analgesic', short: 'FENT' },
  { name: 'Morphine', dose: '5mg', route: 'IV', category: 'Analgesic', short: 'MOR' },
  { name: 'Acetaminophen', dose: '500mg', route: 'PO', category: 'Analgesic', short: 'APAP' },
  { name: 'Meloxicam', dose: '15mg', route: 'PO', category: 'Analgesic', short: 'MELOX' },
  { name: 'Moxifloxacin', dose: '400mg', route: 'PO', category: 'Antibiotic', short: 'MOXI' },
  { name: 'Ertapenem', dose: '1g', route: 'IV', category: 'Antibiotic', short: 'ERTA' },
  { name: 'TXA', dose: '2g', route: 'IV', category: 'Other', short: 'TXA' },
  { name: 'Ondansetron', dose: '4mg', route: 'IV', category: 'Other', short: 'ZOFR' },
]

const MEDS: MarkerCatalogItem[] = MED_CATALOG.map((m) => ({
  id: `med:${m.name}-${m.dose}-${m.route}`,
  kind: 'med' as MarkerKind,
  code: m.name,
  label: m.name,
  short: `${m.short} ${m.dose}`,
  sub: `${m.dose} · ${m.route}`,
  dose: m.dose,
  route: m.route,
  medCategory: m.category,
}))

/* ── Fluids + blood products ──────────────────────────────────────────────── */

const FLUID_CATALOG: { kind: MarkerKind; name: string; volume: string; short: string }[] = [
  { kind: 'blood', name: 'Whole Blood', volume: '1 unit', short: 'WB' },
  { kind: 'blood', name: 'pRBC', volume: '1 unit', short: 'PRBC' },
  { kind: 'blood', name: 'FFP', volume: '1 unit', short: 'FFP' },
  { kind: 'blood', name: 'Platelets', volume: '1 unit', short: 'PLT' },
  { kind: 'fluid', name: 'Normal Saline', volume: '1000mL', short: 'NS' },
  { kind: 'fluid', name: 'Lactated Ringers', volume: '1000mL', short: 'LR' },
  { kind: 'fluid', name: 'Hextend', volume: '500mL', short: 'HEX' },
  { kind: 'fluid', name: 'Plasma-Lyte', volume: '1000mL', short: 'PL' },
]

const FLUIDS: MarkerCatalogItem[] = FLUID_CATALOG.map((f) => ({
  id: `${f.kind}:${f.name}`,
  kind: f.kind,
  code: f.name,
  label: f.name,
  short: `${f.short} ${f.volume.replace(' unit', 'U')}`,
  sub: f.volume,
  volume: f.volume,
  route: 'IV' as MedRoute,
}))

/* ── Menu ─────────────────────────────────────────────────────────────────── */

/** First level of the place/edit context menu; `items` is the second level. */
export const MARKER_TYPES: MarkerTypeGroup[] = [
  { key: 'injury', label: 'Injury', items: INJURIES },
  { key: 'treatment', label: 'Treatment', items: TREATMENTS },
  { key: 'intervention', label: 'Intervention', items: INTERVENTIONS },
  { key: 'med', label: 'Medication', items: MEDS },
  { key: 'fluid', label: 'Fluid / blood', items: FLUIDS },
]

const ALL_ITEMS: MarkerCatalogItem[] = MARKER_TYPES.flatMap((g) => g.items)

/** The group a marker's kind belongs to — fluid and blood share one group. */
export function groupKeyForKind(kind: MarkerKind): string {
  return kind === 'blood' ? 'fluid' : kind
}

/** Catalog row a marker came from, matched on the fields the menu set. */
export function catalogItemFor(m: TC3Marker): MarkerCatalogItem | undefined {
  return ALL_ITEMS.find(
    (it) =>
      it.kind === m.kind &&
      it.code === m.code &&
      (it.dressingType === undefined || it.dressingType === m.dressingType) &&
      (it.dose === undefined || it.dose === m.dose),
  )
}

function regionClasses(region: BodyRegion | ''): Set<RegionClass> {
  const out = new Set<RegionClass>()
  if (!region) return out
  if (region.startsWith('head')) out.add('head')
  if (region.startsWith('neck')) out.add('neck')
  if (region === 'chest-left' || region === 'chest-right' || region === 'back-upper') {
    out.add('thorax')
    out.add('torso')
  }
  if (region === 'abdomen' || region === 'back-lower' || region === 'genitalia') out.add('torso')
  if (region.startsWith('pelvis')) {
    out.add('junctional')
    out.add('torso')
  }
  if (region.startsWith('shoulder')) out.add('junctional')
  if (region === 'genitalia') out.add('junctional')
  if (
    region.includes('upper-arm') || region.includes('forearm') || region.includes('hand') ||
    region.includes('upper-leg') || region.includes('lower-leg') || region.includes('foot')
  ) out.add('extremity')
  return out
}

/** Second-level items for a type group, hard-scoped by region where it matters —
 *  a tourniquet only on a limb, a cric only on the neck, a chest seal only on the
 *  thorax. A tap that lands outside every mapped region scopes to nothing, so it
 *  offers the whole set rather than an empty menu. */
export function itemsForGroup(key: string, region: BodyRegion | ''): MarkerCatalogItem[] {
  const group = MARKER_TYPES.find((g) => g.key === key)
  if (!group) return []
  if (!region) return group.items
  const classes = regionClasses(region)
  return group.items.filter((it) => !it.regions || it.regions.some((r) => classes.has(r)))
}

/* ── Marker construction ──────────────────────────────────────────────────── */

/** A pin for a catalog item at a point on the figure. `dateTime` is the caller's
 *  (the diagram snaps it to the nearest half hour so the time picker can render
 *  an exactly matching option). */
export function markerFromItem(
  item: MarkerCatalogItem,
  x: number,
  y: number,
  dateTime: string,
  id: string = crypto.randomUUID(),
): TC3Marker {
  const region = getBodyRegion(x, y)
  return {
    id,
    x,
    y,
    bodyRegion: region,
    kind: item.kind,
    code: item.code,
    gauge: item.gauge ?? '',
    tqType: 'CAT',
    tqCategory: regionClasses(region).has('junctional') ? 'Junctional' : 'Extremity',
    dressingType: item.dressingType ?? 'Hemostatic',
    dose: item.dose ?? '',
    volume: item.volume ?? '',
    route: item.route ?? '',
    medCategory: item.medCategory ?? '',
    side: '',
    detail: '',
    accessId: '',
    priority: '' as TriagePriority,
    dateTime,
    description: '',
  }
}

/** Where a product pin sits on the line it ran through — stacked above it, so a
 *  second unit of blood through the same IV does not land on the first. */
export function stackOnAccess(
  access: TC3Marker,
  markers: TC3Marker[],
  selfId?: string,
): Pick<TC3Marker, 'x' | 'y' | 'bodyRegion'> {
  const stacked = markers.filter((m) => m.accessId === access.id && m.id !== selfId).length + 1
  return { x: access.x, y: Math.max(0, access.y - stacked * 1.6), bodyRegion: access.bodyRegion }
}

/** Swap what a pin holds, keeping its place, time and note. */
export function applyItemToMarker(item: MarkerCatalogItem): Partial<TC3Marker> {
  return {
    kind: item.kind,
    code: item.code,
    gauge: item.gauge ?? '',
    dressingType: item.dressingType ?? 'Hemostatic',
    dose: item.dose ?? '',
    volume: item.volume ?? '',
    route: item.route ?? '',
    medCategory: item.medCategory ?? '',
    side: '',
    detail: '',
  }
}

/* ── Labels ───────────────────────────────────────────────────────────────── */

/** Full name of what the pin holds — context-menu row, editor title. */
export function markerLabel(m: TC3Marker): string {
  const item = catalogItemFor(m)
  if (item) return item.label
  if (m.kind === 'treatment' && m.code === 'hemostatic') {
    return m.dressingType === 'Pressure' ? 'Pressure dressing' : 'Hemostatic dressing'
  }
  return m.code || 'Marker'
}

/** Detail line under the name — dose · route, volume, gauge, TQ type. */
export function markerDetail(m: TC3Marker): string {
  switch (m.kind) {
    case 'med':
      return [m.dose, m.route].filter(Boolean).join(' · ')
    case 'fluid':
    case 'blood':
      return [m.volume, m.route].filter(Boolean).join(' · ')
    case 'intervention':
      return m.gauge
    case 'treatment':
      if (m.code === 'tourniquet') return `${m.tqType} · ${m.tqCategory}`
      if (m.code === 'eyeShield') return m.side === 'both' ? 'Both eyes' : m.side === 'L' ? 'Left' : m.side === 'R' ? 'Right' : ''
      return m.detail
    default:
      return ''
  }
}

/** Shape code on the figure — see Pin in TC3BodyDiagramSvg. */
export type MarkerGlyph = 'injury' | 'tq' | 'treatment' | 'intervention' | 'med' | 'fluid'

export function markerGlyph(m: TC3Marker): MarkerGlyph {
  if (m.kind === 'injury') return 'injury'
  if (m.kind === 'treatment') return m.code === 'tourniquet' ? 'tq' : 'treatment'
  if (m.kind === 'intervention') return 'intervention'
  if (m.kind === 'med') return 'med'
  return 'fluid'
}
