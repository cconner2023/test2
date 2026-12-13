
import { useClusterDirectoryStore } from '../stores/useClusterDirectoryStore'
import type { ClusterDirectoryEntry } from '../lib/clusterDirectoryService'

export interface ClusterLabelParts {
  primary: string
  secondary: string | null
}

function partsFor(
  entry: ClusterDirectoryEntry | undefined,
  unitName: string | null | undefined,
): ClusterLabelParts {
  const unit = entry?.name || unitName || ''
  if (entry?.nickname && entry.nickname !== unit) return { primary: entry.nickname, secondary: unit || null }
  return { primary: unit, secondary: null }
}

export function clusterLabelParts(clinicId: string | null | undefined, unitName?: string | null): ClusterLabelParts {
  const entry = clinicId ? useClusterDirectoryStore.getState().entries[clinicId] : undefined
  return partsFor(entry, unitName)
}

export function clusterLabel(clinicId: string | null | undefined, unitName?: string | null): string {
  return clusterLabelParts(clinicId, unitName).primary
}

export function clusterLabelInline(clinicId: string | null | undefined, unitName?: string | null): string {
  const p = clusterLabelParts(clinicId, unitName)
  return p.secondary ? `${p.primary} (${p.secondary})` : p.primary
}

export function useClusterLabelParts(clinicId: string | null | undefined, unitName?: string | null): ClusterLabelParts {
  const entry = useClusterDirectoryStore((s) => (clinicId ? s.entries[clinicId] : undefined))
  return partsFor(entry, unitName)
}

export function useClusterLabel(clinicId: string | null | undefined, unitName?: string | null): string {
  return useClusterLabelParts(clinicId, unitName).primary
}

export function useClusterDirectoryVersion(): Record<string, ClusterDirectoryEntry> {
  return useClusterDirectoryStore((s) => s.entries)
}
