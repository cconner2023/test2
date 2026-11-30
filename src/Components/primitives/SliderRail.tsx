import type { ReactNode } from 'react'
import { useRef, useState } from 'react'

const STOP_DEFAULT = 44
export const THUMB = 40
export const PAD = 5

export const RAIL_GLASS =
  'rounded-full bg-themewhite2/60 rail-shadow backdrop-blur-md dark:bg-themewhite3/50'

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export interface SliderStop {
  id: string
  label?: string
  icon?: ReactNode
  title?: string
  colorClass?: string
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
}: SliderRailProps) {
  const STOP = spacing ?? STOP_DEFAULT
  const bar = tone === 'bar'
  const trackRef = useRef<HTMLDivElement>(null)
  const [dragPos, setDragPos] = useState<number | null>(null)
  const [dragWindow, setDragWindow] = useState<number | null>(null)
  const pointerHandled = useRef(false)

  const horizontal = orientation === 'horizontal'
  const n = stops.length
  const visibleCount = Math.min(n, maxVisible ?? n)
  const trackLen = 2 * PAD + THUMB + (visibleCount - 1) * STOP
  const maxWindow = Math.max(0, n - visibleCount)
  const activeIndex = Math.max(0, stops.findIndex((s) => s.id === activeId))

  const restingWindow = clamp(activeIndex - Math.floor((visibleCount - 1) / 2), 0, maxWindow)
  const windowStart = dragWindow ?? restingWindow
  const visible = stops.slice(windowStart, windowStart + visibleCount)

  const centerAt = (i: number) => PAD + THUMB / 2 + i * STOP
  const activeLocal = clamp(activeIndex - windowStart, 0, visibleCount - 1)
  const thumbCenter = dragPos ?? centerAt(activeLocal)
  const thumbOffset = clamp(thumbCenter - THUMB / 2, PAD, PAD + (visibleCount - 1) * STOP)

  const active = stops[activeIndex]
  const activeColor = active?.colorClass ?? (bar ? "bg-themewhite text-themeblue3 [[data-theme$='-dark']_&]:text-themeblue1" : 'bg-themeblue3')
  const named = (s?: SliderStop) => s?.title ?? [stopNoun, s?.label].filter(Boolean).join(' ')

  const stopAt = (p: number, ws: number) =>
    clamp(ws + clamp(Math.round((p - (PAD + THUMB / 2)) / STOP), 0, visibleCount - 1), 0, n - 1)

  const gesture = useRef<{ pointerId: number; originClient: number; originP: number; ws: number; index: number } | null>(null)

  const coord = (e: React.PointerEvent) => (horizontal ? e.clientX : e.clientY)

  const track = (p: number, ws: number) => {
    const index = stopAt(p, ws)
    setDragWindow(ws)
    setDragPos(clamp(p, PAD + THUMB / 2, trackLen - PAD - THUMB / 2))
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

  const axis = horizontal
    ? { width: trackLen, height: 2 * PAD + THUMB }
    : { width: 2 * PAD + THUMB, height: trackLen }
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
        <div className={`pointer-events-none absolute ${fadeEnd} from-primary/15 to-transparent`} />
      )}

      {visible.map((stop, localI) =>
        stop.dividerBefore && localI > 0 ? (
          <div
            key={`div-${stop.id}`}
            aria-hidden
            className="pointer-events-none absolute bg-tertiary/20"
            style={
              horizontal
                ? { left: centerAt(localI) - STOP / 2, top: PAD + 5, width: 1, height: THUMB - 10 }
                : { top: centerAt(localI) - STOP / 2, left: PAD + 5, height: 1, width: THUMB - 10 }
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
          className={`absolute flex items-center justify-center rounded-full text-[9pt] font-semibold transition-opacity ${
            stop.id === activeId ? 'opacity-0' : 'text-tertiary/70 active:text-primary'
          }`}
          style={{
            ...(horizontal ? { left: centerAt(localI) - THUMB / 2, top: PAD } : { top: centerAt(localI) - THUMB / 2, left: PAD }),
            height: THUMB,
            width: THUMB,
          }}
          title={named(stop)}
          aria-label={named(stop)}
        >
          {stop.icon ?? stop.label}
          {stop.badge}
        </button>
      ))}

      <div
        className={`pointer-events-none absolute flex items-center justify-center rounded-full text-[9pt] font-bold tracking-tight shadow-md ${bar ? '' : 'text-white ring-1 ring-white/40'} ${activeColor}`}
        style={{
          ...thumbStyle,
          height: THUMB,
          width: THUMB,
          transition: dragPos == null ? `${horizontal ? 'left' : 'top'} 0.18s cubic-bezier(0.22,1,0.36,1)` : 'none',
        }}
      >
        {active?.icon ?? active?.label}
        {active?.badge}
        {bar && active?.icon && named(active) && (
          <span className="absolute top-full mt-0.5 left-1/2 -translate-x-1/2 text-[7.5pt] font-semibold tracking-wide text-secondary whitespace-nowrap">
            {named(active)}
          </span>
        )}
      </div>
    </div>
  )
}
