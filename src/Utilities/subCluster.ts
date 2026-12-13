export type SubClusterFilter = string[] | 'all' | null

export const HQ_BUCKET = '__hq__'

export function effectiveSubClusters(
  filter: SubClusterFilter,
  viewerSubClusterId: string | null | undefined,
): string[] | null {
  if (filter === 'all') return null
  if (Array.isArray(filter)) return filter
  return viewerSubClusterId ? [viewerSubClusterId] : null
}

export function passesSubClusterFilter(
  entitySubClusterId: string | null | undefined,
  effective: string[] | null,
): boolean {
  if (effective === null) return true
  if (entitySubClusterId == null) return true
  return effective.includes(entitySubClusterId)
}

export function itemPassesLens(
  item: {
    clinic_id: string
    owner_user_id?: string | null
    current_holder_id?: string | null
    sub_cluster_id?: string | null
  },
  opts: { lens: string[] | null; primaryClinicId?: string | null; currentUserId?: string | null },
): boolean {
  const { lens, primaryClinicId, currentUserId } = opts
  if (lens === null) return true
  if (primaryClinicId != null && item.clinic_id !== primaryClinicId) return true
  if (currentUserId != null && (item.owner_user_id === currentUserId || item.current_holder_id === currentUserId)) return true
  if (item.sub_cluster_id == null) return true
  return lens.includes(item.sub_cluster_id)
}

export function collectHolderZoneIds(
  locations: Array<{ id: string; parent_id: string | null; holder_user_id?: string | null; deleted_at?: string | null }>,
  userId: string | null | undefined,
): Set<string> {
  const out = new Set<string>()
  if (!userId) return out
  const childrenByParent = new Map<string | null, string[]>()
  for (const l of locations) {
    if (l.deleted_at) continue
    const arr = childrenByParent.get(l.parent_id)
    if (arr) arr.push(l.id)
    else childrenByParent.set(l.parent_id, [l.id])
  }
  const stack = locations.filter((l) => !l.deleted_at && l.holder_user_id === userId).map((l) => l.id)
  while (stack.length) {
    const id = stack.pop()!
    if (out.has(id)) continue
    out.add(id)
    const kids = childrenByParent.get(id)
    if (kids) for (const k of kids) stack.push(k)
  }
  return out
}

export function itemIsMine(
  item: { owner_user_id?: string | null; current_holder_id?: string | null; location_id?: string | null },
  opts: { currentUserId: string | null | undefined; myZoneIds?: Set<string> | null },
): boolean {
  const { currentUserId, myZoneIds } = opts
  if (!currentUserId) return false
  if (item.owner_user_id === currentUserId) return true
  if (item.current_holder_id === currentUserId) return true
  if (myZoneIds && item.location_id != null && myZoneIds.has(item.location_id)) return true
  return false
}
