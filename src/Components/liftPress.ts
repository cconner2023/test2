import type { MouseEvent, TouchEvent, MutableRefObject } from 'react'

export interface LiftSnapshot {
  rect: DOMRect
  html: string
}

export interface LiftPressState {
  timer: ReturnType<typeof setTimeout>
  fired: boolean
}

/** Strip inter-row separators so a cloned single row reads clean on its white
 *  card (e.g. `border-t border-tertiary/8`, `border-b border-primary/6`). */
export function liftSnapshot(el: HTMLElement): LiftSnapshot {
  return {
    rect: el.getBoundingClientRect(),
    html: el.outerHTML.replace(/border-[tb] border-[a-z]+\/\d+/g, ''),
  }
}

export function liftPressHandlers(
  onLift: ((snap: LiftSnapshot) => void) | undefined,
  ref: MutableRefObject<LiftPressState | null>,
  delay = 500,
) {
  if (!onLift) return {}
  return {
    onContextMenu: (e: MouseEvent) => {
      e.preventDefault()
      e.stopPropagation()
      onLift(liftSnapshot(e.currentTarget as HTMLElement))
    },
    onTouchStart: (e: TouchEvent) => {
      const el = e.currentTarget as HTMLElement
      const state: LiftPressState = {
        fired: false,
        timer: setTimeout(() => {
          state.fired = true
          onLift(liftSnapshot(el))
        }, delay),
      }
      ref.current = state
    },
    onTouchMove: () => {
      if (ref.current) { clearTimeout(ref.current.timer); ref.current = null }
    },
    onTouchEnd: () => {
      if (!ref.current) return
      clearTimeout(ref.current.timer)
      // Keep `fired` readable for the click that immediately follows, then clear.
      if (ref.current.fired) setTimeout(() => { ref.current = null }, 50)
      else ref.current = null
    },
    onTouchCancel: () => {
      if (ref.current) { clearTimeout(ref.current.timer); ref.current = null }
    },
  }
}
