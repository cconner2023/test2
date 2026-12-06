import {
  Plus, ArrowRightLeft, UserCheck, Pencil, AlertTriangle, Wrench,
  ClipboardCheck, Split, Merge, Route, RotateCcw, PackageMinus, FileText, type LucideIcon,
} from 'lucide-react'
import type { AuditEvent } from '../../lib/auditTypes'
import type { PmcsDoc } from '../../lib/propertyService'
import { pmcsOpened, summarizePmcs } from '../../lib/pmcsFold'
import { formatShortDate } from '../../Utilities/dates'

export interface AuditRowParts {
  label: string
  detail: string
  Icon: LucideIcon
  tint: string
  doc: PmcsDoc | null
  alert: boolean
}

const BLUE = 'bg-themeblue3/10 text-themeblue2'
const RED = 'bg-themered/10 text-themered'
const GREEN = 'bg-themegreen/10 text-themegreen'
const YELLOW = 'bg-themeyellow/15 text-themeyellow'
const NEUTRAL = 'bg-tertiary/10 text-tertiary'

const EVENT_ICON: Record<string, LucideIcon> = {
  'item.created': Plus,
  'item.moved': ArrowRightLeft,
  'item.assigned': UserCheck,
  'item.transferred': UserCheck,
  'item.edited': Pencil,
  'item.split': Split,
  'item.merged': Merge,
  'item.expended': PackageMinus,
  'fault.opened': AlertTriangle,
  'fault.corrected': Wrench,
  'pmcs.clear': ClipboardCheck,
  'dispatch.opened': Route,
  'dispatch.closed': RotateCcw,
}

const FIELD_LABELS: Record<string, string> = {
  name: 'name',
  nomenclature: 'nomenclature',
  nsn: 'NSN',
  lin: 'LIN',
  serial_number: 'serial',
  condition_code: 'condition',
  quantity: 'quantity',
  expiry_date: 'expiry',
  notes: 'notes',
  parent_item_id: 'parent',
  owner_user_id: 'owner',
  quantity_authorized: 'authorized qty',
}

export function docOf(e: AuditEvent | null | undefined): PmcsDoc | null {
  const d = e?.payload?.doc
  return d && typeof d === 'object' && typeof (d as PmcsDoc).path === 'string' ? (d as PmcsDoc) : null
}

export interface AuditPresentContext {
  locName?: (id: unknown) => string
  holderName?: (id: unknown) => string
  openFaultIds?: ReadonlySet<string>
}

export function holdsOpenFault(e: AuditEvent, openFaultIds?: ReadonlySet<string>): boolean {
  if (!openFaultIds) return false
  if (e.eventType === 'fault.opened') return openFaultIds.has(e.id)
  if (e.eventType === 'pmcs.clear') return pmcsOpened(e).some((o) => openFaultIds.has(o.id))
  return false
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const miles = (v: unknown): string | null =>
  typeof v === 'number' ? `${v.toLocaleString()} mi` : null

export function auditRowParts(e: AuditEvent, ctx: AuditPresentContext = {}): AuditRowParts {
  const parts = describeEvent(e, ctx)
  return { ...parts, alert: parts.tint === RED }
}

function describeEvent(e: AuditEvent, ctx: AuditPresentContext): AuditRowParts {
  const p = e.payload ?? {}
  const doc = docOf(e)
  const locName = ctx.locName ?? (() => 'a location')
  const holderName = ctx.holderName ?? (() => 'someone')
  const base = { Icon: EVENT_ICON[e.eventType] ?? Pencil, tint: BLUE, doc, alert: false }

  switch (e.eventType) {
    case 'pmcs.clear': {
      const s = summarizePmcs(e)
      return {
        ...base,
        label: s.title,
        detail: s.readings,
        Icon: s.foundFault ? AlertTriangle : s.correctedFault ? Wrench : ClipboardCheck,
        tint: s.foundFault ? RED : BLUE,
      }
    }
    case 'dispatch.opened': {
      const bits = [
        str(p.exp_date) ? `exp ${formatShortDate(str(p.exp_date))}` : null,
        miles(p.odo_out) ? `out ${miles(p.odo_out)}` : null,
        str(p.operator) || null,
        str(p.tc) ? `TC ${str(p.tc)}` : null,
      ].filter(Boolean) as string[]
      return { ...base, label: 'Dispatched', detail: bits.join(' · ') }
    }
    case 'dispatch.closed': {
      const bits = [
        formatShortDate(str(p.returned_at) || e.occurredAt),
        miles(p.odo_in) ? `in ${miles(p.odo_in)}` : null,
      ].filter(Boolean) as string[]
      return { ...base, label: 'Returned', detail: bits.join(' · '), tint: GREEN }
    }
    case 'item.created': {
      const qty = typeof p.quantity === 'number' && p.quantity > 1 ? ` ×${p.quantity}` : ''
      return {
        ...base,
        label: p.location_id ? `Added${qty} to ${locName(p.location_id)}` : `Added${qty}`,
        detail: '',
      }
    }
    case 'item.moved':
      return { ...base, label: `Moved to ${locName(p.to_location_id)}`, detail: '' }
    case 'item.assigned':
      return {
        ...base,
        label: p.to_holder_id ? `Assigned to ${holderName(p.to_holder_id)}` : 'Custody cleared',
        detail: '',
      }
    case 'item.transferred': {
      const action = str(p.action) || 'transferred'
      const qty = typeof p.quantity_delta === 'number' && p.quantity_delta > 1 ? ` ×${p.quantity_delta}` : ''
      // sign_up returns custody (from_holder → stock); sign_down hands it out.
      const label = action === 'sign_up'
        ? (p.from_holder_id ? `Returned${qty} from ${holderName(p.from_holder_id)}` : `Returned${qty}`)
        : action === 'sign_down'
          ? (p.to_holder_id ? `Transferred${qty} to ${holderName(p.to_holder_id)}` : `Transferred${qty}`)
          : action === 'turn_in'
            ? `Pending Turn-In${qty}`
            : (p.to_holder_id ? `Custody transferred to ${holderName(p.to_holder_id)}` : 'Custody transferred')
      return { ...base, label, detail: '' }
    }
    case 'item.edited': {
      const changed = Array.isArray(p.changed) ? (p.changed as string[]) : []
      return {
        ...base,
        label: changed.length === 0
          ? 'Edited'
          : `Updated ${changed.map((f) => FIELD_LABELS[f] ?? f).join(', ')}`,
        detail: '',
      }
    }
    case 'item.split': {
      const qty = typeof p.quantity === 'number' && p.quantity > 1 ? ` ×${p.quantity}` : ''
      return { ...base, label: `Split${qty} off`, detail: '' }
    }
    case 'item.merged': {
      const qty = typeof p.quantity === 'number' && p.quantity > 1 ? ` ×${p.quantity}` : ''
      return {
        ...base,
        label: str(p.from_name) ? `Absorbed${qty} from ${str(p.from_name)}` : `Absorbed${qty}`,
        detail: '',
      }
    }
    case 'item.expended':
      return {
        ...base,
        label: `Expended${p.quantity_delta ? ` ×${p.quantity_delta}` : ''}`,
        detail: '',
        tint: YELLOW,
      }
    // Legacy standalone fault rows (pre-bundle data); new faults ride inside the
    // pmcs.clear that found/corrected them, so no new rows of these types appear.
    case 'fault.opened':
      return {
        ...base,
        label: str(p.description) ? `Fault: ${str(p.description)}` : 'Fault reported',
        detail: '',
        tint: RED,
      }
    case 'fault.corrected':
      return {
        ...base,
        label: str(p.note) ? `Fault corrected — ${str(p.note)}` : 'Fault corrected',
        detail: '',
      }
    default:
      return { ...base, label: e.eventType, detail: '', Icon: FileText, tint: NEUTRAL }
  }
}

export function auditRow(e: AuditEvent, ctx: AuditPresentContext = {}): AuditRowParts {
  const parts = auditRowParts(e, ctx)
  const tint = holdsOpenFault(e, ctx.openFaultIds) ? RED : parts.tint
  return { ...parts, tint, alert: tint === RED }
}
