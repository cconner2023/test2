import type { LocalPropertyItem, UnitOfIssue } from '../Types/PropertyTypes'

export interface AuthLine {
  itemId: string
  name: string
  nomenclature: string | null
  nsn: string | null
  lin: string | null
  unitOfIssue: UnitOfIssue | null
  packSize: number | null
  authorized: number
  authorizedBase: number
  onHand: number
  short: number
  serialNumber: string | null
}

export function authorizedBaseUnits(quantityAuthorized: number | null, packSize: number | null): number {
  if (quantityAuthorized == null) return 0
  const factor = packSize && packSize > 0 ? packSize : 1
  return quantityAuthorized * factor
}

export interface AuthGroup {
  skoId: string | null
  skoName: string | null
  lines: AuthLine[]
  authorizedBaseTotal: number
  filledBase: number
  fillPercent: number
}

export interface AuthorizedList {
  groups: AuthGroup[]
  trackedCount: number
  linCount: number
}

export function isLinContainer(it: {
  parent_item_id: string | null
  lin: string | null
  quantity_authorized: number | null
  deleted_at?: string | null
  turned_in_at: string | null
}): boolean {
  return (
    it.parent_item_id == null &&
    it.quantity_authorized == null &&
    !!(it.lin && it.lin.trim()) &&
    !it.deleted_at &&
    !it.turned_in_at
  )
}

export function isZoneShadow(it: {
  represents_location_id?: string | null
  deleted_at?: string | null
  turned_in_at: string | null
}): boolean {
  return !!it.represents_location_id && !it.deleted_at && !it.turned_in_at
}

export function isCustomPar(it: {
  parent_item_id: string | null
  quantity_authorized: number | null
  deleted_at?: string | null
  turned_in_at: string | null
}): boolean {
  return (
    it.parent_item_id == null &&
    it.quantity_authorized != null &&
    !it.deleted_at &&
    !it.turned_in_at
  )
}

export function isAuthTarget(it: {
  quantity_authorized: number | null
  location_id: string | null
  deleted_at?: string | null
  turned_in_at: string | null
}): boolean {
  return it.quantity_authorized != null && it.location_id == null && !it.deleted_at && !it.turned_in_at
}

export function lineKeyOf(it: { nsn: string | null; lin: string | null; name: string; parent_item_id: string | null }): string {
  const scope = it.parent_item_id
    ? 'p:' + it.parent_item_id
    : ((it.lin ?? '').trim() ? 'lin:' + (it.lin ?? '').trim().toLowerCase() : 'top')
  const nsn = (it.nsn ?? '').trim().toLowerCase()
  const ident = nsn ? 'nsn:' + nsn : 'name:' + it.name.trim().toLowerCase()
  return scope + '||' + ident
}

export function fillersByLineKey(items: LocalPropertyItem[]): Map<string, LocalPropertyItem[]> {
  const m = new Map<string, LocalPropertyItem[]>()
  for (const it of items) {
    if (it.deleted_at || it.turned_in_at || it.quantity <= 0 || isAuthTarget(it)) continue
    const k = lineKeyOf(it)
    const arr = m.get(k)
    if (arr) arr.push(it)
    else m.set(k, [it])
  }
  for (const arr of m.values()) arr.sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name))
  return m
}

export function groupAuthorized(
  items: LocalPropertyItem[],
  stagedTurnInIds: Set<string> = new Set(),
): AuthorizedList {
  const live = items.filter((it) => !it.deleted_at && !it.turned_in_at)
  const nameById = new Map(live.map((it) => [it.id, it.name]))
  const tracked = live.filter((it) => it.quantity_authorized != null)
  const containers = live.filter(isLinContainer)
  const onHandOf = (it: LocalPropertyItem) => (stagedTurnInIds.has(it.id) ? 0 : it.quantity)

  const onHandByKey = new Map<string, number>()
  for (const it of live) {
    const k = lineKeyOf(it)
    onHandByKey.set(k, (onHandByKey.get(k) ?? 0) + onHandOf(it))
  }

  const byParent = new Map<string | null, AuthLine[]>()
  for (const c of containers) if (!byParent.has(c.id)) byParent.set(c.id, [])
  for (const it of tracked) {
    const key = it.parent_item_id ?? null
    let arr = byParent.get(key)
    if (!arr) {
      arr = []
      byParent.set(key, arr)
    }
    const authorizedBase = authorizedBaseUnits(it.quantity_authorized, it.pack_size)
    const onHand = onHandByKey.get(lineKeyOf(it)) ?? onHandOf(it)
    arr.push({
      itemId: it.id,
      name: it.name,
      nomenclature: it.nomenclature,
      nsn: it.nsn,
      lin: it.lin,
      unitOfIssue: it.unit_of_issue ?? null,
      packSize: it.pack_size,
      authorized: it.quantity_authorized as number,
      authorizedBase,
      onHand,
      short: Math.max(0, authorizedBase - onHand),
      serialNumber: it.serial_number,
    })
  }

  const groups: AuthGroup[] = []
  for (const [parentId, lines] of byParent) {
    lines.sort((a, b) =>
      a.name.localeCompare(b.name) ||
      (a.nomenclature ?? '').localeCompare(b.nomenclature ?? '') ||
      (a.nsn ?? '').localeCompare(b.nsn ?? ''),
    )
    const authorizedBaseTotal = lines.reduce((s, l) => s + l.authorizedBase, 0)
    const filledBase = lines.reduce((s, l) => s + Math.min(l.onHand, l.authorizedBase), 0)
    const fillPercent = authorizedBaseTotal > 0 ? Math.round((filledBase / authorizedBaseTotal) * 100) : 0
    groups.push({
      skoId: parentId,
      skoName: parentId ? nameById.get(parentId) ?? null : null,
      lines,
      authorizedBaseTotal,
      filledBase,
      fillPercent,
    })
  }
  groups.sort((a, b) => {
    if (a.skoId === null) return 1
    if (b.skoId === null) return -1
    return (a.skoName ?? '').localeCompare(b.skoName ?? '')
  })

  return { groups, trackedCount: tracked.length, linCount: containers.length }
}
