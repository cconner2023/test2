import { memo, useState, useCallback, useMemo, useRef } from 'react'
import { Trash2, Check, ChevronLeft, Crosshair, Bandage, Syringe, Pill, Droplet, type LucideIcon } from 'lucide-react'
import { useTC3Store } from '../../stores/useTC3Store'
import { TC3BodyDiagramSvg } from './TC3BodyDiagramSvg'
import { TC3EditorSurface } from './TC3EditorSurface'
import { MarkerPopover } from './MarkerPopover'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { getBodyRegion, getRegionLabel } from '../../Utilities/bodyRegionMap'
import type { MedRoute, TC3Marker } from '../../Types/TC3Types'
import {
  MARKER_TYPES,
  applyItemToMarker,
  catalogItemFor,
  groupKeyForKind,
  itemsForGroup,
  markerFromItem,
  markerLabel,
  stackOnAccess,
  type MarkerCatalogItem,
} from '../../Utilities/tc3MarkerCatalog'
import { ampCuts, cutForMarker } from './tc3Amputation'
import { toLocalISOString } from '../../Utilities/dates'


const TYPE_ICON: Record<string, LucideIcon> = {
  injury: Crosshair,
  treatment: Bandage,
  intervention: Syringe,
  med: Pill,
  fluid: Droplet,
}


function nowISO16(): string {
  return toLocalISOString(new Date())
}


interface BodyDiagramProps {
  editingMarkerId?: string | null
  onEditMarker?: (id: string | null) => void
  fill?: boolean
}

export const BodyDiagram = memo(function BodyDiagram({
  editingMarkerId,
  onEditMarker,
  fill,
}: BodyDiagramProps) {
  const markers = useTC3Store((s) => s.card.markers)
  const addMarker = useTC3Store((s) => s.addMarker)
  const updateMarker = useTC3Store((s) => s.updateMarker)
  const removeMarker = useTC3Store((s) => s.removeMarker)

  const [internalEditing, setInternalEditing] = useState<string | null>(null)
  const editing = editingMarkerId !== undefined ? editingMarkerId : internalEditing
  const setEditing = onEditMarker ?? setInternalEditing

  const diagramRef = useRef<HTMLDivElement>(null)
  const anchorRef = useRef<DOMRect | null>(null)

  const [menu, setMenu] = useState<{ x: number; y: number; rect: DOMRect; markerId?: string } | null>(null)

  const editedMarker = editing ? markers.find(m => m.id === editing) ?? null : null

  const handleBodyTap = useCallback((x: number, y: number, rect: DOMRect) => {
    anchorRef.current = rect
    setEditing(null)
    setMenu({ x, y, rect })
  }, [setEditing])

  const handleSelectMarker = useCallback((id: string | null, rect?: DOMRect) => {
    if (rect) anchorRef.current = rect
    setMenu(null)
    setEditing(id)
  }, [setEditing])

  const handleRemove = useCallback(() => {
    if (!editedMarker) return
    removeMarker(editedMarker.id)
    setEditing(null)
  }, [editedMarker, removeMarker, setEditing])

  const handleDone = useCallback(() => {
    setEditing(null)
  }, [setEditing])

  const handleBack = useCallback(() => {
    if (!editedMarker) return
    const rect = anchorRef.current
      ?? diagramRef.current?.getBoundingClientRect()
      ?? new DOMRect(0, 0, 1, 1)
    setMenu({ x: editedMarker.x, y: editedMarker.y, rect, markerId: editedMarker.id })
    setEditing(null)
  }, [editedMarker, setEditing])

  const resolveAccess = useCallback((x: number, y: number): { access: TC3Marker; created: TC3Marker | null } => {
    const cuts = ampCuts(markers)
    const lines = markers.filter(m => m.kind === 'intervention' && !cutForMarker(m, cuts))
    if (lines.length > 0) {
      const d2 = (m: TC3Marker) => (m.x - x) ** 2 + (m.y - y) ** 2
      const nearest = lines.reduce((best, m) => (d2(m) < d2(best) ? m : best))
      return { access: nearest, created: null }
    }
    const ivItem = MARKER_TYPES.find(g => g.key === 'intervention')?.items[0]
    const created = markerFromItem(ivItem!, x, y, nowISO16())
    return { access: created, created }
  }, [markers])

  const handlePick = useCallback((item: MarkerCatalogItem) => {
    if (!menu) return
    const needsAccess = item.kind === 'fluid' || item.kind === 'blood'

    if (menu.markerId) {
      const fields = applyItemToMarker(item)
      if (needsAccess) {
        const { access, created } = resolveAccess(menu.x, menu.y)
        if (created) addMarker(created)
        updateMarker(menu.markerId, {
          ...fields,
          ...stackOnAccess(access, markers, menu.markerId),
          accessId: access.id,
          route: access.code as MedRoute,
        })
      } else {
        updateMarker(menu.markerId, { ...fields, accessId: '' })
      }
      setMenu(null)
      setEditing(menu.markerId)
      return
    }

    if (needsAccess) {
      const { access, created } = resolveAccess(menu.x, menu.y)
      if (created) addMarker(created)
      const marker: TC3Marker = {
        ...markerFromItem(item, access.x, access.y, nowISO16()),
        ...stackOnAccess(access, markers),
        accessId: access.id,
        route: access.code as MedRoute,
      }
      const placedId = addMarker(marker)
      setMenu(null)
      setEditing(placedId)
      return
    }

    const marker = markerFromItem(item, menu.x, menu.y, nowISO16())
    const placedId = addMarker(marker)
    setMenu(null)
    setEditing(placedId)
  }, [menu, markers, addMarker, updateMarker, setEditing, resolveAccess])

  const menuItems = useMemo<ContextMenuItem[]>(() => {
    if (!menu) return []
    const target = menu.markerId ? markers.find(m => m.id === menu.markerId) : null
    const region = target ? target.bodyRegion : getBodyRegion(menu.x, menu.y)
    const currentItem = target ? catalogItemFor(target) : null
    const currentGroup = target ? groupKeyForKind(target.kind) : null

    return MARKER_TYPES.flatMap((group) => {
      const items = itemsForGroup(group.key, region)
      if (items.length === 0) return []
      return [{
        key: group.key,
        label: group.label,
        icon: TYPE_ICON[group.key],
        selected: currentGroup === group.key,
        submenu: items.map((item) => ({
          key: item.id,
          label: [item.letter, item.label, item.sub].filter(Boolean).join(' · '),
          selected: currentItem?.id === item.id,
          onAction: () => handlePick(item),
        })),
      }]
    })
  }, [menu, markers, handlePick])

  const menuHeader = useMemo(() => {
    if (!menu) return undefined
    const target = menu.markerId ? markers.find(m => m.id === menu.markerId) : null
    const region = target ? target.bodyRegion : getBodyRegion(menu.x, menu.y)
    return region ? getRegionLabel(region) : 'Place'
  }, [menu, markers])

  const editorTitle = editedMarker
    ? [markerLabel(editedMarker), editedMarker.bodyRegion ? getRegionLabel(editedMarker.bodyRegion) : '']
      .filter(Boolean)
      .join(' · ')
    : 'Body Marker'

  return (
    <div className={fill ? 'h-full' : 'space-y-2'}>
      <div ref={diagramRef} className={fill ? 'relative h-full' : 'relative'}>
        <TC3BodyDiagramSvg
          markers={markers}
          editingMarker={editing}
          onAddMarker={handleBodyTap}
          onEditMarker={handleSelectMarker}
          fill={fill}
        />
      </div>

      <AnchoredMenu
        isOpen={!!menu}
        anchorRect={menu?.rect ?? null}
        items={menuItems}
        header={menuHeader}
        layout="list"
        onClose={() => setMenu(null)}
      />

      <TC3EditorSurface
        isOpen={!!editedMarker}
        onClose={handleDone}
        title={editorTitle}
        preview={editedMarker ? <MarkerPopover marker={editedMarker} /> : null}
        actions={[
          { key: 'back', label: 'Change what is placed here', icon: ChevronLeft, onAction: handleBack, closesOnAction: false },
          { key: 'remove', label: 'Remove marker', icon: Trash2, onAction: handleRemove, variant: 'danger' },
        ]}
        saveAction={{ icon: Check, label: 'Done', onAction: handleDone }}
        onAdd={(value) => {
          if (editedMarker) {
            updateMarker(editedMarker.id, {
              description: editedMarker.description
                ? editedMarker.description + '; ' + value
                : value,
            })
          }
        }}
        addPlaceholder="Add custom note..."
      />

    </div>
  )
})
