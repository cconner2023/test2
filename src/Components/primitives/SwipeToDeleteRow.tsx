import { useRef, type ReactNode } from 'react'
import { Trash2 } from 'lucide-react'
import { GESTURE_THRESHOLDS } from '@/Utilities/GestureUtils'

const SWIPE_THRESHOLD = 80
const SWIPE_MAX = 120

interface SwipeToDeleteRowProps {
  onDelete: () => void
  disabled?: boolean
  className?: string
  clip?: boolean
  children: ReactNode
}

export function SwipeToDeleteRow({ onDelete, disabled, className, clip = true, children }: SwipeToDeleteRowProps) {
  const contentRef = useRef<HTMLDivElement>(null)
  const revealRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ startX: number; startY: number; locked: boolean | null } | null>(null)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const didSwipe = useRef(false)

  const setX = (x: number) => {
    if (contentRef.current) contentRef.current.style.transform = `translateX(${x}px)`
  }

  const showReveal = (on: boolean) => {
    if (hideTimer.current) { clearTimeout(hideTimer.current); hideTimer.current = null }
    if (revealRef.current) revealRef.current.style.opacity = on ? '1' : '0'
  }

  const snap = () => {
    const el = contentRef.current
    if (!el) return
    el.style.transition = 'transform 0.2s ease-out'
    el.style.transform = 'translateX(0)'
    hideTimer.current = setTimeout(() => showReveal(false), 200)
  }

  const onTouchStart = (e: React.TouchEvent) => {
    didSwipe.current = false
    if (disabled) return
    const t = e.touches[0]
    drag.current = { startX: t.clientX, startY: t.clientY, locked: null }
    if (contentRef.current) contentRef.current.style.transition = 'none'
  }

  const onTouchMove = (e: React.TouchEvent) => {
    const state = drag.current
    if (!state) return
    const t = e.touches[0]
    const dx = t.clientX - state.startX
    const dy = t.clientY - state.startY
    if (state.locked === null) {
      if (Math.abs(dx) < GESTURE_THRESHOLDS.DIRECTION_LOCK && Math.abs(dy) < GESTURE_THRESHOLDS.DIRECTION_LOCK) return
      state.locked = Math.abs(dx) > Math.abs(dy)
      if (!state.locked) { drag.current = null; snap(); return }
      didSwipe.current = true
      showReveal(true)
    }
    const offset = dx < 0 ? Math.max(-SWIPE_MAX, dx) : Math.min(8, dx * 0.1)
    setX(offset)
  }

  const onTouchEnd = (e: React.TouchEvent) => {
    const state = drag.current
    drag.current = null
    if (!state || !state.locked) return
    const dx = e.changedTouches[0].clientX - state.startX
    snap()
    if (dx < -SWIPE_THRESHOLD) onDelete()
  }

  return (
    <div className={`relative ${clip ? 'overflow-hidden' : ''} ${className ?? ''}`}>
      <div
        ref={revealRef}
        aria-hidden
        style={{ opacity: 0 }}
        className="absolute inset-0 flex items-center justify-end bg-themeredred pr-6"
      >
        <Trash2 size={20} className="text-black" />
      </div>
      <div
        ref={contentRef}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={() => { drag.current = null; snap() }}
        onClickCapture={(e) => {
          if (didSwipe.current) { e.stopPropagation(); e.preventDefault(); didSwipe.current = false }
        }}
        className="relative bg-themewhite2 will-change-transform"
      >
        {children}
      </div>
    </div>
  )
}
