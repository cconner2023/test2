import { expiryStatus, isLiveVehicle, itemAlert } from '../Types/PropertyTypes'
import type { LocalPropertyItem, LocalPropertyLocation } from '../Types/PropertyTypes'
import { computeShortages } from '../Utilities/propertyShortage'
import type { OpenDispatch } from './dispatchFold'
import type { OpenFault } from './pmcsFold'

export function computeItemIssues(items: LocalPropertyItem[]): Map<string, string> {
  const out = new Map<string, string>()
  for (const it of items) {
    if (it.deleted_at || it.turned_in_at) continue
    const alert = itemAlert(it)
    if (alert === 'depleted') out.set(it.id, 'Depleted')
    else if (alert === 'expired') out.set(it.id, `Expired ${it.expiry_date ?? ''}`.trim())
    else if (alert === 'expiring' && expiryStatus(it.expiry_date)) out.set(it.id, `Expires ${it.expiry_date}`)
  }
  for (const line of computeShortages(items).lines) {
    if (!out.has(line.itemId)) out.set(line.itemId, `Short ${line.short} of ${line.authorized}`)
  }
  return out
}

export function computeVehicleIssues(
  locations: LocalPropertyLocation[],
  faults: Map<string, OpenFault[]>,
): Map<string, string> {
  const out = new Map<string, string>()
  if (faults.size === 0) return out
  for (const loc of locations) {
    if (!isLiveVehicle(loc)) continue
    const open = faults.get(loc.id)
    if (!open || open.length === 0) continue
    out.set(loc.id, open.length === 1 ? `Fault: ${open[0].description}` : `${open.length} faults`)
  }
  return out
}

export function computeDispatchIssues(
  locations: LocalPropertyLocation[],
  dispatches: Map<string, OpenDispatch>,
): Map<string, string> {
  const out = new Map<string, string>()
  if (dispatches.size === 0) return out
  for (const loc of locations) {
    if (!isLiveVehicle(loc)) continue
    const open = dispatches.get(loc.id)
    if (!open || open.status !== 'expired') continue
    out.set(loc.id, `Dispatch expired ${open.expDate}`)
  }
  return out
}
