import type { HolderInfo, LocalPropertyItem, LocalPropertyLocation, UnitOfIssue } from '../Types/PropertyTypes'
import { isAuthTarget, isLinContainer, isZoneShadow } from './propertyAuthorized'

export interface SubReceiptLine {
  itemId: string
  name: string
  nomenclature: string | null
  nsn: string | null
  serialNumber: string | null
  quantity: number
  unitOfIssue: UnitOfIssue | null
}

export interface SubReceiptGroup {
  key: string
  skoId: string | null
  title: string | null
  lines: SubReceiptLine[]
}

export interface SubHandReceipt {
  holderId: string
  holder: HolderInfo
  groups: SubReceiptGroup[]
  itemCount: number
}

function zoneHolderResolver(locations: LocalPropertyLocation[]) {
  const byId = new Map(locations.filter((l) => !l.deleted_at).map((l) => [l.id, l]))
  const memo = new Map<string, string | null>()
  const resolve = (id: string | null | undefined): string | null => {
    if (!id) return null
    if (memo.has(id)) return memo.get(id)!
    memo.set(id, null)
    const loc = byId.get(id)
    const out = loc ? (loc.holder_user_id ?? resolve(loc.parent_id)) : null
    memo.set(id, out)
    return out
  }
  return resolve
}

export function groupSubHandReceipts(
  items: LocalPropertyItem[],
  locations: LocalPropertyLocation[],
  holders: Map<string, HolderInfo>,
): SubHandReceipt[] {
  const live = items.filter((it) => !it.deleted_at && !it.turned_in_at)
  const nameById = new Map(live.map((it) => [it.id, it.name]))
  const zoneHolder = zoneHolderResolver(locations)

  const locNameById = new Map(locations.filter((l) => !l.deleted_at).map((l) => [l.id, l.name]))
  const byHolder = new Map<string, Map<string, SubReceiptLine[]>>()
  for (const it of live) {
    if (isLinContainer(it) || isAuthTarget(it) || isZoneShadow(it)) continue
    if (it.signed_out_external) continue
    const holderId = it.current_holder_id ?? zoneHolder(it.location_id)
    if (!holderId) continue
    let groups = byHolder.get(holderId)
    if (!groups) {
      groups = new Map()
      byHolder.set(holderId, groups)
    }
    const key = it.parent_item_id ? `lin:${it.parent_item_id}` : it.location_id && locNameById.has(it.location_id) ? `loc:${it.location_id}` : 'none'
    const lines = groups.get(key) ?? []
    lines.push({
      itemId: it.id,
      name: it.name,
      nomenclature: it.nomenclature,
      nsn: it.nsn,
      serialNumber: it.serial_number,
      quantity: it.quantity,
      unitOfIssue: it.unit_of_issue ?? null,
    })
    groups.set(key, lines)
  }

  const out: SubHandReceipt[] = []
  for (const [holderId, groupMap] of byHolder) {
    const holder = holders.get(holderId) ?? { id: holderId, rank: null, firstName: null, lastName: null, displayName: 'Unknown member' }
    const groups: SubReceiptGroup[] = []
    let itemCount = 0
    for (const [key, lines] of groupMap) {
      lines.sort((a, b) =>
        a.name.localeCompare(b.name) ||
        (a.nsn ?? '').localeCompare(b.nsn ?? '') ||
        (a.serialNumber ?? '').localeCompare(b.serialNumber ?? ''),
      )
      itemCount += lines.length
      const skoId = key.startsWith('lin:') ? key.slice(4) : null
      const title = skoId ? nameById.get(skoId) ?? null : key.startsWith('loc:') ? locNameById.get(key.slice(4)) ?? null : null
      groups.push({ key, skoId, title, lines })
    }
    groups.sort((a, b) => {
      if (a.title === null) return -1
      if (b.title === null) return 1
      if (!!a.skoId !== !!b.skoId) return a.skoId ? -1 : 1
      return a.title.localeCompare(b.title)
    })
    out.push({ holderId, holder, groups, itemCount })
  }
  out.sort((a, b) =>
    (a.holder.lastName ?? a.holder.displayName).localeCompare(b.holder.lastName ?? b.holder.displayName),
  )
  return out
}
