import { useCallback, useMemo, useRef, useState } from 'react'
import { ChevronDown, Plus } from 'lucide-react'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import type { ContextMenuAction, MenuCardRow, SearchLevelSpec } from '@/Components/primitives/ContextMenu'
import type { OverlayOption } from './EventForm'
import type { LinkedFeatureRef } from '../../Types/MissionTypes'

interface LocationPickerProps {
  overlays: readonly OverlayOption[]
  linkedOverlays: readonly string[]
  linkedFeatures: readonly LinkedFeatureRef[]
  onChange: (linkedOverlays: string[], linkedFeatures: LinkedFeatureRef[]) => void
  /** Footer Add action — invoked with the typed name. Should return the new overlay's id so we can auto-link it. */
  onCreateOverlay?: (name: string) => Promise<string | null>
}

function anchorMapOf(linkedFeatures: readonly LinkedFeatureRef[]): Map<string, Set<string>> {
  const m = new Map<string, Set<string>>()
  for (const f of linkedFeatures) {
    const set = m.get(f.overlay_id) ?? new Set<string>()
    set.add(f.feature_id)
    m.set(f.overlay_id, set)
  }
  return m
}

const FEATURE_SEP = ':'

export function LocationPicker({
  overlays,
  linkedOverlays,
  linkedFeatures,
  onChange,
  onCreateOverlay,
}: LocationPickerProps) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const linkedOverlaySet = useMemo(() => new Set(linkedOverlays), [linkedOverlays])
  const featureAnchorMap = useMemo(() => anchorMapOf(linkedFeatures), [linkedFeatures])

  const summary = useMemo(() => {
    const fullCount = linkedOverlays.length
    const partialFeatures = linkedFeatures.filter(f => !linkedOverlaySet.has(f.overlay_id))
    if (fullCount === 0 && partialFeatures.length === 0) return ''
    const parts: string[] = []
    if (fullCount > 0) parts.push(`${fullCount} map${fullCount === 1 ? '' : 's'}`)
    // Name each partially-linked feature rather than counting — resolve label from its overlay.
    for (const f of partialFeatures) {
      const label = overlays.find(o => o.id === f.overlay_id)?.features?.find(x => x.id === f.feature_id)?.label
      parts.push(label ?? 'feature')
    }
    return parts.join(' · ')
  }, [overlays, linkedOverlays, linkedFeatures, linkedOverlaySet])

  const toggleOverlay = useCallback((overlayId: string) => {
    if (linkedOverlaySet.has(overlayId)) {
      onChange(linkedOverlays.filter(id => id !== overlayId), [...linkedFeatures])
    } else {
      onChange([...linkedOverlays, overlayId], linkedFeatures.filter(f => f.overlay_id !== overlayId))
    }
  }, [linkedOverlaySet, linkedOverlays, linkedFeatures, onChange])

  const toggleFeature = useCallback((overlayId: string, featureId: string) => {
    const isLinked = featureAnchorMap.get(overlayId)?.has(featureId) ?? false
    if (isLinked) {
      onChange([...linkedOverlays], linkedFeatures.filter(f => !(f.overlay_id === overlayId && f.feature_id === featureId)))
    } else {
      onChange([...linkedOverlays], [...linkedFeatures, { overlay_id: overlayId, feature_id: featureId }])
    }
  }, [featureAnchorMap, linkedOverlays, linkedFeatures, onChange])

  const search = useMemo<SearchLevelSpec>(() => ({
    title: 'Location',
    placeholder: 'Search maps & features…',
    emptyText: 'No maps or features match',
    multi: true,
    rows: (filter) => {
      const q = filter.trim().toLowerCase()
      const rows: MenuCardRow[] = []
      for (const o of overlays) {
        const features = o.features ?? []
        const nameHit = !q || o.name.toLowerCase().includes(q)
        const matchedFeatures = q ? features.filter(f => f.label.toLowerCase().includes(q)) : features
        if (!nameHit && matchedFeatures.length === 0) continue
        const isLinked = linkedOverlaySet.has(o.id)
        rows.push({ id: o.id, label: o.name, selected: isLinked })
        if (isLinked) continue
        for (const f of matchedFeatures) {
          rows.push({
            id: `${o.id}${FEATURE_SEP}${f.id}`,
            label: f.label,
            selected: featureAnchorMap.get(o.id)?.has(f.id) ?? false,
          })
        }
      }
      return rows
    },
    onPick: (row) => {
      const [overlayId, featureId] = row.id.split(FEATURE_SEP)
      if (featureId) toggleFeature(overlayId, featureId)
      else toggleOverlay(overlayId)
    },
    actions: (filter) => {
      if (!onCreateOverlay) return []
      const typed = filter.trim()
      if (!typed) return []
      if (overlays.some(o => o.name.toLowerCase() === typed.toLowerCase())) return []
      const action: ContextMenuAction = {
        key: 'create-map',
        label: `Add “${typed}”`,
        icon: Plus,
        onAction: async () => {
          const newId = await onCreateOverlay(typed)
          if (!newId) return
          onChange([...linkedOverlays, newId], [...linkedFeatures])
        },
      }
      return [action]
    },
  }), [overlays, linkedOverlaySet, featureAnchorMap, toggleOverlay, toggleFeature, onCreateOverlay, onChange, linkedOverlays, linkedFeatures])

  return (
    <div className="block border-b border-primary/6 last:border-b-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`w-full bg-transparent px-4 py-3 text-left text-base md:text-sm flex items-center justify-between gap-3 focus:outline-none ${summary ? 'text-primary' : 'text-tertiary'}`}
      >
        <span className="truncate">{summary || 'Location'}</span>
        <ChevronDown size={16} className="shrink-0 text-tertiary" />
      </button>
      <AnchoredMenu
        isOpen={open}
        anchorRect={null}
        anchorRef={triggerRef}
        layout="list"
        items={[]}
        rootSearch={search}
        onClose={() => setOpen(false)}
      />
    </div>
  )
}
