import { expiryStatus, itemAlert } from '../Types/PropertyTypes'
import type { LocalPropertyItem } from '../Types/PropertyTypes'
import { computeShortages } from '../Utilities/propertyShortage'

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
