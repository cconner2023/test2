import type { ReactNode } from 'react'
import { useRef, useState } from 'react'

const STOP_DEFAULT = 44
export const THUMB = 40
export const PAD = 5

export const RAIL_GLASS =
  'bg-themewhite2/70 ring-1 ring-primary/10 backdrop-blur-lg backdrop-saturate-[1.3] shadow-[0_14px_30px_-12px_rgba(0,0,0,0.5)] dark:bg-themewhite3/60'
export const ISLAND_RADIUS = 8
export const CELL_RADIUS = 3

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export interface SliderStop {
  id: string
  label?: string
  icon?: ReactNode
  title?: string
  momentary?: boolean
  badge?: ReactNode
  dividerBefore?: boolean
}

interface SliderRailProps {
  stops: SliderStop[]
  activeId: string | null
  onSelect: (id: string) => void
  orientation?: 'horizontal' | 'vertical'
  maxVisible?: number
  label: string
  stopNoun?: string
  role?: string
  className?: string
  tone?: 'glass' | 'bar'
  spacing?: number
  /** Trailing control rendered INSIDE the rail shell, past a hairline, at the far
   *  end of the track. Visually part of the island; mechanically outside it — it
   *  is not a stop, and it swallows the pointer so a rail drag never starts on it. */
  trail?: ReactNode
}

export function SliderRail({
  stops,
  activeId,
  onSelect,
  orientation = 'vertical',
  maxVisible,
  label,
  stopNoun,
  role = 'slider',
  className = '',
  tone = 'glass',
  spacing,
  trail,
}: SliderRailProps) {
  const bar = tone === 'bar'
  const captioned = !bar && orientation === 'horizontal' && stops.some((s) => s.icon && (s.title || s.label))
  const longest = Math.max(0, ...stops.map((s) => (s.title ?? s.label ?? '').length))
  const cell = captioned ? clamp(Math.round(longest * 5.6 + 14), 60, 92) : 48
  const wide = !bar && orientation === 'horizontal'
  const STOP = wide ? cell : spacing ?? STOP_DEFAULT
  const TW = wide ? cell : THUMB
  const trackRef = useRef<HTMLDivElement>(null)
  const [dragPos, setDragPos] = useState<number | null>(null)
  const [dragWindow, setDragWindow] = useState<number | null>(null)
  const pointerHandled = useRef(false)

  const horizontal = orientation === 'horizontal'
  const n = stops.length
  const visibleCount = Math.min(n, maxVisible ?? n)
  const trackLen = 2 * PAD + TW + (visibleCount - 1) * STOP
  const maxWindow = Math.max(0, n - visibleCount)
  const activeIndex = Math.max(0, stops.findIndex((s) => s.id === activeId))

  const restingWindow = clamp(activeIndex - Math.floor((visibleCount - 1) / 2), 0, maxWindow)
  const windowStart = dragWindow ?? restingWindow
  const visible = stops.slice(windowStart, windowStart + visibleCount)

  const centerAt = (i: number) => PAD + TW / 2 + i * STOP
  const activeLocal = clamp(activeIndex - windowStart, 0, visibleCount - 1)
  const thumbCenter = dragPos ?? centerAt(activeLocal)
  const thumbOffset = clamp(thumbCenter - TW / 2, PAD, PAD + (visibleCount - 1) * STOP)

  const active = stops[activeIndex]
  const activeColor = bar ? "bg-themewhite text-themeblue3 [[data-theme$='-dark']_&]:text-themeblue1" : 'bg-primary text-themewhite'
  const named = (s?: SliderStop) => s?.title ?? [stopNoun, s?.label].filter(Boolean).join(' ')

  const stopAt = (p: number, ws: number) =>
    clamp(ws + clamp(Math.round((p - (PAD + TW / 2)) / STOP), 0, visibleCount - 1), 0, n - 1)

  const gesture = useRef<{ pointerId: number; originClient: number; originP: number; ws: number; index: number } | null>(null)

  const coord = (e: React.PointerEvent) => (horizontal ? e.clientX : e.clientY)

  const track = (p: number, ws: number) => {
    const index = stopAt(p, ws)
    setDragWindow(ws)
    setDragPos(clamp(p, PAD + TW / 2, trackLen - PAD - TW / 2))
    const target = stops[index]
    if (target && !target.momentary && target.id !== activeId) onSelect(target.id)
    return index
  }

  const endGesture = () => {
    gesture.current = null
    setDragPos(null)
    setDragWindow(null)
  }

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return
    pointerHandled.current = false
    const ws = restingWindow
    const hit = (e.target as Element).closest<HTMLElement>('[data-stop-index]')
    let p: number
    if (hit && e.currentTarget.contains(hit)) {
      p = centerAt(Number(hit.dataset.stopIndex) - ws)
    } else {
      const rect = e.currentTarget.getBoundingClientRect()
      p = coord(e) - (horizontal ? rect.left : rect.top)
    }
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* pointer already gone */ }
    gesture.current = { pointerId: e.pointerId, originClient: coord(e), originP: p, ws, index: track(p, ws) }
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const g = gesture.current
    if (!g || e.pointerId !== g.pointerId) return
    const p = g.originP + (coord(e) - g.originClient)
    if (p < PAD && g.ws > 0) g.ws -= 1
    else if (p > trackLen - PAD && g.ws < maxWindow) g.ws += 1
    g.index = track(p, g.ws)
  }

  const onPointerUp = (e: React.PointerEvent) => {
    const g = gesture.current
    if (!g || e.pointerId !== g.pointerId) return
    endGesture()
    pointerHandled.current = true
    const target = stops[g.index]
    if (target && (target.momentary || target.id !== activeId)) onSelect(target.id)
  }

  const onPointerCancel = (e: React.PointerEvent) => {
    const g = gesture.current
    if (!g || e.pointerId !== g.pointerId) return
    endGesture()
    pointerHandled.current = true
  }

  const trailGap = 2 * PAD
  const trailW = trail ? trailGap + THUMB : 0
  const trailStart = trackLen - PAD + trailGap
  const axis = horizontal
    ? { width: trackLen + trailW, height: 2 * PAD + THUMB, ...(bar ? {} : { borderRadius: ISLAND_RADIUS }) }
    : { width: 2 * PAD + TW, height: trackLen + trailW, ...(bar ? {} : { borderRadius: ISLAND_RADIUS }) }
  const cellSize = { width: TW, height: THUMB }
  const radius = bar ? undefined : CELL_RADIUS
  const face = (s?: SliderStop) =>
    captioned && s?.icon ? (
      <span className="flex flex-col items-center gap-[3px]">
        {s.icon}
        <span className="font-mono text-[8.5px] font-semibold uppercase tracking-[0.12em] leading-none whitespace-nowrap">
          {s.title ?? s.label}
        </span>
      </span>
    ) : (s?.icon ?? s?.label)
  const thumbStyle = horizontal
    ? { left: thumbOffset, top: PAD }
    : { top: thumbOffset, left: PAD }
  const clip = maxWindow > 0 ? 'overflow-hidden' : ''
  const fadeStart = horizontal ? 'inset-y-0 left-0 w-4 bg-gradient-to-r' : 'inset-x-0 top-0 h-4 bg-gradient-to-b'
  const fadeEnd = horizontal ? 'inset-y-0 right-0 w-4 bg-gradient-to-l' : 'inset-x-0 bottom-0 h-4 bg-gradient-to-t'

  return (
    <div
      ref={trackRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onLostPointerCapture={onPointerCancel}
      role={role}
      aria-label={label}
      {...(role === 'slider'
        ? {
            'aria-valuetext': named(active),
            'aria-valuemin': 0,
            'aria-valuemax': n - 1,
            'aria-valuenow': horizontal ? activeIndex : n - 1 - activeIndex,
          }
        : {})}
      className={`relative select-none ${bar ? '' : RAIL_GLASS} ${clip} ${className}`}
      style={{ ...axis, touchAction: 'none' }}
    >
      {windowStart > 0 && (
        <div className={`pointer-events-none absolute ${fadeStart} from-primary/15 to-transparent`} />
      )}
      {windowStart < maxWindow && (
        <div
          className={`pointer-events-none absolute ${fadeEnd} from-primary/15 to-transparent`}
          style={horizontal ? { right: trailW } : { bottom: trailW }}
        />
      )}

      {visible.map((stop, localI) =>
        stop.dividerBefore && localI > 0 ? (
          <div
            key={`div-${stop.id}`}
            aria-hidden
            className="pointer-events-none absolute bg-tertiary/20"
            style={
              horizontal
                ? { left: centerAt(localI) - STOP / 2, top: PAD + 7, width: 1, height: THUMB - 14 }
                : { top: centerAt(localI) - STOP / 2, left: PAD + 7, height: 1, width: TW - 14 }
            }
          />
        ) : null,
      )}

      {visible.map((stop, localI) => (
        <button
          key={stop.id}
          type="button"
          data-stop-index={windowStart + localI}
          onClick={(e) => {
            e.stopPropagation()
            if (pointerHandled.current) { pointerHandled.current = false; return }
            if (stop.momentary || stop.id !== activeId) onSelect(stop.id)
          }}
          {...(role === 'tablist' ? { role: 'tab', 'aria-selected': stop.id === activeId } : {})}
          className={`absolute flex items-center justify-center rounded-full text-[9pt] font-semibold transition-[opacity,color] ${
            stop.id === activeId ? 'opacity-0' : `text-tertiary/70 active:text-primary ${bar ? '' : 'hover:text-primary'}`
          }`}
          style={{
            ...(horizontal ? { left: centerAt(localI) - TW / 2, top: PAD } : { top: centerAt(localI) - THUMB / 2, left: PAD }),
            ...cellSize,
            borderRadius: radius,
          }}
          title={named(stop)}
          aria-label={named(stop)}
        >
          {face(stop)}
          {stop.badge}
        </button>
      ))}

      <div
        className={`pointer-events-none absolute flex items-center justify-center rounded-full text-[9pt] font-bold tracking-tight ${bar ? 'shadow-md' : ''} ${activeColor}`}
        style={{
          ...thumbStyle,
          ...cellSize,
          borderRadius: radius,
          transition: dragPos == null ? `${horizontal ? 'left' : 'top'} 0.42s cubic-bezier(0.34,1.36,0.5,1)` : 'none',
        }}
      >
        {face(active)}
        {active?.badge}
        {bar && active?.icon && named(active) && (
          <span className="absolute top-full mt-0.5 left-1/2 -translate-x-1/2 text-[7.5pt] font-semibold tracking-wide text-secondary whitespace-nowrap">
            {named(active)}
          </span>
        )}
      </div>

      {trail && (
        <>
          <div
            aria-hidden
            className="pointer-events-none absolute bg-tertiary/20"
            style={
              horizontal
                ? { left: trailStart - trailGap / 2, top: PAD + 7, width: 1, height: THUMB - 14 }
                : { top: trailStart - trailGap / 2, left: PAD + 7, height: 1, width: TW - 14 }
            }
          />
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute flex items-center justify-center"
            style={{
              ...(horizontal
                ? { left: trailStart, top: PAD }
                : { top: trailStart, left: PAD + (TW - THUMB) / 2 }),
              width: THUMB,
              height: THUMB,
            }}
          >
            {trail}
          </div>
        </>
      )}
    </div>
  )
}
