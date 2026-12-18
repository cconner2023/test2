export const GESTURE_THRESHOLDS = {
  DIRECTION_LOCK: 8,
  FLING_VELOCITY: 0.3,
  DRAWER_FLING_VELOCITY: 0.5,
  SWIPE_BACK_THRESHOLD: 80,
  NOTE_SWIPE_THRESHOLD: 15,
  OVERSHOOT_DAMPENING: 0.4,
  PAGE_DRAG_DAMPENING: 0.85,
  EDGE_RESISTANCE: 0.25,
  MIN_DRAG_FOR_VELOCITY: 50,
  PAGE_NAV_FRACTION: 0.2,
  EDGE_ZONE: 40,
  PAGE_SWIPE_THRESHOLD: 40,
} as const

export const SPRING_CONFIGS = {
  snap: { tension: 300, friction: 30 },
  fling: { tension: 200, friction: 25 },
  page: { tension: 280, friction: 26 },
  stiff: { tension: 400, friction: 35 },
  bounce: { tension: 300, friction: 22 },
  canvas: { tension: 350, friction: 30 },
} as const


export type DragState = {
  startX: number;
  startY: number;
  lastX: number;
  locked: boolean | null;
}

export function isInteractiveTarget(target: HTMLElement): boolean {
  return !!target.closest('button, textarea, input, select, [role="checkbox"], [role="button"], [role="slider"], [role="tablist"]');
}

export const GESTURE_ZONE_SELECTOR = '[data-gesture-zone], [data-swipe-row]';

export function isScreenEdge(x: number): boolean {
  return x < GESTURE_THRESHOLDS.EDGE_ZONE || x > window.innerWidth - GESTURE_THRESHOLDS.EDGE_ZONE;
}

export function isGestureZoneStart(startX: number, startY: number): boolean {
  if (isScreenEdge(startX)) return false;
  const el = document.elementFromPoint(startX, startY);
  return !!el?.closest(GESTURE_ZONE_SELECTOR);
}

export function applyDirectionLock(state: DragState, dx: number, dy: number): boolean {
  if (state.locked === null) {
    if (Math.abs(dx) < GESTURE_THRESHOLDS.DIRECTION_LOCK && Math.abs(dy) < GESTURE_THRESHOLDS.DIRECTION_LOCK) return false;
    state.locked = Math.abs(dx) > Math.abs(dy);
  }
  return !!state.locked;
}


export function dampedOffset(
  offset: number,
  threshold: number,
  dampening: number = GESTURE_THRESHOLDS.OVERSHOOT_DAMPENING
): number {
  if (Math.abs(offset) <= threshold) return offset
  const sign = offset > 0 ? 1 : -1
  const abs = Math.abs(offset)
  return sign * (threshold + (abs - threshold) * dampening)
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}


export function parallaxTransform(
  dragOffset: number,
  viewWidth: number,
  maxParallax: number = 80,
  baseOffset: number = -80
): { x: number; opacity: number } {
  const progress = clamp(dragOffset / viewWidth, 0, 1)
  return {
    x: baseOffset + progress * maxParallax,
    opacity: 0.6 + progress * 0.4,
  }
}


export interface PointerDragSink {
  onMove?: (x: number, y: number) => void
  onEnd?: (x: number, y: number) => void
  onCancel?: (x: number, y: number) => void
}

interface PointerDragStart {
  pointerId: number
  pointerType: string
  clientX: number
  clientY: number
  currentTarget: unknown
}

export function beginPointerDrag(e: PointerDragStart, sink: PointerDragSink): () => void {
  const id = e.pointerId
  const el = e.currentTarget as (HTMLElement & { releasePointerCapture?: (id: number) => void }) | null
  let x = e.clientX
  let y = e.clientY
  let live = true
  const mouse = e.pointerType === 'mouse'
  let mouseDriven = false

  try { el?.setPointerCapture?.(id) } catch { }

  const off = () => {
    if (!live) return
    live = false
    window.removeEventListener('pointermove', move, true)
    window.removeEventListener('mousedown', mouseDown, true)
    window.removeEventListener('mousemove', mouseMove, true)
    window.removeEventListener('pointerup', up, true)
    window.removeEventListener('pointercancel', cancel, true)
    window.removeEventListener('pointerdown', steal, true)
    window.removeEventListener('dragstart', swallow, true)
    window.removeEventListener('selectstart', swallow, true)
    try { if (el?.hasPointerCapture?.(id)) el.releasePointerCapture?.(id) } catch { }
  }

  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== id || mouseDriven) return
    x = ev.clientX
    y = ev.clientY
    sink.onMove?.(x, y)
  }
  const mouseDown = () => { mouseDriven = true }
  const mouseMove = (ev: MouseEvent) => {
    mouseDriven = true
    x = ev.clientX
    y = ev.clientY
    sink.onMove?.(x, y)
  }
  const up = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return
    off()
    sink.onEnd?.(x, y)
  }
  const cancel = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return
    off()
    ;(sink.onCancel ?? sink.onEnd)?.(x, y)
  }
  const steal = (ev: PointerEvent) => {
    if (ev.pointerId === id || !ev.isPrimary) return
    off()
    ;(sink.onCancel ?? sink.onEnd)?.(x, y)
  }
  const swallow = (ev: Event) => ev.preventDefault()

  window.addEventListener('pointermove', move, true)
  if (mouse) {
    window.addEventListener('mousedown', mouseDown, true)
    window.addEventListener('mousemove', mouseMove, true)
  }
  window.addEventListener('pointerup', up, true)
  window.addEventListener('pointercancel', cancel, true)
  window.addEventListener('pointerdown', steal, true)
  window.addEventListener('dragstart', swallow, true)
  window.addEventListener('selectstart', swallow, true)
  return off
}
