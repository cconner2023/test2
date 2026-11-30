import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo, useImperativeHandle, forwardRef, memo } from 'react'
import { usePropertyPhotoMap, commitPropertyPhoto, removePropertyPhoto } from '../../lib/propertyPhotoService'
import { flushSync } from 'react-dom'
import { Pencil, Check, PenTool, Minus, Scissors, Merge, X, Copy, Camera, Trash2, Maximize2, Move, ChevronLeft, ChevronRight, Plus, Package, Activity } from 'lucide-react'
import { PropertyIsoView, IsoItemMarker, WORLD_ASPECT } from './PropertyIsoView'
import type { IsoViewHandle, Cam } from './PropertyIsoView'
import { computeItemIssues } from '../../lib/propertyIssues'
import { usePropertyStore } from '../../stores/usePropertyStore'
import { useRestingBottom } from '../../Hooks/useRestingBottom'
import { SHEET_LIFT_TRANSFORM } from '@/Components/primitives/mapSheet'
import { useIsMobile } from '../../Hooks/useIsMobile'
import { fetchAllLocationTags, fetchLocationTags, upsertLocationTags } from '../../lib/propertyService'
import { rectIntersectsReservedBand, bumpRectAboveReservedBand } from '../../lib/propertyGeometry'
import { buildTagIndex, findLCA } from '../../lib/tagIndex'
import type { TagIndex } from '../../lib/tagIndex'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { CanvasEditOverlay } from './CanvasEditOverlay'
import type { CanvasEditHandle } from './CanvasEditOverlay'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { GlassBand } from '@/Components/primitives/GlassBand'
import { MAP_CTRL_BTN } from '@/Components/MapOverlay/mapControls'
import { collectSuppressedIds, computeExplodeOffsets, getLevels, nextFloorOrdinal } from './levelUtils'
import type { ExplodeRect } from './levelUtils'
import { createLogger } from '../../Utilities/Logger'
import type { LocalPropertyItem, LocalPropertyLocation, PropertyLocation, LocationTag } from '../../Types/PropertyTypes'

const logger = createLogger('PropertyLocationMap')


interface EditItemPinProps {
  pin: LocationTag
  item: LocalPropertyItem
  issue?: string
  containerRef: React.RefObject<HTMLDivElement | null>
  selected: boolean
  draggable: boolean
  onMove: (targetId: string, newX: number, newY: number) => void
  onToggleSelect: (item: LocalPropertyItem) => void
}

const EditItemPin = memo(function EditItemPin({ pin, item, issue, containerRef, selected, draggable, onMove, onToggleSelect }: EditItemPinProps) {
  const [dragOffset, setDragOffset] = useState<{ dx: number; dy: number } | null>(null)
  const dragState = useRef<{ startX: number; startY: number; moved: boolean } | null>(null)

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    if (!draggable) return
    e.stopPropagation()
    e.preventDefault()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    dragState.current = { startX: e.clientX, startY: e.clientY, moved: false }
    setDragOffset({ dx: 0, dy: 0 })
  }, [draggable])

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (!dragState.current) return
    e.stopPropagation()
    const dx = e.clientX - dragState.current.startX
    const dy = e.clientY - dragState.current.startY
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragState.current.moved = true
    setDragOffset({ dx, dy })
  }, [])

  const handlePointerUp = useCallback((e: React.PointerEvent) => {
    if (!dragState.current) return
    e.stopPropagation()
    const wasMoved = dragState.current.moved
    dragState.current = null
    setDragOffset(null)
    if (!wasMoved) return

    const container = containerRef.current
    if (!container) return
    const rect = container.getBoundingClientRect()
    const newX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    const newY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height))
    onMove(pin.target_id, newX, newY)
  }, [onMove, pin.target_id, containerRef])

  const isDragging = dragOffset !== null && (dragState.current?.moved ?? false)

  return (
    <div
      data-item-pin
      className={['absolute z-30 select-none pointer-events-auto', draggable ? 'touch-none' : '', isDragging ? 'cursor-grabbing' : draggable ? 'cursor-grab' : 'cursor-pointer'].join(' ')}
      style={{
        left: `${pin.x * 100}%`,
        top: `${pin.y * 100}%`,
        transform: dragOffset ? `translate(${dragOffset.dx}px, ${dragOffset.dy}px)` : undefined,
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onClick={draggable ? undefined : (e) => { e.stopPropagation(); onToggleSelect(item) }}
    >
      <IsoItemMarker item={item} issue={issue} selected={selected} dragging={isDragging} goLeft={pin.x > 0.55} />
    </div>
  )
})


interface ExplodeSpec {
  containerId: string
  rects: Map<string, ExplodeRect>
}

function flattenToWorld(tagIndex: TagIndex, rootId: string, explode?: ExplodeSpec): LocationTag[] {
  const result: LocationTag[] = []

  function recurse(canvasId: string, px: number, py: number, pw: number, ph: number) {
    const tags = tagIndex.byCanvas.get(canvasId)
    if (!tags) return

    const exploding = explode && canvasId === explode.containerId
    const list = exploding
      ? [...tags].sort(
          (a, b) => (explode!.rects.get(a.target_id)?.z ?? -1) - (explode!.rects.get(b.target_id)?.z ?? -1),
        )
      : tags

    for (const tag of list) {
      const tw = tag.width ?? 0
      const th = tag.height ?? 0

      if (tag.target_type === 'item') {
        result.push({ ...tag, x: px + tag.x * pw, y: py + tag.y * ph })
        continue
      }

      if (tw <= 0 || th <= 0) continue

      const ov = exploding ? explode!.rects.get(tag.target_id) : undefined
      const rx = ov ? ov.x : tag.x
      const ry = ov ? ov.y : tag.y
      const rw = ov ? ov.width : tw
      const rh = ov ? ov.height : th

      const wx = px + rx * pw
      const wy = py + ry * ph
      const ww = rw * pw
      const wh = rh * ph

      result.push({ ...tag, x: wx, y: wy, width: ww, height: wh })

      if (tag.target_type === 'location') {
        recurse(tag.target_id, wx, wy, ww, wh)
      }
    }
  }

  recurse(rootId, 0, 0, 1, 1)
  return result
}

function layoutChildZones(count: number): { x: number; y: number; width: number; height: number }[] {
  if (count <= 0) return []
  const PAD = 0.06
  const GAP = 0.12
  const cols = Math.ceil(Math.sqrt(count))
  const rows = Math.ceil(count / cols)
  const cellW = (1 - PAD * 2) / cols
  const cellH = (1 - PAD * 2) / rows
  const rects: { x: number; y: number; width: number; height: number }[] = []
  for (let i = 0; i < count; i++) {
    const cx = i % cols
    const cy = Math.floor(i / cols)
    rects.push({
      x: PAD + cx * cellW + (cellW * GAP) / 2,
      y: PAD + cy * cellH + (cellH * GAP) / 2,
      width: cellW * (1 - GAP),
      height: cellH * (1 - GAP),
    })
  }
  return rects
}



const TAP_THRESHOLD = 8

const BASE_CANVAS_SCALE = 3

const LOD_FILL_THRESHOLD = 0.5

const CTRL_BTN = MAP_CTRL_BTN

export interface MapNavHandle {
  navigateToZone: (targetId: string) => void
  focusItem: (itemId: string) => void
  resetZoom: () => void
  clearSelection: () => void
  addFloorTo: (containerId: string) => void
  startDrawZone: (parentId: string | null) => void
}

interface PropertyLocationMapProps {
  clinicId: string
  clinicName: string
  locations: LocalPropertyLocation[]
  items: LocalPropertyItem[]
  onCreateLocation: (data: Omit<PropertyLocation, 'id' | 'created_at' | 'updated_at'>) => Promise<{ success: boolean; location?: LocalPropertyLocation } | undefined>
  onDeleteLocation: (id: string) => Promise<unknown>
  onEditItem?: (id: string, updates: { location_id?: string | null }) => Promise<unknown>
  onUpdateLocation?: (id: string, updates: Partial<PropertyLocation>) => Promise<unknown>
  onSelectItem?: (item: LocalPropertyItem) => void
  onCreateItem?: () => void
  selectedItem?: LocalPropertyItem | null
  onSelectZone?: (locationId: string | null) => void
  onZoneDrawn?: (rect: { x: number; y: number; width: number; height: number }, canvasId: string) => void
  onDrawingChange?: (active: boolean) => void
}

function readLeftInset(el: HTMLElement | null): number {
  if (!el) return 0
  return parseFloat(getComputedStyle(el).getPropertyValue('--property-map-left-inset')) || 0
}

export const PropertyLocationMap = forwardRef<MapNavHandle, PropertyLocationMapProps>(function PropertyLocationMap({ clinicId, locations, items, onCreateLocation, onDeleteLocation, onEditItem, onUpdateLocation, onSelectItem, onCreateItem, onSelectZone, onZoneDrawn, onDrawingChange, selectedItem }, ref) {
  const store = usePropertyStore()
  const isMobile = useIsMobile()
  const zoomLiftRef = useRestingBottom<HTMLDivElement>()
  const scrollRef = useRef<HTMLDivElement>(null)
  const [tagIndex, setTagIndex] = useState<TagIndex | null>(null)
  const [canvasScale, setCanvasScale] = useState(1)
  const [isEditing, setIsEditing] = useState(false)
  const [isDrawing, setIsDrawing] = useState(false)
  const [isResizing, setIsResizing] = useState(false)
  const [isMoving, setIsMoving] = useState(false)
  const [drawOnce, setDrawOnce] = useState(false)
  const [editCanvasId, setEditCanvasId] = useState<string | null>(null)
  const [editCanvasTags, setEditCanvasTags] = useState<LocationTag[]>([])
  const [pendingZoneDelete, setPendingZoneDelete] = useState<{ targetId: string; label: string } | null>(null)
  const editRef = useRef<CanvasEditHandle>(null)
  const [editItemPins, setEditItemPins] = useState<LocationTag[]>([])
  const editItemPinsRef = useRef<LocationTag[]>([])
  editItemPinsRef.current = editItemPins
  const hiddenRootTagsRef = useRef<LocationTag[]>([])
  const editZoneOverlayRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ startX: number; startY: number; scrollX: number; scrollY: number; zoneId: string | null; itemId: string | null } | null>(null)
  const suppressClickRef = useRef(false)
  const lcaCleanupRef = useRef<(() => void) | null>(null)
  const isPinchingRef = useRef(false)
  const pinchEndTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [editSelectionCount, setEditSelectionCount] = useState(0)
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(new Set())
  const [itemMoveMode, setItemMoveMode] = useState(false)
  const [pendingItemDelete, setPendingItemDelete] = useState<LocalPropertyItem[] | null>(null)
  const [namingState, setNamingState] = useState<{ index: number; existingLabel: string } | null>(null)
  const [nameInput, setNameInput] = useState('')
  const nameInputRef = useRef<HTMLInputElement>(null)
  const [focusedItemId, setFocusedItemId] = useState<string | null>(null)
  const focusedItemIdRef = useRef<string | null>(null)
  focusedItemIdRef.current = focusedItemId

  const rootLocationId = store.rootLocationId

  const isoRef = useRef<IsoViewHandle>(null)
  const [isoFlat, setIsoFlat] = useState(false)
  const handoffCamRef = useRef<Cam | null>(null)
  const enterSeqRef = useRef(0)
  const isEditingRef = useRef(isEditing)
  isEditingRef.current = isEditing
  const [traceOn, setTraceOn] = useState(false)
  const traceBtnRef = useRef<HTMLButtonElement>(null)
  const itemIssues = useMemo(() => computeItemIssues(items), [items])

  const [vpSize, setVpSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const obs = new ResizeObserver(([entry]) => {
      setVpSize({ w: entry.contentRect.width, h: entry.contentRect.height })
    })
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  const locationsRef = useRef(locations)
  locationsRef.current = locations

  const itemsRef = useRef(items)
  itemsRef.current = items

  useEffect(() => () => { lcaCleanupRef.current?.() }, [])

  useEffect(() => {
    if (!clinicId || !rootLocationId) return
    let stale = false

    const allIds = [{ id: rootLocationId }, ...locationsRef.current]
    fetchAllLocationTags(clinicId, allIds)
      .then((tagMap) => { if (!stale) setTagIndex(buildTagIndex(tagMap)) })
      .catch(() => {  })

    return () => { stale = true }
  }, [clinicId, rootLocationId, store.tagVersion, locations])

  const canvasTags: LocationTag[] = useMemo(() => {
    if (!tagIndex || !rootLocationId) return []
    return tagIndex.byCanvas.get(rootLocationId) ?? []
  }, [tagIndex, rootLocationId])

  const hiddenOverviewZoneIds = useMemo(
    () => new Set(locations.filter(l => !!l.holder_user_id || l.is_turn_in_zone).map(l => l.id)),
    [locations],
  )

  const explodeContainerId = useMemo(() => {
    const sel = store.selectedZoneId
    if (!sel) return null
    let cur: string | null = sel
    let guard = 0
    while (cur && guard++ < 64) {
      const loc = locations.find((l) => l.id === cur)
      if (!loc) break
      if (loc.kind === 'level' && loc.parent_id) return loc.parent_id
      cur = loc.parent_id ?? null
    }
    return locations.some((l) => l.parent_id === sel && l.kind === 'level') ? sel : null
  }, [store.selectedZoneId, locations])

  const surfacedLevelId = useMemo(() => {
    const sel = store.selectedZoneId
    if (!sel || !explodeContainerId) return null
    let cur: string | null = sel
    let guard = 0
    while (cur && guard++ < 64) {
      const loc = locations.find((l) => l.id === cur)
      if (!loc) break
      if (loc.kind === 'level' && loc.parent_id === explodeContainerId) return loc.id
      cur = loc.parent_id ?? null
    }
    return null
  }, [store.selectedZoneId, explodeContainerId, locations])

  const explode = useMemo((): ExplodeSpec | undefined => {
    if (!explodeContainerId) return undefined
    const rects = computeExplodeOffsets(getLevels(locations, explodeContainerId), surfacedLevelId)
    return rects.size > 0 ? { containerId: explodeContainerId, rects } : undefined
  }, [explodeContainerId, surfacedLevelId, locations])

  const opaqueZoneIds = useMemo(
    () => (explode ? new Set(explode.rects.keys()) : undefined),
    [explode],
  )
  const explodeContainerIdRef = useRef(explodeContainerId)
  explodeContainerIdRef.current = explodeContainerId

  const suppressedIds = useMemo(
    () => collectSuppressedIds(locations, rootLocationId, explodeContainerId, store.selectedZoneId, surfacedLevelId),
    [locations, rootLocationId, explodeContainerId, store.selectedZoneId, surfacedLevelId],
  )

  const activeFloorId = surfacedLevelId ?? explodeContainerId

  const handleSelectFloor = useCallback(
    (id: string) => {
      if (!explodeContainerId) return
      if (id === explodeContainerId) {
        store.selectZone(explodeContainerId)
      } else {
        store.setActiveLevel(explodeContainerId, id)
        store.selectZone(id)
      }
    },
    [store, explodeContainerId],
  )

  const allWorldTags: LocationTag[] = useMemo(() => {
    if (!tagIndex || !rootLocationId) return []
    const flat = flattenToWorld(tagIndex, rootLocationId, isEditing ? explode : undefined)
    if (suppressedIds.size === 0) return flat
    return flat.filter((t) => !suppressedIds.has(t.target_id) && !suppressedIds.has(t.location_id))
  }, [tagIndex, rootLocationId, suppressedIds, explode, isEditing])
  const allWorldTagsRef = useRef(allWorldTags)
  allWorldTagsRef.current = allWorldTags

  const parentBounds = useMemo(() => {
    if (!editCanvasId || editCanvasId === rootLocationId) return null
    return allWorldTags.find((t) => t.target_id === editCanvasId) ?? null
  }, [editCanvasId, rootLocationId, allWorldTags])

  const visibleTags = useMemo(() => {
    if (!rootLocationId) return allWorldTags
    const selectedId = store.selectedZoneId

    const byTargetId = new Map<string, LocationTag>()
    for (const t of allWorldTags) byTargetId.set(t.target_id, t)

    const depthOf = new Map<string, number>()
    for (const tag of allWorldTags) {
      let depth = 0
      let canvasId = tag.location_id
      while (canvasId && canvasId !== rootLocationId) {
        depth++
        const parentTag = byTargetId.get(canvasId)
        if (!parentTag) break
        canvasId = parentTag.location_id
      }
      depthOf.set(tag.target_id, depth)
    }

    const ancestorIds = new Set<string>()
    if (selectedId) {
      ancestorIds.add(selectedId)
      let curLocId = allWorldTags.find((t) => t.target_id === selectedId)?.location_id
      while (curLocId && curLocId !== rootLocationId) {
        ancestorIds.add(curLocId)
        const parentTag = byTargetId.get(curLocId)
        curLocId = parentTag?.location_id
      }
    }

    return allWorldTags.filter((tag) => {
      if (hiddenOverviewZoneIds.has(tag.target_id) && tag.target_id !== selectedId && !ancestorIds.has(tag.target_id)) return false
      if (opaqueZoneIds?.has(tag.target_id)) return true
      const depth = depthOf.get(tag.target_id) ?? 0
      if (depth === 0) return true
      if (tag.location_id === selectedId) return true
      if (ancestorIds.has(tag.target_id)) return true

      const parent = byTargetId.get(tag.location_id)
      if (!parent) return false
      const parentFill = Math.max((parent.width ?? 0), (parent.height ?? 0)) * canvasScale
      return parentFill >= LOD_FILL_THRESHOLD
    })
  }, [allWorldTags, rootLocationId, canvasScale, store.selectedZoneId, hiddenOverviewZoneIds, opaqueZoneIds])

  const childZoneAutoTags: LocationTag[] = useMemo(() => {
    const selectedId = store.selectedZoneId
    if (!selectedId) return []

    const placeChildren = (parentZone: LocationTag, parentLocId: string): LocationTag[] => {
      const taggedChildIds = new Set(
        allWorldTags
          .filter((t) => t.location_id === parentLocId && t.target_type === 'location')
          .map((t) => t.target_id),
      )
      const untagged = locations.filter((l) => l.parent_id === parentLocId && !taggedChildIds.has(l.id) && l.kind !== 'level')
      const rects = layoutChildZones(untagged.length)
      const pw = parentZone.width ?? 0
      const ph = parentZone.height ?? 0
      return untagged.map((loc, i) => ({
        id: `autozone-${loc.id}`,
        location_id: parentLocId,
        target_type: 'location' as const,
        target_id: loc.id,
        x: parentZone.x + rects[i].x * pw,
        y: parentZone.y + rects[i].y * ph,
        width: rects[i].width * pw,
        height: rects[i].height * ph,
        label: loc.name,
        rects: null,
      }))
    }

    const realZoneOf = (id: string) =>
      allWorldTags.find((t) => t.target_id === id && (t.width ?? 0) > 0 && (t.height ?? 0) > 0)

    const selectedRealZone = realZoneOf(selectedId)
    if (selectedRealZone) return placeChildren(selectedRealZone, selectedId)

    const chain: string[] = []
    let anchor: LocationTag | undefined
    let cur: string | null = selectedId
    let guard = 0
    while (cur && guard++ < 64) {
      const real = realZoneOf(cur)
      if (real) { anchor = real; break }
      chain.unshift(cur)
      cur = locations.find((l) => l.id === cur)?.parent_id ?? null
    }
    if (!anchor) return []

    const out: LocationTag[] = []
    let parentZone = anchor
    let parentLocId = anchor.target_id
    let selfZone: LocationTag | undefined
    for (const stepId of chain) {
      const siblings = placeChildren(parentZone, parentLocId)
      out.push(...siblings)
      const stepZone = siblings.find((t) => t.target_id === stepId)
      if (!stepZone) return out
      parentZone = stepZone
      parentLocId = stepId
      if (stepId === selectedId) selfZone = stepZone
    }
    if (selfZone) out.push(...placeChildren(selfZone, selectedId))
    return out
  }, [store.selectedZoneId, allWorldTags, locations])
  const childZoneAutoTagsRef = useRef<LocationTag[]>([])
  childZoneAutoTagsRef.current = childZoneAutoTags

  const visibleTagsWithPins: LocationTag[] = useMemo(() => {
    const selectedId = store.selectedZoneId

    const itemLocationMap = new Map<string, string>()
    for (const item of items) itemLocationMap.set(item.id, item.location_id ?? '')

    const baseTags = visibleTags.filter((t) => {
      if (t.target_type !== 'item') return true
      if (t.location_id !== selectedId) return false
      return itemLocationMap.get(t.target_id) === t.location_id
    })

    if (!selectedId || items.length === 0) return baseTags

    const taggedIds = new Set(baseTags.filter((t) => t.target_type === 'item').map((t) => t.target_id))
    const selectedZone =
      baseTags.find((t) => (t.width ?? 0) > 0 && t.target_id === selectedId) ??
      childZoneAutoTags.find((t) => t.target_id === selectedId && (t.width ?? 0) > 0)
    if (!selectedZone) return baseTags

    const untagged = items.filter((item) => item.location_id === selectedId && !taggedIds.has(item.id))
    if (untagged.length === 0) return baseTags

    const cols = 3
    const rows = Math.ceil(untagged.length / cols)
    const zw = selectedZone.width ?? 0
    const zh = selectedZone.height ?? 0

    const autoPins: LocationTag[] = untagged.map((item, i) => ({
      id: `auto-${item.id}`,
      location_id: selectedId,
      target_type: 'item' as const,
      target_id: item.id,
      x: selectedZone.x + ((i % cols + 0.5) / cols) * zw,
      y: selectedZone.y + ((Math.floor(i / cols) + 0.5) / rows) * zh,
      width: null,
      height: null,
      label: item.name,
    }))

    return [...baseTags, ...autoPins]
  }, [visibleTags, items, store.selectedZoneId, childZoneAutoTags])
  const visibleTagsWithPinsRef = useRef<LocationTag[]>([])
  visibleTagsWithPinsRef.current = visibleTagsWithPins

  const renderTags = useMemo(() => {
    const all = [...visibleTagsWithPins, ...childZoneAutoTags]
    if (!explode || !isEditing) return all
    const c = explode.containerId
    return all.filter(
      (t) => !(t.target_id === c || (t.location_id === c && !explode.rects.has(t.target_id))),
    )
  }, [visibleTagsWithPins, childZoneAutoTags, explode, isEditing])

  const zoomToRect = useCallback(
    (rect: { x: number; y: number; width: number; height: number }, smooth = true, bottomInset = 0, center = false, leftInset = 0, targetId: string | null = null) => {
      if (!isEditingRef.current && isoRef.current) {
        void isoRef.current.frame(rect, { smooth, bottomInset, leftInset, targetId })
        return
      }
      const container = scrollRef.current
      if (!container || !rect.width || !rect.height) return

      const PADDING = 10
      const FILL = 0.80

      const vpW = container.clientWidth
      const vpH = container.clientHeight
      const topInset = PADDING
      const heightBand = bottomInset > 0 ? Math.max(1, vpH - topInset - bottomInset) : vpH
      const heightScale = (FILL * heightBand * WORLD_ASPECT) / (vpW * rect.height)
      const insetX = Math.min(leftInset, vpW / 2)
      const visW = vpW - insetX
      const widthScale = insetX > 0 ? (FILL * visW) / (vpW * rect.width) : FILL / rect.width
      const newScale = Math.min(widthScale, heightScale, 100)

      setCanvasScale(newScale)

      const contentW = vpW * newScale
      const contentH = contentW / WORLD_ASPECT
      const visH = bottomInset > 0 ? Math.max(1, vpH - topInset - bottomInset) : vpH - topInset
      const padX = insetX + (center ? Math.max(PADDING, (visW - rect.width * contentW) / 2) : PADDING)
      const padTop = center ? topInset + Math.max(0, (visH - rect.height * contentH) / 2) : topInset
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const el = scrollRef.current
        if (!el) return
        el.scrollTo({
          left: vpW + rect.x * contentW - padX,
          top: vpH + rect.y * contentH - padTop,
          behavior: smooth ? 'smooth' : 'instant',
        })
      }))
    },
    [],
  )

  const zoomToTag = useCallback(
    (tag: LocationTag, center = false) =>
      zoomToRect({ x: tag.x, y: tag.y, width: tag.width ?? 0, height: tag.height ?? 0 }, true, 0, center, readLeftInset(scrollRef.current), tag.target_id),
    [zoomToRect],
  )

  const expandTagForFan = useCallback((tag: LocationTag): LocationTag => {
    if (!isEditingRef.current) return tag
    const levels = getLevels(locationsRef.current, tag.target_id)
    if (levels.length === 0) return tag
    const pw = tag.width ?? 0
    const ph = tag.height ?? 0
    let minX = tag.x
    let minY = tag.y
    let maxX = tag.x + pw
    let maxY = tag.y + ph
    for (const r of computeExplodeOffsets(levels).values()) {
      const wx = tag.x + r.x * pw
      const wy = tag.y + r.y * ph
      minX = Math.min(minX, wx)
      minY = Math.min(minY, wy)
      maxX = Math.max(maxX, wx + r.width * pw)
      maxY = Math.max(maxY, wy + r.height * ph)
    }
    return { ...tag, x: minX, y: minY, width: maxX - minX, height: maxY - minY }
  }, [])

  const ITEM_ZONE_FRACTION = 0.4
  const ITEM_FOCUS_SPAN_MAX = 0.18

  const focusItemPin = useCallback(
    (itemId: string): boolean => {
      const pin = visibleTagsWithPinsRef.current.find(
        (t) => t.target_type === 'item' && t.target_id === itemId,
      )
      if (!pin) return false
      const zone =
        allWorldTagsRef.current.find((t) => t.target_id === pin.location_id && (t.width ?? 0) > 0) ??
        childZoneAutoTagsRef.current.find((t) => t.target_id === pin.location_id && (t.width ?? 0) > 0)
      const container = scrollRef.current
      const leftInset = readLeftInset(container)
      const bottomInset = container
        ? parseFloat(getComputedStyle(container).getPropertyValue('--property-map-bottom-inset')) || 0
        : 0

      if (zone) {
        const zx = zone.x
        const zy = zone.y
        const zw = zone.width ?? 0
        const zh = zone.height ?? 0
        const iw = Math.min(zw * ITEM_ZONE_FRACTION, ITEM_FOCUS_SPAN_MAX)
        const ih = Math.min(zh * ITEM_ZONE_FRACTION, ITEM_FOCUS_SPAN_MAX)
        const x = Math.min(Math.max(pin.x - iw / 2, zx), zx + zw - iw)
        const y = Math.min(Math.max(pin.y - ih / 2, zy), zy + zh - ih)
        zoomToRect({ x, y, width: iw, height: ih }, true, bottomInset, false, leftInset, itemId)
        return true
      }

      const half = ITEM_FOCUS_SPAN_MAX / 2
      zoomToRect({
        x: Math.max(0, pin.x - half),
        y: Math.max(0, pin.y - half),
        width: ITEM_FOCUS_SPAN_MAX,
        height: ITEM_FOCUS_SPAN_MAX,
      }, true, bottomInset, false, leftInset, itemId)
      return true
    },
    [zoomToRect],
  )

  const overviewRect = useCallback((tags: LocationTag[]) => {
    const zones = tags.filter(
      (t) => t.target_type === 'location' && (t.width ?? 0) > 0 && (t.height ?? 0) > 0 && !hiddenOverviewZoneIds.has(t.target_id),
    )
    if (zones.length === 0) return null
    const minX = Math.min(...zones.map((t) => t.x))
    const minY = Math.min(...zones.map((t) => t.y))
    const maxX = Math.max(...zones.map((t) => t.x + (t.width ?? 0)))
    const maxY = Math.max(...zones.map((t) => t.y + (t.height ?? 0)))
    const margin = 0.04
    return { x: Math.max(0, minX - margin), y: Math.max(0, minY - margin), width: maxX - minX + margin * 2, height: maxY - minY + margin * 2 }
  }, [hiddenOverviewZoneIds])

  const frameOverview = useCallback((smooth: boolean) => {
    const rect = overviewRect(allWorldTags.filter((t) => t.location_id === rootLocationId))
    if (rect) {
      zoomToRect(rect, smooth)
    } else if (!isEditingRef.current && isoRef.current) {
      void isoRef.current.frame({ x: 0, y: 0, width: 1, height: 1 }, { smooth })
    } else {
      setCanvasScale(1)
      requestAnimationFrame(() => {
        const el = scrollRef.current
        if (!el) return
        const vw = el.clientWidth
        const vh = el.clientHeight
        el.scrollTo({
          left: vw / 2 + (el.scrollWidth - 2 * vw) / 2,
          top: vh / 2 + (el.scrollHeight - 2 * vh) / 2,
          behavior: smooth ? 'smooth' : 'auto',
        })
      })
    }
  }, [allWorldTags, rootLocationId, zoomToRect, overviewRect])

  const didInitialFitRef = useRef(false)
  useEffect(() => {
    if (didInitialFitRef.current || !rootLocationId || !tagIndex) return
    didInitialFitRef.current = true
    frameOverview(false)
  }, [rootLocationId, tagIndex, frameOverview])

  const zoomViaLCA = useCallback(
    (fromId: string, toId: string, toTag: LocationTag, center = false) => {
      if (!tagIndex || !rootLocationId) {
        zoomToTag(toTag, center)
        return
      }

      const lca = findLCA(tagIndex, fromId, toId)
      if (!lca || lca === fromId || lca === toId) {
        zoomToTag(toTag, center)
        return
      }

      const lcaTag = allWorldTags.find((t) => t.target_id === lca)
      if (!lcaTag) {
        zoomToTag(toTag, center)
        return
      }

      if (!isEditingRef.current && isoRef.current) {
        const iso = isoRef.current
        lcaCleanupRef.current?.()
        let cancelled = false
        lcaCleanupRef.current = () => { cancelled = true }
        const leftInset = readLeftInset(scrollRef.current)
        const toRect = { x: toTag.x, y: toTag.y, width: toTag.width ?? 0, height: toTag.height ?? 0 }
        store.setTransitionState('zooming-out')
        void iso
          .frame({ x: lcaTag.x, y: lcaTag.y, width: lcaTag.width ?? 0, height: lcaTag.height ?? 0 }, { targetId: lcaTag.target_id, leftInset })
          .then((done) => {
            if (cancelled) return
            if (!done) { store.setTransitionState('idle'); return }
            store.setTransitionState('zooming-in')
            return iso.frame(toRect, { targetId: toTag.target_id, leftInset }).then(() => {
              if (cancelled) return
              lcaCleanupRef.current = null
              store.setTransitionState('idle')
            })
          })
        return
      }

      const container = scrollRef.current
      lcaCleanupRef.current?.()

      if (!container) {
        zoomToTag(lcaTag)
        zoomToTag(toTag, center)
        return
      }

      store.setTransitionState('zooming-out')
      zoomToTag(lcaTag)

      const onZoomOutEnd = () => {
        container.removeEventListener('scrollend', onZoomOutEnd)
        store.setTransitionState('zooming-in')
        zoomToTag(toTag, center)

        const onZoomInEnd = () => {
          container.removeEventListener('scrollend', onZoomInEnd)
          lcaCleanupRef.current = null
          store.setTransitionState('idle')
        }
        container.addEventListener('scrollend', onZoomInEnd, { once: true })
        lcaCleanupRef.current = () => {
          container.removeEventListener('scrollend', onZoomInEnd)
        }
      }
      container.addEventListener('scrollend', onZoomOutEnd, { once: true })
      lcaCleanupRef.current = () => {
        container.removeEventListener('scrollend', onZoomOutEnd)
      }
    },
    [tagIndex, rootLocationId, allWorldTags, zoomToTag, store],
  )

  const handleZoneTap = useCallback(
    (targetId: string) => {
      if (targetId === store.selectedZoneId) {
        if (!stepOutRef.current()) store.selectZone(null)
        return
      }

      const tappedLoc = locationsRef.current.find((l) => l.id === targetId)
      if (tappedLoc?.kind === 'level' && tappedLoc.parent_id === explodeContainerIdRef.current) {
        store.setActiveLevel(tappedLoc.parent_id, targetId)
        store.selectZone(targetId)
        return
      }

      const prevId = store.selectedZoneId
      store.selectZone(targetId)

      const baseTag =
        allWorldTags.find((t) => t.target_id === targetId) ??
        childZoneAutoTagsRef.current.find((t) => t.target_id === targetId)
      if (!baseTag) return
      const tag = expandTagForFan(baseTag)
      const isFan = tag !== baseTag

      if (prevId && prevId !== targetId) {
        zoomViaLCA(prevId, targetId, tag, isFan)
      } else {
        zoomToTag(tag, isFan)
      }
    },
    [store, allWorldTags, zoomToTag, zoomViaLCA, expandTagForFan],
  )

  const handleItemTap = useCallback(
    (item: LocalPropertyItem) => {
      setFocusedItemId(item.id)
      focusItemPin(item.id)
      onSelectItem?.(item)
    },
    [focusItemPin, onSelectItem],
  )

  const handleIsoBackgroundTap = useCallback(() => {
    if (!store.selectedZoneId) return
    if (!stepOutRef.current()) store.selectZone(null)
  }, [store])

  const handleResetZoom = useCallback(() => {
    store.selectZone(null)
    frameOverview(true)
  }, [store, frameOverview])

  const reFitRef = useRef<() => void>(() => {})
  reFitRef.current = () => {
    if (isPinchingRef.current) return
    const focusedItem = focusedItemIdRef.current
    if (focusedItem && focusItemPin(focusedItem)) return
    const pendingItem = pendingFocusItemRef.current
    if (pendingItem) { focusItemPin(pendingItem); return }
    const sel = store.selectedZoneId
    const selTag = sel
      ? (allWorldTagsRef.current.find((tg) => tg.target_id === sel)
          ?? childZoneAutoTagsRef.current.find((tg) => tg.target_id === sel))
      : null
    if (selTag) {
      const framed = expandTagForFan(selTag)
      zoomToTag(framed, framed !== selTag)
    }
    else if (!sel) frameOverview(false)
  }
  useEffect(() => {
    if (vpSize.w === 0 || vpSize.h === 0) return
    if (!didInitialFitRef.current) return
    if (isPinchingRef.current) return
    const t = setTimeout(() => reFitRef.current(), 160)
    return () => clearTimeout(t)
  }, [vpSize.w, vpSize.h])

  const pendingNavRef = useRef<string | null>(null)
  const pendingFocusItemRef = useRef<string | null>(null)

  const executeNavigation = useCallback((targetId: string, skipZoom = false) => {
    const tag =
      allWorldTags.find((t) => t.target_id === targetId) ??
      childZoneAutoTagsRef.current.find((t) => t.target_id === targetId)
    if (!tag) return false

    const prevId = store.selectedZoneId
    store.selectZone(targetId)
    if (skipZoom) return true

    const framed = expandTagForFan(tag)
    const isFan = framed !== tag
    if (prevId && prevId !== targetId) zoomViaLCA(prevId, targetId, framed, isFan)
    else zoomToTag(framed, isFan)

    return true
  }, [allWorldTags, store, zoomViaLCA, zoomToTag, expandTagForFan])

  const stepOutRef = useRef<() => boolean>(() => false)
  stepOutRef.current = () => {
    const sel = store.selectedZoneId
    if (!sel || !explodeContainerIdRef.current) return false
    const parent = locationsRef.current.find((l) => l.id === sel)?.parent_id ?? null
    if (!parent || parent === rootLocationId) {
      handleResetZoom()
      return true
    }
    executeNavigation(parent)
    return true
  }

  const activateAncestorFloors = useCallback((zoneId: string) => {
    const locs = locationsRef.current
    let cur: string | null = zoneId
    let guard = 0
    while (cur && guard++ < 64) {
      const loc = locs.find((l) => l.id === cur)
      if (!loc) break
      if (loc.kind === 'level' && loc.parent_id && store.activeLevelByContainer[loc.parent_id] !== loc.id) {
        store.setActiveLevel(loc.parent_id, loc.id)
      }
      cur = loc.parent_id ?? null
    }
  }, [store])

  const focusItemExternal = useCallback((itemId: string) => {
    const item = itemsRef.current.find((i) => i.id === itemId)
    const zoneId = item?.location_id ?? null
    if (zoneId && zoneId === store.selectedZoneId && focusItemPin(itemId)) {
      setFocusedItemId(itemId)
      return
    }
    pendingFocusItemRef.current = itemId
    if (zoneId && zoneId !== store.selectedZoneId) {
      activateAncestorFloors(zoneId)
      if (!executeNavigation(zoneId, true)) store.selectZone(zoneId)
    }
  }, [store, focusItemPin, executeNavigation, activateAncestorFloors])

  const handleAddFloor = useCallback(async (containerId: string) => {
    const ord = nextFloorOrdinal(getLevels(locationsRef.current, containerId))
    const container = locationsRef.current.find((l) => l.id === containerId)
    const name = container ? `${container.name} · Floor ${ord}` : `Floor ${ord}`
    const created = await store.addLevel(containerId, name, ord)
    if (!created) return
    store.setActiveLevel(containerId, created.id)
    store.selectZone(created.id)
    pendingNavRef.current = created.id
  }, [store])

  const startDrawZoneRef = useRef<(parentId: string | null) => void>(() => {})

  useImperativeHandle(ref, () => ({
    navigateToZone(targetId: string) {
      if (!executeNavigation(targetId)) {
        pendingNavRef.current = targetId
        store.selectZone(targetId)
      } else {
        pendingNavRef.current = null
      }
    },
    focusItem(itemId: string) {
      focusItemExternal(itemId)
    },
    resetZoom() {
      handleResetZoom()
    },
    clearSelection() {
      store.selectZone(null)
    },
    addFloorTo(containerId: string) {
      void handleAddFloor(containerId)
    },
    startDrawZone(parentId: string | null) {
      startDrawZoneRef.current(parentId)
    },
  }), [executeNavigation, focusItemExternal, store, handleResetZoom, handleAddFloor])

  const onSelectZoneRef = useRef(onSelectZone)
  onSelectZoneRef.current = onSelectZone
  const onZoneDrawnRef = useRef(onZoneDrawn)
  onZoneDrawnRef.current = onZoneDrawn
  const onDrawingChangeRef = useRef(onDrawingChange)
  onDrawingChangeRef.current = onDrawingChange
  useEffect(() => {
    onSelectZoneRef.current?.(store.selectedZoneId)
  }, [store.selectedZoneId])

  useEffect(() => {
    setFocusedItemId(null)
  }, [store.selectedZoneId])

  useEffect(() => {
    const pendingItem = pendingFocusItemRef.current
    if (!pendingItem) return
    if (focusItemPin(pendingItem)) {
      setFocusedItemId(pendingItem)
      pendingFocusItemRef.current = null
    }
  }, [visibleTagsWithPins, focusItemPin])

  const openItemId = selectedItem?.id ?? null
  useEffect(() => {
    if (openItemId) return
    if (!focusedItemIdRef.current && !pendingFocusItemRef.current) return
    setFocusedItemId(null)
    focusedItemIdRef.current = null
    pendingFocusItemRef.current = null
    reFitRef.current()
  }, [openItemId])

  useEffect(() => {
    if (!pendingNavRef.current || !tagIndex) return
    if (executeNavigation(pendingNavRef.current)) {
      pendingNavRef.current = null
    } else {
      logger.warn('Deferred nav target not found in tags:', pendingNavRef.current)
      pendingNavRef.current = null
    }
  }, [allWorldTags, executeNavigation, tagIndex])

  const handleEnterEdit = useCallback(async (startDrawing = false) => {
    if (!rootLocationId) return
    const canvasId = store.selectedZoneId || rootLocationId
    const allTags = await fetchLocationTags(canvasId)

    const zoneTags = allTags.filter((t) => t.target_type !== 'item')
    setEditCanvasId(canvasId)
    hiddenRootTagsRef.current = []

    if (canvasId !== rootLocationId) {
      const taggedChildIds = new Set(zoneTags.filter((t) => t.target_type === 'location').map((t) => t.target_id))
      const untaggedChildren = locationsRef.current.filter((l) => l.parent_id === canvasId && !taggedChildIds.has(l.id) && l.kind !== 'level')
      const rects = layoutChildZones(untaggedChildren.length)
      const seededZones: LocationTag[] = untaggedChildren.map((loc, i) => ({
        id: crypto.randomUUID(),
        location_id: canvasId,
        target_type: 'location' as const,
        target_id: loc.id,
        x: rects[i].x,
        y: rects[i].y,
        width: rects[i].width,
        height: rects[i].height,
        label: loc.name,
        rects: null,
      }))
      setEditCanvasTags([...zoneTags, ...seededZones])
    } else {
      hiddenRootTagsRef.current = zoneTags.filter((t) => hiddenOverviewZoneIds.has(t.target_id))
      setEditCanvasTags(zoneTags.filter((t) => !hiddenOverviewZoneIds.has(t.target_id)))
    }

    if (canvasId !== rootLocationId) {
      const savedPins = allTags.filter((t) => t.target_type === 'item')
      const taggedIds = new Set(savedPins.map((p) => p.target_id))
      const untaggedItems = itemsRef.current.filter((i) => i.location_id === canvasId && !taggedIds.has(i.id))
      const cols = 3
      const rows = Math.max(1, Math.ceil(untaggedItems.length / cols))
      const autoPins: LocationTag[] = untaggedItems.map((item, idx) => ({
        id: crypto.randomUUID(),
        location_id: canvasId,
        target_type: 'item' as const,
        target_id: item.id,
        x: ((idx % cols) + 0.5) / cols,
        y: (Math.floor(idx / cols) + 0.5) / rows,
        width: null,
        height: null,
        label: item.name,
      }))
      setEditItemPins([...savedPins, ...autoPins])
    } else {
      setEditItemPins([])
    }

    let rootRect = { x: 0, y: 0, width: 1, height: 1 }
    if (canvasId === rootLocationId) {
      const rootTags = zoneTags.filter((t) => !hiddenOverviewZoneIds.has(t.target_id))
      if (rootTags.length > 0) {
        const minX = Math.min(...rootTags.map((t) => t.x))
        const minY = Math.min(...rootTags.map((t) => t.y))
        const maxX = Math.max(...rootTags.map((t) => t.x + (t.width ?? 0)))
        const maxY = Math.max(...rootTags.map((t) => t.y + (t.height ?? 0)))
        rootRect = { x: Math.max(0, minX - 0.04), y: Math.max(0, minY - 0.04), width: maxX - minX + 0.08, height: maxY - minY + 0.08 }
      }
    }

    const begin = (cam: Cam | null) => {
      setIsDrawing(startDrawing)
      setIsResizing(false)
      setIsMoving(false)
      setIsoFlat(true)
      setIsEditing(true)
      isEditingRef.current = true
      const el = scrollRef.current
      if (cam && el && el.clientWidth > 0) {
        handoffCamRef.current = cam
        setCanvasScale((cam.s * WORLD_ASPECT) / el.clientWidth)
        return
      }
      if (canvasId !== rootLocationId) {
        requestAnimationFrame(() => {
          const parentTag = allWorldTagsRef.current.find((t) => t.target_id === canvasId)
          if (parentTag) zoomToTag(parentTag)
        })
      } else {
        zoomToRect(rootRect, false)
      }
    }

    const iso = isoRef.current
    const fromView = !isEditingRef.current && !!iso
    if (!fromView) { begin(null); return }
    const parentTag = canvasId !== rootLocationId ? allWorldTagsRef.current.find((t) => t.target_id === canvasId) : undefined
    const rect = parentTag ? { x: parentTag.x, y: parentTag.y, width: parentTag.width ?? 0, height: parentTag.height ?? 0 } : rootRect
    const handoff = !explodeContainerIdRef.current && (canvasId === rootLocationId || !!parentTag)
    const seq = ++enterSeqRef.current
    setIsoFlat(true)
    await iso.frame(rect, { smooth: true, leftInset: parentTag ? readLeftInset(scrollRef.current) : 0, targetId: parentTag?.target_id ?? null })
    if (seq !== enterSeqRef.current) return
    const cam = handoff ? iso.getCamera() : null
    if (cam) iso.setCamera(cam)
    begin(cam)
  }, [rootLocationId, store.selectedZoneId, allWorldTags, zoomToTag, zoomToRect, hiddenOverviewZoneIds])

  const syncIsoToScroll = useCallback(() => {
    if (!isEditingRef.current || handoffCamRef.current) return
    const el = scrollRef.current
    const iso = isoRef.current
    if (!el || !iso) return
    const vpW = el.clientWidth
    const vpH = el.clientHeight
    const contentW = el.scrollWidth - 2 * vpW
    if (vpW <= 0 || contentW <= 0) return
    const sc = contentW / WORLD_ASPECT
    iso.setCamera({ x: (el.scrollLeft - vpW / 2) / sc, y: (el.scrollTop - vpH / 2) / sc, s: sc })
  }, [])

  useLayoutEffect(() => {
    if (!isEditing) return
    const el = scrollRef.current
    const cam = handoffCamRef.current
    if (cam && el) {
      handoffCamRef.current = null
      const vpW = el.clientWidth
      const vpH = el.clientHeight
      el.scrollLeft = vpW + cam.x * cam.s - vpW / 2
      el.scrollTop = vpH + cam.y * cam.s - vpH / 2
    }
    syncIsoToScroll()
  }, [isEditing, canvasScale, vpSize.w, vpSize.h, syncIsoToScroll])

  const handleExitEdit = useCallback(() => {
    enterSeqRef.current++
    handoffCamRef.current = null
    setIsoFlat(false)
    setIsEditing(false)
    isEditingRef.current = false
    requestAnimationFrame(() => reFitRef.current())
    setIsDrawing(false)
    setIsResizing(false)
    setIsMoving(false)
    setEditCanvasId(null)
    setEditItemPins([])
    setSelectedItemIds(new Set())
    setItemMoveMode(false)
    setNamingState(null)
    setNameInput('')
    if (drawOnce) {
      setDrawOnce(false)
      onDrawingChangeRef.current?.(false)
    }
  }, [drawOnce])

  const handleZoneSelectionChange = useCallback((count: number) => {
    setEditSelectionCount(count)
    if (count > 0) { setSelectedItemIds(new Set()); setItemMoveMode(false) }
  }, [])

  const handleToggleItemSelect = useCallback((item: LocalPropertyItem) => {
    editRef.current?.clearSelection()
    setItemMoveMode(false)
    setSelectedItemIds((prev) => {
      const next = new Set(prev)
      if (next.has(item.id)) next.delete(item.id)
      else next.add(item.id)
      return next
    })
  }, [])

  const handleDeleteSelectedItems = useCallback(() => {
    const sel = itemsRef.current.filter((i) => selectedItemIds.has(i.id))
    if (sel.length) setPendingItemDelete(sel)
  }, [selectedItemIds])

  const handleConfirmItemDelete = useCallback(async () => {
    const sel = pendingItemDelete
    if (!sel) return
    const ids = new Set(sel.map((i) => i.id))
    for (const it of sel) await store.removeItem(it.id)
    setEditItemPins((prev) => prev.filter((p) => !ids.has(p.target_id)))
    setSelectedItemIds(new Set())
    setItemMoveMode(false)
    setPendingItemDelete(null)
  }, [pendingItemDelete, store])

  const handleMergeSelectedItems = useCallback(async () => {
    const sel = itemsRef.current.filter((i) => selectedItemIds.has(i.id))
    if (sel.length !== 2) return
    const [target, source] = sel
    await store.mergeItems(source.id, target.id)
    setEditItemPins((prev) => prev.filter((p) => p.target_id !== source.id))
    setSelectedItemIds(new Set())
    setItemMoveMode(false)
  }, [selectedItemIds, store])

  useEffect(() => { setSelectedItemIds(new Set()); setItemMoveMode(false) }, [editCanvasId])

  const handleStartDrawZone = useCallback(async (parentId: string | null) => {
    if (!rootLocationId) return
    const canvasId = parentId ?? rootLocationId
    store.selectZone(parentId)
    const allTags = await fetchLocationTags(canvasId)
    setEditCanvasId(canvasId)
    hiddenRootTagsRef.current = []
    setEditCanvasTags(allTags.filter((t) => t.target_type !== 'item' && !hiddenOverviewZoneIds.has(t.target_id)))
    setEditItemPins([])
    setNamingState(null)
    setDrawOnce(true)
    setIsDrawing(true)
    setIsResizing(false)
    setIsMoving(false)
    setIsEditing(true)
    onDrawingChangeRef.current?.(true)
    if (canvasId !== rootLocationId) {
      const parentTag = allWorldTags.find((t) => t.target_id === canvasId)
      if (parentTag) zoomToTag(parentTag)
    }
  }, [rootLocationId, store, allWorldTags, zoomToTag, hiddenOverviewZoneIds])
  startDrawZoneRef.current = handleStartDrawZone

  const handleDrawOnceComplete = useCallback((rect: { x: number; y: number; width: number; height: number }) => {
    const canvasId = editCanvasId
    handleExitEdit()
    if (canvasId) {
      const outRect =
        canvasId === rootLocationId && rectIntersectsReservedBand(rect)
          ? bumpRectAboveReservedBand(rect)
          : rect
      onZoneDrawnRef.current?.(outRect, canvasId)
    }
  }, [editCanvasId, rootLocationId, handleExitEdit])

  const handleExternalNameConfirm = useCallback(() => {
    editRef.current?.confirmName(nameInput)
    setNamingState(null)
    setNameInput('')
  }, [nameInput])

  const handleExternalNameCancel = useCallback(() => {
    editRef.current?.cancelName()
    setNamingState(null)
    setNameInput('')
  }, [])

  useEffect(() => {
    if (namingState) {
      setNameInput(namingState.existingLabel)
      setTimeout(() => nameInputRef.current?.focus(), 50)
    }
  }, [namingState])

  const tagIndexRef = useRef(tagIndex)
  tagIndexRef.current = tagIndex

  const handleEditSave = useCallback(
    async (
      newTags: (Omit<LocationTag, 'id'> & { id?: string })[],
      lineage: (string[] | null)[],
    ) => {
      const canvasId = editCanvasId || rootLocationId
      if (!canvasId) return

      const parentId = canvasId !== rootLocationId ? canvasId : null

      const existingIds = new Set(locationsRef.current.map((l) => l.id))
      existingIds.add(rootLocationId!)

      const resolvedTags = [...newTags]
      for (let i = 0; i < resolvedTags.length; i++) {
        const tag = resolvedTags[i]
        if (tag.target_type === 'location' && !existingIds.has(tag.target_id)) {
          const result = await onCreateLocation({
            clinic_id: clinicId,
            parent_id: parentId,
            name: tag.label,
            photo_data: null,
            holder_user_id: null,
            created_by: '',
          })
          if (result?.success && result.location) {
            resolvedTags[i] = { ...tag, target_id: result.location.id }
          }
        }
      }

      const finals = resolvedTags
        .map((t, i) => ({ tag: t, from: lineage[i] ?? [] }))
        .filter((f) => f.tag.target_type === 'location' && (f.tag.width ?? 0) > 0 && (f.tag.height ?? 0) > 0)
      const finalIds = new Set(finals.map((f) => f.tag.target_id))
      const oldCanvasTags = tagIndexRef.current?.byCanvas.get(canvasId) ?? []
      const oldById = new Map(
        oldCanvasTags
          .filter((t) => t.target_type === 'location' && (t.width ?? 0) > 0 && (t.height ?? 0) > 0)
          .map((t) => [t.target_id, t]),
      )
      const candidatesOf = new Map<string, typeof finals>()
      for (const f of finals) {
        for (const o of f.from) {
          if (!candidatesOf.has(o)) candidatesOf.set(o, [])
          candidatesOf.get(o)!.push(f)
        }
      }
      const affected = [...candidatesOf.entries()].filter(([o, cands]) =>
        oldById.has(o) && (cands.length > 1 || cands[0].tag.target_id !== o || cands[0].from.length > 1),
      )

      if (affected.length > 0) {
        const contains = (t: { x: number; y: number; width?: number | null; height?: number | null; rects?: LocationTag['rects'] }, px: number, py: number) => {
          const w = t.width ?? 0
          const h = t.height ?? 0
          if (px < t.x || py < t.y || px > t.x + w || py > t.y + h) return false
          if (!t.rects || t.rects.length === 0) return true
          const lx = (px - t.x) / w
          const ly = (py - t.y) / h
          return t.rects.some((r) => lx >= r.x && ly >= r.y && lx <= r.x + r.w && ly <= r.y + r.h)
        }
        const pick = (cands: typeof finals, px: number, py: number) =>
          cands.find((c) => contains(c.tag, px, py)) ??
          [...cands].sort((a, b) => {
            const da = Math.hypot(a.tag.x + (a.tag.width ?? 0) / 2 - px, a.tag.y + (a.tag.height ?? 0) / 2 - py)
            const db = Math.hypot(b.tag.x + (b.tag.width ?? 0) / 2 - px, b.tag.y + (b.tag.height ?? 0) / 2 - py)
            return da - db
          })[0]

        const buckets = new Map<string, (Omit<LocationTag, 'id'> & { id?: string })[]>()
        const reparent = new Map<string, string>()
        const relocate = new Map<string, string>()

        for (const [o, cands] of affected) {
          const old = oldById.get(o)!
          const ow = old.width ?? 0
          const oh = old.height ?? 0
          for (const c of cands) if (!buckets.has(c.tag.target_id)) buckets.set(c.tag.target_id, [])

          const childTags = tagIndexRef.current?.byCanvas.get(o) ?? []
          const tagged = new Set<string>()
          for (const c of childTags) {
            tagged.add(c.target_id)
            const cw = c.width ?? 0
            const ch = c.height ?? 0
            const wx = old.x + c.x * ow
            const wy = old.y + c.y * oh
            const ww = cw * ow
            const wh = ch * oh
            const dest = pick(cands, wx + ww / 2, wy + wh / 2)
            const dw = dest.tag.width ?? 1
            const dh = dest.tag.height ?? 1
            const destId = dest.tag.target_id
            buckets.get(destId)!.push({
              ...(destId === o ? { id: c.id } : {}),
              location_id: destId,
              target_type: c.target_type,
              target_id: c.target_id,
              x: (wx - dest.tag.x) / dw,
              y: (wy - dest.tag.y) / dh,
              width: c.width == null ? c.width : ww / dw,
              height: c.height == null ? c.height : wh / dh,
              label: c.label,
              rects: c.rects ?? null,
            })
            if (destId !== o) {
              if (c.target_type === 'location') reparent.set(c.target_id, destId)
              else relocate.set(c.target_id, destId)
            }
          }

          if (!finalIds.has(o)) {
            const fallback = cands[0].tag.target_id
            for (const loc of locationsRef.current) {
              if (loc.parent_id === o && !tagged.has(loc.id)) reparent.set(loc.id, fallback)
            }
            for (const item of itemsRef.current) {
              if (item.location_id === o && !tagged.has(item.id)) relocate.set(item.id, fallback)
            }
          }
        }

        for (const [locId, parent] of reparent) {
          await store.editLocation(locId, { parent_id: parent })
        }
        if (onEditItem) {
          for (const [itemId, locId] of relocate) {
            await onEditItem(itemId, { location_id: locId })
          }
        }
        const writtenCanvases = new Map<string, LocationTag[]>()
        for (const [destId, tags] of buckets) {
          const res = await upsertLocationTags(destId, tags)
          if (res.success && res.tags) writtenCanvases.set(destId, res.tags)
        }
        for (const [o] of affected) {
          if (finalIds.has(o)) continue
          await upsertLocationTags(o, [])
          writtenCanvases.set(o, [])
          await onDeleteLocation(o)
        }
        if (writtenCanvases.size > 0) {
          setTagIndex((prev) => {
            if (!prev) return prev
            const newByCanvas = new Map(prev.byCanvas)
            for (const [id, tags] of writtenCanvases) newByCanvas.set(id, tags)
            return buildTagIndex(newByCanvas)
          })
        }
      }

      if (canvasId === rootLocationId) {
        for (let i = 0; i < resolvedTags.length; i++) {
          const t = resolvedTags[i]
          if (t.target_type !== 'location') continue
          const h = t.height ?? 0
          if (h <= 0 || !rectIntersectsReservedBand({ y: t.y, height: h })) continue
          const bumped = bumpRectAboveReservedBand({ x: t.x, y: t.y, width: t.width ?? 0, height: h })
          resolvedTags[i] = { ...t, y: bumped.y }
        }
      }

      const savedTags = await upsertLocationTags(canvasId, [...resolvedTags, ...editItemPinsRef.current, ...hiddenRootTagsRef.current])

      if (savedTags.success && savedTags.tags) {
        setTagIndex((prev) => {
          if (!prev) return prev
          const newByCanvas = new Map(prev.byCanvas)
          newByCanvas.set(canvasId, savedTags.tags!)
          return buildTagIndex(newByCanvas)
        })
      }

      handleExitEdit()

      store.bumpTagVersion()
    },
    [editCanvasId, rootLocationId, clinicId, onCreateLocation, onDeleteLocation, onEditItem, handleExitEdit, store],
  )

  const drillUp = useCallback(() => {
    if (!store.selectedZoneId) return

    const currentLoc = locations.find((l) => l.id === store.selectedZoneId)
    const parentId = currentLoc?.parent_id ?? null

    if (parentId) {
      store.selectZone(parentId)
      const parentTag = allWorldTags.find((t) => t.target_id === parentId)
      if (parentTag) zoomToTag(parentTag)
    } else {
      handleResetZoom()
    }
  }, [store, locations, allWorldTags, zoomToTag, handleResetZoom])


  const handlePanStart = useCallback((e: React.PointerEvent) => {
    if (e.button !== 0) return
    if (e.clientX < 20 || e.clientX > window.innerWidth - 20) return
    if (isEditing && isDrawing) return
    if ((e.target as HTMLElement).closest('[data-zoom-controls]')) return
    if (isEditing && (e.target as HTMLElement).closest('[data-zone]')) return
    if (isEditing && (e.target as HTMLElement).closest('[data-item-pin]')) return

    if (isMobile && e.pointerType === 'touch' && !isEditing) return

    const el = scrollRef.current
    if (!el) return

    const zoneEl = (e.target as HTMLElement).closest('[data-zone-target]')
    const zoneId = zoneEl?.getAttribute('data-zone-target') ?? null
    const itemEl = (e.target as HTMLElement).closest('[data-item-target]')
    const itemId = itemEl?.getAttribute('data-item-target') ?? null
    dragRef.current = { startX: e.clientX, startY: e.clientY, scrollX: el.scrollLeft, scrollY: el.scrollTop, zoneId, itemId }

    if (!isMobile && e.pointerType === 'mouse') {
      el.setPointerCapture(e.pointerId)
      el.style.cursor = 'grabbing'
    }
  }, [isEditing, isDrawing, isMobile])

  const handlePanMove = useCallback((e: React.PointerEvent) => {
    if (!dragRef.current) return
    if (!isMobile && e.pointerType === 'mouse') {
      const dx = Math.abs(e.clientX - dragRef.current.startX)
      const dy = Math.abs(e.clientY - dragRef.current.startY)
      if (dx > TAP_THRESHOLD || dy > TAP_THRESHOLD) {
        suppressClickRef.current = true
      }
      const el = scrollRef.current
      if (!el) return
      el.scrollLeft = dragRef.current.scrollX - (e.clientX - dragRef.current.startX)
      el.scrollTop = dragRef.current.scrollY - (e.clientY - dragRef.current.startY)
    }
  }, [isMobile])

  const handlePanEnd = useCallback((e: React.PointerEvent) => {
    const d = dragRef.current
    if (!d) return
    dragRef.current = null

    if (!isMobile && e.pointerType === 'mouse') {
      const el = scrollRef.current
      if (el) {
        try { el.releasePointerCapture(e.pointerId) } catch {}
        el.style.cursor = ''
      }

      if (!isEditing) {
        const dx = Math.abs(e.clientX - d.startX)
        const dy = Math.abs(e.clientY - d.startY)
        if (dx < TAP_THRESHOLD && dy < TAP_THRESHOLD) {
          suppressClickRef.current = true
          if (d.itemId) {
            const it = itemsRef.current.find((i) => i.id === d.itemId)
            if (it) handleItemTap(it)
          } else if (d.zoneId) {
            handleZoneTap(d.zoneId)
          } else if (store.selectedZoneId) {
            if (!stepOutRef.current()) store.selectZone(null)
          }
        }
      }
    }
    setTimeout(() => { suppressClickRef.current = false }, 0)
  }, [isMobile, isEditing, store, handleZoneTap, handleItemTap])

  const handleCanvasClick = useCallback((e: React.MouseEvent) => {
    if (isEditing) return
    if (suppressClickRef.current) return
    if ((e.target as HTMLElement).closest('[data-zone-target]')) return
    if ((e.target as HTMLElement).closest('[data-zoom-controls]')) return
    if (store.selectedZoneId) {
      if (!stepOutRef.current()) store.selectZone(null)
    }
  }, [isEditing, store])

  const contextId = store.selectedZoneId

  const childLocations: LocalPropertyLocation[] = useMemo(() => {
    return locations.filter((l) => (contextId ? l.parent_id === contextId : !l.parent_id))
  }, [locations, contextId])

  const childZoneCards = useMemo(() => {
    return childLocations.map((loc) => {
      const tag = allWorldTags.find((t) => t.target_id === loc.id)
      return { location: loc, tag }
    })
  }, [childLocations, allWorldTags])

  const contextItems: LocalPropertyItem[] = useMemo(() => {
    if (!contextId) return items
    return items.filter((i) => i.location_id === contextId)
  }, [contextId, items])

  const handleConfirmZoneDelete = useCallback(async () => {
    if (!pendingZoneDelete || !clinicId) return
    const targetId = pendingZoneDelete.targetId

    setTagIndex((prev) => {
      if (!prev) return prev
      const newByCanvas = new Map<string, LocationTag[]>()
      for (const [cid, tags] of prev.byCanvas) {
        newByCanvas.set(cid, tags.filter((t) => t.target_id !== targetId))
      }
      return buildTagIndex(newByCanvas)
    })

    if (store.selectedZoneId === targetId) {
      store.selectZone(null)
    }
    setPendingZoneDelete(null)

    await onDeleteLocation(targetId)
    store.bumpTagVersion()
  }, [pendingZoneDelete, clinicId, onDeleteLocation, store])

  const photoMap = usePropertyPhotoMap(locations)

  const photoInputRef = useRef<HTMLInputElement>(null)
  const [photoTargetId, setPhotoTargetId] = useState<string | null>(null)
  const [holderBlockName, setHolderBlockName] = useState<string | null>(null)
  const [inlinePrompt, setInlinePrompt] = useState<{ mode: 'rename'; value: string } | null>(null)
  const inlineInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (inlinePrompt) setTimeout(() => inlineInputRef.current?.focus(), 50)
  }, [inlinePrompt])
  useEffect(() => {
    if (!store.selectedZoneId) { setInlinePrompt(null) }
  }, [store.selectedZoneId])

  const handlePhotoUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !photoTargetId || !onUpdateLocation) return
    try {
      const { resizeImage } = await import('../../Utilities/imageUtils')
      const resized = await resizeImage(file, 800, 0.7)
      const prev = locations.find(l => l.id === photoTargetId)?.photo_ref
      await onUpdateLocation(photoTargetId, await commitPropertyPhoto(resized, 'property_locations', prev))
    } catch {  }
    e.target.value = ''
    setPhotoTargetId(null)
  }, [photoTargetId, onUpdateLocation, locations])

  const triggerPhotoUpload = useCallback((locationId: string) => {
    setPhotoTargetId(locationId)
    photoInputRef.current?.click()
  }, [])

  const isZoomed = canvasScale > 1 / BASE_CANVAS_SCALE

  const handleRenameZoneConfirm = useCallback(async (newName: string) => {
    if (!store.selectedZoneId || !newName.trim() || !onUpdateLocation) return
    const trimmed = newName.trim()

    await onUpdateLocation(store.selectedZoneId, { name: trimmed })

    const tag = allWorldTags.find((t) => t.target_id === store.selectedZoneId)
    if (tag && tagIndex) {
      const parentCanvasTags = tagIndex.byCanvas.get(tag.location_id) ?? []
      const updated = parentCanvasTags.map((t) =>
        t.target_id === store.selectedZoneId ? { ...t, label: trimmed } : t,
      )
      await upsertLocationTags(tag.location_id, updated)
      store.bumpTagVersion()
    }
  }, [store, allWorldTags, tagIndex, onUpdateLocation])

  const handleInlineConfirm = useCallback(async () => {
    if (!inlinePrompt?.value.trim()) return
    const value = inlinePrompt.value.trim()
    setInlinePrompt(null)
    await handleRenameZoneConfirm(value)
  }, [inlinePrompt, handleRenameZoneConfirm])

  const zoomBy = useCallback((factor: number) => {
    if (!isEditingRef.current && isoRef.current) {
      isoRef.current.zoomBy(factor)
      return
    }
    const el = scrollRef.current
    if (!el) return
    const old = canvasScale
    const next = Math.min(Math.max(old * factor, 1 / BASE_CANVAS_SCALE), 100)
    if (next === old) return

    const vpW = el.clientWidth
    const vpH = el.clientHeight
    const oldContentW = el.scrollWidth - 2 * vpW
    const oldContentH = el.scrollHeight - 2 * vpH

    const cx = (el.scrollLeft + vpW / 2 - vpW) / (oldContentW || 1)
    const cy = (el.scrollTop + vpH / 2 - vpH) / (oldContentH || 1)

    flushSync(() => setCanvasScale(next))

    const newContentW = el.scrollWidth - 2 * vpW
    const newContentH = el.scrollHeight - 2 * vpH

    el.scrollLeft = vpW + cx * newContentW - vpW / 2
    el.scrollTop = vpH + cy * newContentH - vpH / 2
    syncIsoToScroll()
  }, [canvasScale, syncIsoToScroll])

  const handleZoomIn = useCallback(() => zoomBy(1.5), [zoomBy])
  const handleZoomOut = useCallback(() => zoomBy(1 / 1.5), [zoomBy])

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return

    const onWheel = (e: WheelEvent) => {
      if (!isEditingRef.current) return
      if (!e.ctrlKey) return
      e.preventDefault()
      const factor = e.deltaY < 0 ? 1.08 : 1 / 1.08
      zoomBy(factor)
    }

    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomBy])

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return

    let lastDist = 0
    let lastCenter = { x: 0, y: 0 }

    const getDistance = (t1: Touch, t2: Touch) =>
      Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY)

    const getCenter = (t1: Touch, t2: Touch) => ({
      x: (t1.clientX + t2.clientX) / 2,
      y: (t1.clientY + t2.clientY) / 2,
    })

    const onTouchStart = (e: TouchEvent) => {
      if (!isEditingRef.current) return
      if (e.touches.length === 2) {
        e.preventDefault()
        isPinchingRef.current = true
        if (pinchEndTimerRef.current) { clearTimeout(pinchEndTimerRef.current); pinchEndTimerRef.current = null }
        lastDist = getDistance(e.touches[0], e.touches[1])
        lastCenter = getCenter(e.touches[0], e.touches[1])
      }
    }

    const onTouchMove = (e: TouchEvent) => {
      if (!isEditingRef.current) return
      if (e.touches.length !== 2) return
      e.preventDefault()

      const dist = getDistance(e.touches[0], e.touches[1])
      const center = getCenter(e.touches[0], e.touches[1])

      if (lastDist > 0) {
        const factor = dist / lastDist
        zoomBy(factor)
      }

      lastDist = dist
      lastCenter = center
    }

    const onTouchEnd = (e: TouchEvent) => {
      lastDist = 0
      if (e.touches.length < 2) {
        if (pinchEndTimerRef.current) clearTimeout(pinchEndTimerRef.current)
        pinchEndTimerRef.current = setTimeout(() => { isPinchingRef.current = false }, 400)
      }
    }

    el.addEventListener('touchstart', onTouchStart, { passive: false })
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    el.addEventListener('touchend', onTouchEnd)

    return () => {
      el.removeEventListener('touchstart', onTouchStart)
      el.removeEventListener('touchmove', onTouchMove)
      el.removeEventListener('touchend', onTouchEnd)
    }
  }, [zoomBy])

  useEffect(() => {
    const el = scrollRef.current
    if (!el || (!isMoving && !isResizing && !itemMoveMode)) return

    const prevent = (e: TouchEvent) => {
      if (e.touches.length >= 2) return
      e.preventDefault()
    }

    el.addEventListener('touchmove', prevent, { passive: false })
    return () => el.removeEventListener('touchmove', prevent)
  }, [isMoving, isResizing, itemMoveMode])

  const contentW = vpSize.w * canvasScale
  const contentH = contentW / WORLD_ASPECT
  const padX = vpSize.w
  const padY = vpSize.h
  const totalW = contentW + padX * 2
  const totalH = contentH + padY * 2

  const hasSelectedPhoto = store.selectedZoneId ? !!(photoMap?.get(store.selectedZoneId)) : false

  const selectedZoneLabel = store.selectedZoneId
    ? allWorldTags.find((t) => t.target_id === store.selectedZoneId)?.label
      ?? locations.find((l) => l.id === store.selectedZoneId)?.name
      ?? 'Canvas'
    : 'All Items'

  const itemSel = selectedItemIds.size
  const zoneSel = itemSel === 0 ? editSelectionCount : 0
  const selectedItemsList = itemSel > 0 ? items.filter((i) => selectedItemIds.has(i.id)) : []
  const canMergeItems =
    selectedItemsList.length === 2 &&
    selectedItemsList.every((i) => !i.is_serialized) &&
    selectedItemsList[0].name.toLowerCase() === selectedItemsList[1].name.toLowerCase() &&
    (selectedItemsList[0].nsn ?? null) === (selectedItemsList[1].nsn ?? null)

  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 min-h-[200px] relative">
        <PropertyIsoView
          ref={isoRef}
          tags={renderTags}
          locations={locations}
          items={items}
          issues={itemIssues}
          rootLocationId={rootLocationId}
          selectedZoneId={isEditing ? (parentBounds ? editCanvasId : null) : store.selectedZoneId}
          focusedItemId={isEditing ? null : focusedItemId}
          explodeContainerId={isEditing ? null : explodeContainerId}
          activeFloorId={isEditing ? null : activeFloorId}
          photoMap={photoMap}
          traceOn={traceOn}
          traceAnchorRef={traceBtnRef}
          onZoneTap={handleZoneTap}
          onItemTap={handleItemTap}
          onSelectFloor={handleSelectFloor}
          onBackgroundTap={handleIsoBackgroundTap}
          onScaleChange={isEditing ? undefined : setCanvasScale}
          visibleBeforeFrame={didInitialFitRef.current}
          flat={isoFlat}
          editing={isEditing}
          editCanvasId={editCanvasId}
        />
        <div
          ref={scrollRef}
          className={`absolute inset-0 isolate ${isEditing ? 'overflow-auto' : 'overflow-hidden pointer-events-none'} ${isEditing ? (isDrawing ? 'cursor-crosshair' : isResizing ? 'cursor-nwse-resize' : isMoving ? 'cursor-move' : 'cursor-default') : 'cursor-default'}`}
          style={{ touchAction: (isDrawing || isMoving || isResizing || itemMoveMode) ? 'none' : 'pan-x pan-y', scrollbarWidth: 'none' }}
          onScroll={isEditing ? syncIsoToScroll : undefined}
          onPointerDown={isEditing ? handlePanStart : undefined}
          onPointerMove={isEditing ? handlePanMove : undefined}
          onPointerUp={isEditing ? handlePanEnd : undefined}
          onPointerCancel={isEditing ? handlePanEnd : undefined}
          onClick={isEditing ? handleCanvasClick : undefined}
        >
          {isEditing && parentBounds ? (
            <div className="relative" style={{ width: totalW, height: totalH }}>
              <div className="absolute" style={{ left: padX, top: padY, width: contentW, height: contentH }}>
                <div className="relative w-full h-full">
                  <div
                    className={`absolute z-10 ${parentBounds.rects && parentBounds.rects.length > 0 ? '' : 'overflow-hidden'}`}
                    style={{
                      left: `${parentBounds.x * 100}%`,
                      top: `${parentBounds.y * 100}%`,
                      width: `${(parentBounds.width ?? 0) * 100}%`,
                      height: `${(parentBounds.height ?? 0) * 100}%`,
                    }}
                  >
                    <CanvasEditOverlay
                      tags={editCanvasTags}
                      canvasId={editCanvasId!}
                      drawMode={isDrawing}
                      resizeMode={isResizing}
                      moveMode={isMoving}
                      scale={1}
                      editRef={editRef}
                      onSave={handleEditSave}
                      onCancel={handleExitEdit}
                      onDeleteZone={(targetId, label) => setPendingZoneDelete({ targetId, label })}
                      onSelectionChange={handleZoneSelectionChange}
                      photoMap={photoMap}
                      externalNamePrompt
                      onNamingChange={setNamingState}
                      onDrawComplete={handleDrawOnceComplete}
                    />
                    {parentBounds.rects && parentBounds.rects.length > 0 && (
                      <svg className="absolute inset-0 w-full h-full pointer-events-none z-10" viewBox="0 0 1 1" preserveAspectRatio="none">
                        <defs>
                          <mask id="nested-edit-composite-mask">
                            <rect x="0" y="0" width="1" height="1" fill="white" />
                            {parentBounds.rects.map((r, i) => (
                              <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} fill="black" />
                            ))}
                          </mask>
                        </defs>
                        <rect x="0" y="0" width="1" height="1" mask="url(#nested-edit-composite-mask)" className="fill-themewhite/80" />
                      </svg>
                    )}
                  </div>
                  {editItemPins.length > 0 && (
                    <div
                      ref={editZoneOverlayRef}
                      className="absolute z-20 pointer-events-none"
                      style={{
                        left: `${parentBounds.x * 100}%`,
                        top: `${parentBounds.y * 100}%`,
                        width: `${(parentBounds.width ?? 0) * 100}%`,
                        height: `${(parentBounds.height ?? 0) * 100}%`,
                      }}
                    >
                      {editItemPins.map((pin) => {
                        const item = itemsRef.current.find((i) => i.id === pin.target_id)
                        if (!item) return null
                        return (
                          <EditItemPin
                            key={pin.target_id}
                            pin={pin}
                            item={item}
                            issue={itemIssues.get(item.id)}
                            containerRef={editZoneOverlayRef}
                            selected={selectedItemIds.has(pin.target_id)}
                            draggable={itemMoveMode && selectedItemIds.size === 1 && selectedItemIds.has(pin.target_id)}
                            onMove={(targetId, newX, newY) =>
                              setEditItemPins((prev) =>
                                prev.map((p) => (p.target_id === targetId ? { ...p, x: newX, y: newY } : p)),
                              )
                            }
                            onToggleSelect={handleToggleItemSelect}
                          />
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : isEditing ? (
            <div className="relative" style={{ width: totalW, height: totalH }}>
              <div className="absolute" style={{ left: padX, top: padY, width: contentW, height: contentH }}>
                <CanvasEditOverlay
                  tags={editCanvasTags}
                  canvasId={editCanvasId || rootLocationId!}
                  drawMode={isDrawing}
                  resizeMode={isResizing}
                  moveMode={isMoving}
                  scale={1}
                  editRef={editRef}
                  onSave={handleEditSave}
                  onCancel={handleExitEdit}
                  onDeleteZone={(targetId, label) => setPendingZoneDelete({ targetId, label })}
                  onSelectionChange={handleZoneSelectionChange}
                  photoMap={photoMap}
                  externalNamePrompt
                  onNamingChange={setNamingState}
                  onDrawComplete={handleDrawOnceComplete}
                />
              </div>
            </div>
          ) : (
            <>
              <div className="absolute inset-0 pointer-events-none">
                {(!rootLocationId || !tagIndex) && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <p className="text-[10pt] text-tertiary">Loading canvas...</p>
                  </div>
                )}
                {rootLocationId && tagIndex && canvasTags.length === 0 && (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <button
                      onClick={() => handleEnterEdit()}
                      className="pointer-events-auto text-center space-y-1 active:scale-95 transition-all"
                    >
                      <p className="text-[10pt] text-tertiary">No zones yet</p>
                      <p className="text-[9pt] text-themeblue2">Tap to draw zones</p>
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {!isEditing && (
          <div className="absolute bottom-0 inset-x-0 z-10 h-24 pointer-events-none">
            <GlassBand edge="bottom" className="inset-0" />
          </div>
        )}

        {!isEditing && (
          <div
            ref={zoomLiftRef}
            data-zoom-controls
            className="absolute bottom-3 left-3 z-30 flex flex-col gap-1.5 pb-[max(0rem,var(--sab,0px))] transition-transform duration-300 ease-out"
            style={{ transform: SHEET_LIFT_TRANSFORM('--property-sheet-h') }}
          >
            {itemIssues.size > 0 && (
              <button
                ref={traceBtnRef}
                onClick={() => setTraceOn((v) => !v)}
                className={`${CTRL_BTN} relative ${traceOn ? 'text-themeredred ring-1 ring-themeredred/60' : ''}`}
                aria-label="Trace open issues"
                aria-pressed={traceOn}
                title="Trace open issues"
              >
                <Activity size={16} />
                <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-themeredred text-white text-[9px] font-bold leading-4 text-center">
                  {itemIssues.size}
                </span>
              </button>
            )}
            <button onClick={handleZoomIn} className={CTRL_BTN} aria-label="Zoom in" title="Zoom in">
              <Plus size={16} />
            </button>
            {isZoomed && (
              <button onClick={handleZoomOut} className={CTRL_BTN} aria-label="Zoom out" title="Zoom out">
                <Minus size={16} />
              </button>
            )}
          </div>
        )}

        {!isEditing && (
          <button
            onClick={() => handleEnterEdit()}
            className={`absolute right-3 z-20 ${CTRL_BTN} ${isMobile ? 'top-[calc(var(--drawer-header-h,3.5rem)+0.75rem)]' : 'top-3'}`}
            title="Edit layout"
            aria-label="Edit layout"
          >
            <Pencil size={16} />
          </button>
        )}

        {isEditing && (
          <div className={`absolute right-3 z-20 flex flex-col items-end ${isMobile ? 'top-[calc(var(--drawer-header-h,3.5rem)+0.75rem)]' : 'top-3'}`}>
            <div className="rounded-full border border-tertiary/20 bg-themewhite p-0.5 flex items-center shadow-sm">
              <button
                onClick={() => { setIsDrawing((d) => !d); setIsResizing(false); setIsMoving(false) }}
                className={`w-10 h-10 shrink-0 rounded-full flex items-center justify-center active:scale-95 transition-all ${isDrawing ? 'bg-themeblue3 text-white' : 'text-tertiary hover:text-primary'}`}
                title="Draw zone"
              >
                <PenTool size={15} />
              </button>
              {zoneSel === 1 && (
                <button
                  onClick={() => { setIsMoving((m) => !m); setIsDrawing(false); setIsResizing(false) }}
                  className={`w-10 h-10 shrink-0 rounded-full flex items-center justify-center active:scale-95 transition-all ${isMoving ? 'bg-themegreen text-white' : 'text-tertiary hover:text-primary'}`}
                  title="Move"
                >
                  <Move size={15} />
                </button>
              )}
              {zoneSel === 1 && (
                <button
                  onClick={() => { setIsResizing((r) => !r); setIsDrawing(false); setIsMoving(false) }}
                  className={`w-10 h-10 shrink-0 rounded-full flex items-center justify-center active:scale-95 transition-all ${isResizing ? 'bg-themeyellow text-white' : 'text-tertiary hover:text-primary'}`}
                  title="Resize"
                >
                  <Maximize2 size={15} />
                </button>
              )}
              {zoneSel >= 1 && <div className="h-5 w-px shrink-0 bg-tertiary/15" />}
              {zoneSel >= 1 && (
                <button
                  onClick={() => editRef.current?.deleteSelected()}
                  className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-tertiary hover:text-themeredred active:scale-95 transition-all"
                  title="Delete"
                >
                  <Trash2 size={15} />
                </button>
              )}
              {zoneSel >= 1 && <div className="h-5 w-px shrink-0 bg-tertiary/15" />}
              {zoneSel === 1 && (
                <button
                  onClick={() => editRef.current?.duplicate()}
                  className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-tertiary hover:text-primary active:scale-95 transition-all"
                  title="Duplicate"
                >
                  <Copy size={15} />
                </button>
              )}
              {zoneSel === 1 && (
                <button
                  onClick={() => editRef.current?.split()}
                  className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-tertiary hover:text-primary active:scale-95 transition-all"
                  title="Split"
                >
                  <Scissors size={15} />
                </button>
              )}
              {zoneSel >= 2 && (
                <button
                  onClick={() => editRef.current?.merge()}
                  className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-tertiary hover:text-primary active:scale-95 transition-all"
                  title="Merge"
                >
                  <Merge size={15} />
                </button>
              )}
              {itemSel >= 1 && <div className="h-5 w-px shrink-0 bg-tertiary/15" />}
              {itemSel === 1 && (
                <button
                  onClick={() => setItemMoveMode((m) => !m)}
                  className={`w-10 h-10 shrink-0 rounded-full flex items-center justify-center active:scale-95 transition-all ${itemMoveMode ? 'bg-themegreen text-white' : 'text-tertiary hover:text-primary'}`}
                  title="Move"
                >
                  <Move size={15} />
                </button>
              )}
              {itemSel >= 1 && (
                <button
                  onClick={handleDeleteSelectedItems}
                  className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-tertiary hover:text-themeredred active:scale-95 transition-all"
                  title="Delete"
                >
                  <Trash2 size={15} />
                </button>
              )}
              {canMergeItems && (
                <button
                  onClick={handleMergeSelectedItems}
                  className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-tertiary hover:text-primary active:scale-95 transition-all"
                  title="Merge"
                >
                  <Merge size={15} />
                </button>
              )}
              <div className="h-5 w-px shrink-0 bg-tertiary/15" />
              <button
                onClick={handleExitEdit}
                className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-tertiary hover:text-themeredred active:scale-95 transition-all"
                title="Cancel"
              >
                <X size={15} />
              </button>
              <button
                onClick={() => editRef.current?.save()}
                className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center bg-themeblue3 text-white active:scale-95 transition-all"
                title="Save"
              >
                <Check size={18} />
              </button>
            </div>

            {drawOnce && !namingState && (
              <div className="mt-1.5 px-4 py-2 rounded-full bg-themewhite2 border border-themeblue3/20 shadow-sm text-[9pt] font-medium text-themeblue2">
                Draw the new zone
              </div>
            )}

            {namingState && (
              <div className="mt-1.5 flex items-center gap-2 w-[calc(100vw-2rem)] max-w-xs">
                <input
                  ref={nameInputRef}
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleExternalNameConfirm()
                    if (e.key === 'Escape') handleExternalNameCancel()
                  }}
                  placeholder={namingState.existingLabel ? 'Rename zone' : 'Name this zone'}
                  className="flex-1 min-w-0 rounded-full py-2.5 px-4 border border-themeblue1/30 shadow-xs bg-themewhite2 focus:outline-none text-base text-primary placeholder:text-tertiary transition-all duration-300"
                />
                <button
                  onClick={handleExternalNameCancel}
                  className="shrink-0 w-11 h-11 rounded-full flex items-center justify-center bg-themewhite2 border border-themeblue3/10 text-tertiary hover:text-primary active:scale-95 transition-all duration-300"
                >
                  <X size={20} />
                </button>
                <button
                  onClick={handleExternalNameConfirm}
                  disabled={!nameInput.trim()}
                  className="shrink-0 w-11 h-11 rounded-full flex items-center justify-center bg-themeblue3 text-white border border-themeblue1/30 disabled:opacity-30 active:scale-95 transition-all duration-300"
                >
                  <Check size={20} />
                </button>
              </div>
            )}
          </div>
        )}

        {store.selectedZoneId && !onSelectZone && (!isEditing || !!inlinePrompt) && (
          <div className="absolute top-[72px] right-3 z-40 w-52 max-h-[60%] flex flex-col rounded-xl border border-tertiary/15 bg-themewhite shadow-md overflow-hidden">
            <div className="shrink-0 flex items-center gap-1 px-3 py-2 bg-themewhite3/50 border-b border-primary/10">
              {inlinePrompt ? (
                <>
                  <input
                    ref={inlineInputRef}
                    type="text"
                    value={inlinePrompt.value}
                    onChange={(e) => setInlinePrompt((p) => p ? { ...p, value: e.target.value } : p)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleInlineConfirm()
                      if (e.key === 'Escape') setInlinePrompt(null)
                    }}
                    onBlur={handleInlineConfirm}
                    className="flex-1 min-w-0 text-[9pt] font-medium text-primary bg-transparent border-b border-themeblue3/50 focus:outline-none"
                  />
                  <button
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setInlinePrompt(null)}
                    className="shrink-0 w-5 h-5 rounded-full flex items-center justify-center text-tertiary active:scale-95 transition-all"
                  >
                    <X size={11} />
                  </button>
                  <button
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={handleInlineConfirm}
                    disabled={!inlinePrompt.value.trim()}
                    className="shrink-0 w-5 h-5 rounded-full flex items-center justify-center text-themeblue2 active:scale-95 transition-all disabled:opacity-30"
                  >
                    <Check size={11} />
                  </button>
                </>
              ) : (
                <>
                  {locations.find((l) => l.id === store.selectedZoneId)?.parent_id && (
                    <button
                      onClick={drillUp}
                      className="shrink-0 w-5 h-5 rounded-full flex items-center justify-center text-tertiary hover:text-primary active:scale-95 transition-all"
                      aria-label="Back to parent zone"
                    >
                      <ChevronLeft size={12} />
                    </button>
                  )}
                  <span
                    className="text-[9pt] font-medium text-primary truncate flex-1 cursor-text"
                    onClick={() => setInlinePrompt({ mode: 'rename', value: selectedZoneLabel ?? '' })}
                  >
                    {selectedZoneLabel}
                  </span>
                  <button
                    onClick={() => store.selectZone(null)}
                    className="shrink-0 w-5 h-5 rounded-full flex items-center justify-center text-tertiary hover:text-primary active:scale-95 transition-all"
                  >
                    <X size={11} />
                  </button>
                </>
              )}
            </div>
            <div className="flex-1 overflow-y-auto">
              {childZoneCards.length === 0 && contextItems.length === 0 ? (
                <p className="text-[9pt] text-tertiary text-center py-4 px-3">Nothing here yet</p>
              ) : (
                <>
                  {childZoneCards.map(({ location, tag }) => {
                    const itemCount = items.filter((i) => i.location_id === location.id).length
                    return (
                      <button
                        key={location.id}
                        onClick={() => tag ? handleZoneTap(location.id) : store.selectZone(location.id)}
                        className="w-full flex items-center gap-2 px-3 py-2.5 hover:bg-themeblue3/5 active:bg-themeblue3/10 transition-colors border-b border-primary/5 last:border-b-0"
                      >
                        <div className="w-2 h-2 rounded-sm bg-themeblue3/40 shrink-0" />
                        <span className="text-[9pt] font-medium text-primary truncate flex-1 text-left">{location.name}</span>
                        {itemCount > 0 && <span className="text-[9pt] text-tertiary shrink-0">{itemCount}</span>}
                        <ChevronRight size={12} className="text-tertiary shrink-0" />
                      </button>
                    )
                  })}
                  {childZoneCards.length > 0 && contextItems.length > 0 && (
                    <div className="h-px bg-primary/10 mx-3 my-0.5" />
                  )}
                  {contextItems.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => onSelectItem?.(item)}
                      className="w-full flex items-center gap-2 px-3 py-2.5 hover:bg-tertiary/5 active:bg-tertiary/10 transition-colors border-b border-primary/5 last:border-b-0"
                    >
                      <span className="text-[9pt] text-primary truncate flex-1 text-left">{item.name}</span>
                      <ChevronRight size={12} className="text-tertiary shrink-0" />
                    </button>
                  ))}
                </>
              )}
            </div>

            <div className="shrink-0 border-t border-primary/10">
              <div className="flex items-center justify-around px-3 py-2">
                <ActionButton icon={Plus} label="Add child zone" onClick={() => handleEnterEdit(true)} />
                <ActionButton icon={Camera} label={hasSelectedPhoto ? 'Change photo' : 'Add photo'} onClick={() => triggerPhotoUpload(store.selectedZoneId!)} />
                {onCreateItem && <ActionButton icon={Package} label="New item" onClick={onCreateItem} />}
                {hasSelectedPhoto && <ActionButton icon={X} label="Remove photo" onClick={() => onUpdateLocation?.(store.selectedZoneId!, removePropertyPhoto(locations.find(l => l.id === store.selectedZoneId)?.photo_ref))} />}
                <ActionButton
                  icon={Trash2}
                  label="Delete zone"
                  onClick={() => {
                    if (!store.selectedZoneId) return
                    const loc = locations.find((l) => l.id === store.selectedZoneId)
                    if (loc?.holder_user_id) { setHolderBlockName(loc.name); return }
                    setPendingZoneDelete({ targetId: store.selectedZoneId, label: selectedZoneLabel })
                  }}
                />
              </div>
            </div>
          </div>
        )}

      </div>

      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handlePhotoUpload}
      />

      <ConfirmDialog
        visible={!!pendingZoneDelete}
        title={`Delete "${pendingZoneDelete?.label}"?`}
        subtitle="Permanent. Removes location, children, and zone tags. Items unassigned."
        confirmLabel="Delete"
        variant="danger"
        onConfirm={handleConfirmZoneDelete}
        onCancel={() => setPendingZoneDelete(null)}
      />

      <ConfirmDialog
        visible={!!pendingItemDelete}
        title={
          pendingItemDelete && pendingItemDelete.length === 1
            ? `Delete "${pendingItemDelete[0].name}"? This cannot be undone.`
            : `Delete ${pendingItemDelete?.length ?? 0} items? This cannot be undone.`
        }
        confirmLabel="Delete"
        variant="danger"
        onConfirm={handleConfirmItemDelete}
        onCancel={() => setPendingItemDelete(null)}
      />

      <ConfirmDialog
        visible={!!holderBlockName}
        title="Can't delete this location"
        subtitle={`${holderBlockName} is an active cluster member. Remove them from the cluster to delete their location.`}
        confirmLabel="Got it"
        onConfirm={() => setHolderBlockName(null)}
        onCancel={() => setHolderBlockName(null)}
      />
    </div>
  )
})
