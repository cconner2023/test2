import { usePropertyStore } from '../stores/usePropertyStore'
import { getAllLocalPropertyItems, getAllLocalPropertyLocations } from './offlineDb'
import type { ScanTag } from '../Utilities/scanTags'
import type { LocalPropertyItem } from '../Types/PropertyTypes'

export type ScanResolution =
  | { kind: 'item'; item: LocalPropertyItem }
  | { kind: 'zone'; zoneId: string }
  | { kind: 'other_cluster'; name: string | null }
  | { kind: 'unresolved' }

export async function resolveScanTag(tag: ScanTag): Promise<ScanResolution> {
  const { items, locations } = usePropertyStore.getState()

  if (tag.kind === 'zone') {
    if (locations.some(l => l.id === tag.id)) return { kind: 'zone', zoneId: tag.id }
    const row = (await getAllLocalPropertyLocations()).find(l => l.id === tag.id)
    return row ? { kind: 'other_cluster', name: row.name } : { kind: 'unresolved' }
  }

  const local = items.find(i => i.id === tag.id)
  if (local) return { kind: 'item', item: local }
  const row = (await getAllLocalPropertyItems()).find(i => i.id === tag.id)
  return row ? { kind: 'other_cluster', name: row.name } : { kind: 'unresolved' }
}
