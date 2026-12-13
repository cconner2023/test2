import { useRef, type RefObject } from 'react'
import { useDrag } from '@use-gesture/react'
import { GESTURE_THRESHOLDS, isGestureZoneStart } from '../Utilities/GestureUtils'
import { followPanel } from './useColumnSwipe'

interface UseSwipeNavigationOptions {
  enabled: boolean
  viewDepth: number
  onSwipeBack: () => void
  onRightEdgeDrag?: (offset: number) => void
  onRightEdgeDragEnd?: (offset: number, velocity: number) => void
  threshold?: number
  velocityThreshold?: number
  followRef?: RefObject<HTMLElement | null>
}

export function useSwipeNavigation({
  enabled,
  viewDepth,
  onSwipeBack,
  onRightEdgeDrag,
  onRightEdgeDragEnd,
  threshold = GESTURE_THRESHOLDS.SWIPE_BACK_THRESHOLD,
  velocityThreshold = GESTURE_THRESHOLDS.FLING_VELOCITY,
  followRef,
}: UseSwipeNavigationOptions) {
  const committedRef = useRef(false)
  const edgeDelegateRef = useRef(false)
  const zoneOwnedRef = useRef(false)

  const bind = useDrag(
    ({ active, first, movement: [mx], velocity: [vx], direction: [dx], tap, initial: [ix, iy] }) => {
      if (!enabled || tap) return

      if (first) zoneOwnedRef.current = isGestureZoneStart(ix, iy)
      if (zoneOwnedRef.current) {
        if (!active) zoneOwnedRef.current = false
        return
      }

      if (first) {
        edgeDelegateRef.current = false
        committedRef.current = false
      }
      if (!edgeDelegateRef.current && !committedRef.current && Math.abs(mx) > GESTURE_THRESHOLDS.DIRECTION_LOCK) {
        if (mx < 0 && ix > window.innerWidth - GESTURE_THRESHOLDS.EDGE_ZONE && onRightEdgeDrag) {
          edgeDelegateRef.current = true
        }
      }

      if (edgeDelegateRef.current && onRightEdgeDrag) {
        if (active) {
          onRightEdgeDrag(Math.abs(mx))
        } else if (onRightEdgeDragEnd) {
          edgeDelegateRef.current = false
          onRightEdgeDragEnd(Math.abs(mx), vx)
        }
        return
      }

      if (active) {
        committedRef.current = false
        if (viewDepth > 0) followPanel(followRef?.current, mx, true)
      } else {
        if (viewDepth > 0) followPanel(followRef?.current, 0, false)
        if (committedRef.current) return
        const clampedOffset = Math.max(0, mx)
        const shouldNav = clampedOffset > threshold || (vx > velocityThreshold && dx > 0)

        if (shouldNav && viewDepth > 0) {
          committedRef.current = true
          onSwipeBack()
        }
      }
    },
    {
      enabled: enabled && (viewDepth > 0 || !!onRightEdgeDrag),
      axis: 'x',
      filterTaps: true,
      pointer: { touch: true },
      from: () => [0, 0],
    }
  )

  return {
    touchHandlers: enabled ? bind() : {},
  }
}
