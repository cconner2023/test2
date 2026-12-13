import type { MouseEvent, TouchEvent, MutableRefObject } from 'react'

export interface MenuPressState {
  timer: ReturnType<typeof setTimeout>
  fired: boolean
  moved: boolean
  startX: number
  startY: number
}

export interface MenuPressOptions {
  onTap?: () => void
  delay?: number
}

const TAP_SLOP = 10

export function snapshotHtml(el: HTMLElement): string {
  const clone = el.cloneNode(true) as HTMLElement
  clone.classList.remove('absolute')
  clone.style.position = ''
  clone.style.top = clone.style.left = clone.style.right = clone.style.bottom = ''
  clone.style.width = clone.style.transform = ''
  return clone.outerHTML.replace(/border-[tb] border-[a-z]+\/\d+/g, '')
}

export function menuPressHandlers(
  onMenu: ((rect: DOMRect, html: string) => void) | undefined,
  ref: MutableRefObject<MenuPressState | null>,
  options: MenuPressOptions = {},
) {
  const { onTap, delay = 500 } = options
  if (!onMenu) return {}
  return {
    onContextMenu: (e: MouseEvent) => {
      e.preventDefault()
      e.stopPropagation()
      const el = e.currentTarget as HTMLElement
      onMenu(el.getBoundingClientRect(), snapshotHtml(el))
    },
    onTouchStart: (e: TouchEvent) => {
      e.stopPropagation()
      const el = e.currentTarget as HTMLElement
      const t = e.touches[0]
      const state: MenuPressState = {
        fired: false,
        moved: false,
        startX: t?.clientX ?? 0,
        startY: t?.clientY ?? 0,
        timer: setTimeout(() => {
          state.fired = true
          onMenu(el.getBoundingClientRect(), snapshotHtml(el))
        }, delay),
      }
      ref.current = state
    },
    onTouchMove: (e: TouchEvent) => {
      const s = ref.current
      if (!s) return
      const t = e.touches[0]
      if (!t) return
      if (Math.abs(t.clientX - s.startX) > TAP_SLOP || Math.abs(t.clientY - s.startY) > TAP_SLOP) {
        clearTimeout(s.timer)
        s.moved = true
      }
    },
    onTouchEnd: () => {
      const s = ref.current
      if (!s) return
      clearTimeout(s.timer)
      if (!s.fired && !s.moved) onTap?.()
      setTimeout(() => { ref.current = null }, 50)
    },
    ...(onTap ? { onClick: () => { if (ref.current) return; onTap() } } : {}),
  }
}
