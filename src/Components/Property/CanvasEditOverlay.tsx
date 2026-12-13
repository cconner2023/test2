import { useState, useCallback, useRef, useMemo, useImperativeHandle, memo } from 'react'
import { Move } from 'lucide-react'
import { traceCompositeOutline } from '../../lib/tagIndex'
import { beginPointerDrag } from '../../Utilities/GestureUtils'
import type { LocationTag, ZoneRect } from '../../Types/PropertyTypes'

export interface CanvasEditHandle {
  save: () => void
  split: () => void
  merge: () => void
  duplicate: () => void
  deleteSelected: () => void
  clearSelection: () => void
}

interface CanvasEditOverlayProps {
  tags: LocationTag[]
  canvasId: string
  drawMode: boolean
  scale?: number
  onSave: (tags: (Omit<LocationTag, 'id'> & { id?: string })[], lineage: (string[] | null)[]) => void
  onDeleteZone?: (targetId: string, label: string) => void
  editRef?: React.Ref<CanvasEditHandle>
  onSelectionChange?: (count: number) => void
  photoMap?: Map<string, string>
  onDrawComplete?: (rect: { x: number; y: number; width: number; height: number }) => void
}

type DragAction =
  | { type: 'draw'; startX: number; startY: number; currentX: number; currentY: number }
  | { type: 'move'; tagIdx: number; offsetX: number; offsetY: number }
  | { type: 'resize'; tagIdx: number; handle: ResizeHandle; startRect: { x: number; y: number; w: number; h: number } }

type ResizeHandle = 'nw' | 'ne' | 'sw' | 'se'

interface EditableTag {
  _origId?: string
  target_type: 'location' | 'item'
  target_id: string
  x: number
  y: number
  width: number
  height: number
  label: string
  rects: ZoneRect[] | null
  _from?: string[]
}

const MIN_ZONE_SIZE = 0.03

export const CanvasEditOverlay = memo(function CanvasEditOverlay({
  tags,
  canvasId,
  drawMode,
  scale = 1,
  onSave,
  onDeleteZone,
  editRef,
  onSelectionChange,
  photoMap,
  onDrawComplete,
}: CanvasEditOverlayProps) {
  const [editTags, setEditTags] = useState<EditableTag[]>(() =>
    tags
      .filter((t) => (t.width ?? 0) > 0 && (t.height ?? 0) > 0)
      .map((t) => ({
        _origId: t.id,
        target_type: t.target_type,
        target_id: t.target_id,
        x: t.x,
        y: t.y,
        width: t.width ?? 0.2,
        height: t.height ?? 0.2,
        label: t.label,
        rects: t.rects ?? null,
        _from: t.target_type === 'location' ? [t.target_id] : undefined,
      })),
  )

  const [dragAction, setDragAction] = useState<DragAction | null>(null)
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set())
  const containerRef = useRef<HTMLDivElement>(null)
  const emptyDownRef = useRef<{ x: number; y: number } | null>(null)
  const gripRef = useRef<{ idx: number; x: number; y: number; offsetX: number; offsetY: number } | null>(null)
  const live = useRef({
    move: (_x: number, _y: number) => {},
    up: (_x: number, _y: number) => {},
    zoneUp: (_x: number, _y: number) => {},
  })

  const toNorm = useCallback(
    (clientX: number, clientY: number) => {
      const rect = containerRef.current?.getBoundingClientRect()
      if (!rect) return { nx: 0, ny: 0 }
      return {
        nx: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
        ny: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
      }
    },
    [],
  )

  const handleToggleSelect = useCallback((idx: number) => {
    setSelectedIndices((prev) => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      queueMicrotask(() => onSelectionChange?.(next.size))
      return next
    })
  }, [onSelectionChange])

  const clearSelection = useCallback(() => {
    setSelectedIndices(new Set())
    onSelectionChange?.(0)
  }, [onSelectionChange])

  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0) return
      const target = e.target as HTMLElement
      if (target.closest('[data-zone]') || target.closest('[data-handle]')) return

      if (!drawMode) {
        emptyDownRef.current = { x: e.clientX, y: e.clientY }
      } else {
        const { nx, ny } = toNorm(e.clientX, e.clientY)
        setDragAction({ type: 'draw', startX: nx, startY: ny, currentX: nx, currentY: ny })
      }
      beginPointerDrag(e, {
        onMove: (x, y) => live.current.move(x, y),
        onEnd: (x, y) => live.current.up(x, y),
      })
    },
    [toNorm, drawMode],
  )

  const handlePointerMove = useCallback(
    (clientX: number, clientY: number) => {
      const grip = gripRef.current
      if (grip && !dragAction) {
        if (Math.abs(clientX - grip.x) < 4 && Math.abs(clientY - grip.y) < 4) return
        setDragAction({ type: 'move', tagIdx: grip.idx, offsetX: grip.offsetX, offsetY: grip.offsetY })
        return
      }
      if (!dragAction) return
      const { nx, ny } = toNorm(clientX, clientY)

      if (dragAction.type === 'draw') {
        setDragAction({ ...dragAction, currentX: nx, currentY: ny })
      } else if (dragAction.type === 'move') {
        setEditTags((prev) => {
          const next = [...prev]
          const tag = { ...next[dragAction.tagIdx] }
          tag.x = Math.max(0, Math.min(1 - tag.width, nx - dragAction.offsetX))
          tag.y = Math.max(0, Math.min(1 - tag.height, ny - dragAction.offsetY))
          next[dragAction.tagIdx] = tag
          return next
        })
      } else if (dragAction.type === 'resize') {
        setEditTags((prev) => {
          const next = [...prev]
          const sr = dragAction.startRect
          let { x, y, w, h } = sr

          switch (dragAction.handle) {
            case 'se':
              w = Math.max(MIN_ZONE_SIZE, nx - sr.x)
              h = Math.max(MIN_ZONE_SIZE, ny - sr.y)
              break
            case 'sw':
              w = Math.max(MIN_ZONE_SIZE, sr.x + sr.w - nx)
              h = Math.max(MIN_ZONE_SIZE, ny - sr.y)
              x = Math.min(nx, sr.x + sr.w - MIN_ZONE_SIZE)
              break
            case 'ne':
              w = Math.max(MIN_ZONE_SIZE, nx - sr.x)
              h = Math.max(MIN_ZONE_SIZE, sr.y + sr.h - ny)
              y = Math.min(ny, sr.y + sr.h - MIN_ZONE_SIZE)
              break
            case 'nw':
              w = Math.max(MIN_ZONE_SIZE, sr.x + sr.w - nx)
              h = Math.max(MIN_ZONE_SIZE, sr.y + sr.h - ny)
              x = Math.min(nx, sr.x + sr.w - MIN_ZONE_SIZE)
              y = Math.min(ny, sr.y + sr.h - MIN_ZONE_SIZE)
              break
          }

          x = Math.max(0, x)
          y = Math.max(0, y)
          w = Math.min(w, 1 - x)
          h = Math.min(h, 1 - y)

          next[dragAction.tagIdx] = { ...next[dragAction.tagIdx], x, y, width: w, height: h }
          return next
        })
      }
    },
    [dragAction, toNorm],
  )

  const handlePointerUp = useCallback((clientX: number, clientY: number) => {
    const grip = gripRef.current
    if (grip) {
      gripRef.current = null
      if (!dragAction) {
        handleToggleSelect(grip.idx)
        return
      }
    }

    const ed = emptyDownRef.current
    if (ed) {
      emptyDownRef.current = null
      const dx = Math.abs(clientX - ed.x)
      const dy = Math.abs(clientY - ed.y)
      if (dx < 8 && dy < 8 && selectedIndices.size > 0) clearSelection()
    }

    if (!dragAction) return

    if (dragAction.type === 'draw') {
      const x = Math.min(dragAction.startX, dragAction.currentX)
      const y = Math.min(dragAction.startY, dragAction.currentY)
      const w = Math.abs(dragAction.currentX - dragAction.startX)
      const h = Math.abs(dragAction.currentY - dragAction.startY)

      if (w >= MIN_ZONE_SIZE && h >= MIN_ZONE_SIZE) {
        setDragAction(null)
        onDrawComplete?.({ x, y, width: w, height: h })
        return
      }
    }

    setDragAction(null)
  }, [dragAction, onDrawComplete, selectedIndices, clearSelection, handleToggleSelect])

  const zoneDownRef = useRef<{ idx: number; x: number; y: number } | null>(null)

  const handleZonePointerDown = useCallback(
    (e: React.PointerEvent, idx: number) => {
      e.stopPropagation()
      if (e.button !== 0) return

      zoneDownRef.current = { idx, x: e.clientX, y: e.clientY }
      beginPointerDrag(e, { onEnd: (x, y) => live.current.zoneUp(x, y) })
    },
    [],
  )

  const handleZonePointerUp = useCallback(
    (clientX: number, clientY: number) => {
      const down = zoneDownRef.current
      if (!down) return
      zoneDownRef.current = null

      if (!dragAction) {
        const dx = Math.abs(clientX - down.x)
        const dy = Math.abs(clientY - down.y)
        if (dx < 8 && dy < 8) {
          handleToggleSelect(down.idx)
        }
      }
    },
    [dragAction, handleToggleSelect],
  )

  const handleResizePointerDown = useCallback(
    (e: React.PointerEvent, idx: number, handle: ResizeHandle) => {
      e.stopPropagation()
      if (e.button !== 0) return
      const tag = editTags[idx]
      setDragAction({
        type: 'resize',
        tagIdx: idx,
        handle,
        startRect: { x: tag.x, y: tag.y, w: tag.width, h: tag.height },
      })
      beginPointerDrag(e, {
        onMove: (x, y) => live.current.move(x, y),
        onEnd: (x, y) => live.current.up(x, y),
      })
    },
    [editTags],
  )

  const handleGripPointerDown = useCallback(
    (e: React.PointerEvent, idx: number) => {
      e.stopPropagation()
      if (e.button !== 0) return
      const { nx, ny } = toNorm(e.clientX, e.clientY)
      const tag = editTags[idx]
      gripRef.current = { idx, x: e.clientX, y: e.clientY, offsetX: nx - tag.x, offsetY: ny - tag.y }
      beginPointerDrag(e, {
        onMove: (x, y) => live.current.move(x, y),
        onEnd: (x, y) => live.current.up(x, y),
      })
    },
    [editTags, toNorm],
  )

  live.current = { move: handlePointerMove, up: handlePointerUp, zoneUp: handleZonePointerUp }

  const existingTargetIds = useMemo(
    () => new Set(tags.map((t) => t.target_id)),
    [tags],
  )

  const handleDuplicate = useCallback((idx: number) => {
    setEditTags((prev) => {
      const original = prev[idx]
      const duplicate: EditableTag = {
        target_type: 'location',
        target_id: crypto.randomUUID(),
        x: Math.min(1 - original.width, original.x + 0.02),
        y: Math.min(1 - original.height, original.y + 0.02),
        width: original.width,
        height: original.height,
        label: `Copy of ${original.label}`,
        rects: null,
      }
      const next = [...prev]
      next.splice(idx + 1, 0, duplicate)
      return next
    })
  }, [])

  const handleSplit = useCallback(() => {
    if (selectedIndices.size !== 1) return
    const idx = [...selectedIndices][0]

    setEditTags((prev) => {
      const original = prev[idx]
      const pieces = original.rects && original.rects.length > 1
        ? original.rects.map((r) => ({
            x: original.x + r.x * original.width,
            y: original.y + r.y * original.height,
            width: r.w * original.width,
            height: r.h * original.height,
          }))
        : [
            { x: original.x, y: original.y, width: original.width / 2, height: original.height },
            { x: original.x + original.width / 2, y: original.y, width: original.width / 2, height: original.height },
          ]

      const parts: EditableTag[] = pieces.map((piece, i) => ({
        target_type: 'location',
        target_id: i === 0 ? original.target_id : crypto.randomUUID(),
        ...piece,
        label: i === 0 ? original.label : `${original.label} (${i + 1})`,
        rects: null,
        _from: original._from ? [...original._from] : undefined,
      }))

      const next = [...prev]
      next.splice(idx, 1, ...parts)
      return next
    })
    setSelectedIndices(new Set())
    onSelectionChange?.(0)
  }, [selectedIndices, onSelectionChange])

  const handleMerge = useCallback(() => {
    if (selectedIndices.size < 2) return
    const sortedAsc = [...selectedIndices].sort((a, b) => a - b)
    const sortedDesc = [...sortedAsc].reverse()

    setEditTags((prev) => {
      const selected = sortedAsc.map((i) => prev[i])
      const survivor = selected[0]
      const from = [...new Set(selected.flatMap((z) => z._from ?? []))]

      const bbX = Math.min(...selected.map((z) => z.x))
      const bbY = Math.min(...selected.map((z) => z.y))
      const bbX2 = Math.max(...selected.map((z) => z.x + z.width))
      const bbY2 = Math.max(...selected.map((z) => z.y + z.height))
      const bbW = bbX2 - bbX
      const bbH = bbY2 - bbY

      const rects: ZoneRect[] = []
      for (const zone of selected) {
        if (zone.rects && zone.rects.length > 0) {
          for (const r of zone.rects) {
            const cx = zone.x + r.x * zone.width
            const cy = zone.y + r.y * zone.height
            const cw = r.w * zone.width
            const ch = r.h * zone.height
            rects.push({ x: (cx - bbX) / bbW, y: (cy - bbY) / bbH, w: cw / bbW, h: ch / bbH })
          }
        } else {
          rects.push({ x: (zone.x - bbX) / bbW, y: (zone.y - bbY) / bbH, w: zone.width / bbW, h: zone.height / bbH })
        }
      }

      const merged: EditableTag = {
        target_type: 'location',
        target_id: survivor.target_id,
        x: bbX,
        y: bbY,
        width: bbW,
        height: bbH,
        label: survivor.label,
        rects,
        _from: from.length > 0 ? from : undefined,
      }

      const next = [...prev]
      for (const idx of sortedDesc) next.splice(idx, 1)
      next.push(merged)
      return next
    })
    setSelectedIndices(new Set())
    onSelectionChange?.(0)
  }, [selectedIndices, onSelectionChange])

  const handleSave = useCallback(() => {
    const validTags = editTags.filter((t) => t.label.trim() !== '')
    onSave(
      validTags.map((t) => ({
        ...(t._origId ? { id: t._origId } : {}),
        location_id: canvasId,
        target_type: t.target_type,
        target_id: t.target_id,
        x: t.x,
        y: t.y,
        width: t.width,
        height: t.height,
        label: t.label,
        rects: t.rects,
      })),
      validTags.map((t) => t._from ?? null),
    )
  }, [editTags, canvasId, onSave])

  const handleDuplicateSelected = useCallback(() => {
    if (selectedIndices.size !== 1) return
    const idx = [...selectedIndices][0]
    handleDuplicate(idx)
    setSelectedIndices(new Set())
    onSelectionChange?.(0)
  }, [selectedIndices, handleDuplicate, onSelectionChange])

  const handleDeleteSelected = useCallback(() => {
    if (selectedIndices.size === 0) return
    const sorted = [...selectedIndices].sort((a, b) => b - a)
    for (const idx of sorted) {
      const tag = editTags[idx]
      if (tag && existingTargetIds.has(tag.target_id) && onDeleteZone) {
        onDeleteZone(tag.target_id, tag.label || 'Unnamed')
      }
    }
    setEditTags((prev) => prev.filter((_, i) => !selectedIndices.has(i)))
    setSelectedIndices(new Set())
    onSelectionChange?.(0)
  }, [selectedIndices, editTags, existingTargetIds, onDeleteZone, onSelectionChange])

  useImperativeHandle(editRef, () => ({
    save: handleSave,
    split: handleSplit,
    merge: handleMerge,
    duplicate: handleDuplicateSelected,
    deleteSelected: handleDeleteSelected,
    clearSelection,
  }), [handleSave, handleSplit, handleMerge, handleDuplicateSelected, handleDeleteSelected, clearSelection])

  const drawPreview =
    dragAction?.type === 'draw'
      ? {
          x: Math.min(dragAction.startX, dragAction.currentX),
          y: Math.min(dragAction.startY, dragAction.currentY),
          w: Math.abs(dragAction.currentX - dragAction.startX),
          h: Math.abs(dragAction.currentY - dragAction.startY),
        }
      : null

  return (
    <div
      ref={containerRef}
      className={`relative select-none touch-none origin-top-left ${drawMode ? 'cursor-crosshair' : 'cursor-default'}`}
      style={{
        width: `${scale * 100}%`,
        height: `${scale * 100}%`,
        minHeight: '100%',
      }}
      onPointerDown={handlePointerDown}
    >
        {editTags.some((t) => t.rects && t.rects.length > 0) && (
          <svg className="absolute" width="0" height="0">
            <defs>
              {editTags.map((tag, idx) =>
                tag.rects && tag.rects.length > 0 ? (
                  <clipPath key={idx} id={`ebb-${idx}`} clipPathUnits="objectBoundingBox">
                    {tag.rects.map((r, i) => (
                      <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} />
                    ))}
                  </clipPath>
                ) : null,
              )}
            </defs>
          </svg>
        )}

        {editTags.map((tag, idx) => {
          const isComposite = tag.rects && tag.rects.length > 0
          const isSel = selectedIndices.has(idx)
          const photo = photoMap?.get(tag.target_id)

          return (
          <div
            key={idx}
            data-zone
            className={[
              'absolute',
              isSel ? 'overflow-visible' : 'overflow-hidden',
              drawMode ? 'pointer-events-none' : 'cursor-pointer',
              isComposite
                ? ''
                : [
                    isSel ? 'border-[1.6px] border-themeyellow/95 bg-themeyellow/16' : 'border border-zone-accent/70 bg-zone-accent/7',
                  ].join(' '),
            ].join(' ')}
            style={{
              containerType: 'size',
              left: `${tag.x * 100}%`,
              top: `${tag.y * 100}%`,
              width: `${tag.width * 100}%`,
              height: `${tag.height * 100}%`,
              ...(isComposite ? { clipPath: `url(#ebb-${idx})` } : {}),
            }}
            onPointerDown={(e) => handleZonePointerDown(e, idx)}
          >
            {photo && !isComposite && (
              <img src={photo} alt={tag.label} className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${isSel ? 'opacity-[0.32]' : 'opacity-[0.16]'}`} draggable={false} />
            )}
            {isComposite && (() => {
              const outline = traceCompositeOutline(tag.rects!)
              const clipId = `eclip-${idx}`
              return (
                <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 1 1" preserveAspectRatio="none">
                  <defs>
                    <clipPath id={clipId}>
                      {tag.rects!.map((r, i) => (
                        <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} />
                      ))}
                    </clipPath>
                  </defs>
                  <rect x="0" y="0" width="1" height="1" clipPath={`url(#${clipId})`}
                    className={isSel ? 'fill-themeyellow/16' : 'fill-zone-accent/7'} />
                  {outline && (
                    <path d={outline} fill="none"
                      className={isSel ? 'stroke-themeyellow/95' : 'stroke-zone-accent/70'}
                      strokeWidth={isSel ? 1.6 : 1.1} vectorEffect="non-scaling-stroke" />
                  )}
                </svg>
              )
            })()}

            <span
              className={`absolute left-2 bottom-1.5 right-1 truncate pointer-events-none font-mono font-semibold uppercase tracking-[1.1px] text-primary/65 ${isSel ? 'text-[10.5px]' : 'text-[9px]'}`}
            >
              {tag.label || 'Unnamed'}
            </span>
            {isSel && (['nw', 'ne', 'sw', 'se'] as ResizeHandle[]).map((handle) => (
              <div
                key={handle}
                data-handle
                className={[
                  'absolute z-10 w-11 h-11',
                  handle === 'nw' ? '-top-5 -left-5 cursor-nw-resize' : '',
                  handle === 'ne' ? '-top-5 -right-5 cursor-ne-resize' : '',
                  handle === 'sw' ? '-bottom-5 -left-5 cursor-sw-resize' : '',
                  handle === 'se' ? '-bottom-5 -right-5 cursor-se-resize' : '',
                ].join(' ')}
                style={{ touchAction: 'none' }}
                onPointerDown={(e) => handleResizePointerDown(e, idx, handle)}
              >
                <span
                  className={[
                    'absolute border-themeyellow pointer-events-none',
                    handle === 'nw' ? 'top-5 left-5 border-t-[3px] border-l-[3px] rounded-tl-[2px]' : '',
                    handle === 'ne' ? 'top-5 right-5 border-t-[3px] border-r-[3px] rounded-tr-[2px]' : '',
                    handle === 'sw' ? 'bottom-5 left-5 border-b-[3px] border-l-[3px] rounded-bl-[2px]' : '',
                    handle === 'se' ? 'bottom-5 right-5 border-b-[3px] border-r-[3px] rounded-br-[2px]' : '',
                  ].join(' ')}
                  style={{
                    width: 'min(16px, max(7px, min(45cqw, 45cqh)))',
                    height: 'min(16px, max(7px, min(45cqw, 45cqh)))',
                    filter: 'drop-shadow(0 0 1.5px rgba(0,0,0,0.55))',
                  }}
                />
              </div>
            ))}

            {isSel && (
              <div
                data-handle
                className="absolute z-10 top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center cursor-move"
                style={{ touchAction: 'none' }}
                onPointerDown={(e) => handleGripPointerDown(e, idx)}
              >
                <div className="w-7 h-7 rounded-full bg-themeyellow text-white flex items-center justify-center shadow-md pointer-events-none">
                  <Move size={14} />
                </div>
              </div>
            )}
          </div>
          )
        })}

        {drawPreview && drawPreview.w >= MIN_ZONE_SIZE && drawPreview.h >= MIN_ZONE_SIZE && (
          <div
            className="absolute border border-dashed border-zone-accent/70 bg-zone-accent/7 pointer-events-none"
            style={{
              left: `${drawPreview.x * 100}%`,
              top: `${drawPreview.y * 100}%`,
              width: `${drawPreview.w * 100}%`,
              height: `${drawPreview.h * 100}%`,
            }}
          />
        )}

    </div>
  )
})
