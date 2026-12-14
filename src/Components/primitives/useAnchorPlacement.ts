import { useLayoutEffect, useRef, useState, type RefObject } from 'react'

export function useAnchorRect(anchorRef: RefObject<HTMLElement | null> | undefined, active: boolean, frozen = false): DOMRect | null {
  const [rect, setRect] = useState<DOMRect | null>(null)
  const measured = useRef(false)
  useLayoutEffect(() => {
    if (!active) { measured.current = false; return }
    if (!anchorRef) return
    const measure = () => {
      const el = anchorRef.current
      if (!el) return
      measured.current = true
      setRect(el.getBoundingClientRect())
    }
    if (frozen) { if (!measured.current) measure(); return }
    measure()
    const el = anchorRef.current
    const ro = el ? new ResizeObserver(measure) : null
    if (el) ro?.observe(el)
    const vvp = window.visualViewport
    window.addEventListener('resize', measure, { passive: true })
    window.addEventListener('scroll', measure, { passive: true, capture: true })
    vvp?.addEventListener('resize', measure)
    vvp?.addEventListener('scroll', measure)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
      vvp?.removeEventListener('resize', measure)
      vvp?.removeEventListener('scroll', measure)
    }
  }, [active, anchorRef, frozen])
  return rect
}

export function opensUp({ rect, need, vTop, vBot, direction = 'auto' }: {
  rect: { top: number; bottom: number }
  need: number
  vTop: number
  vBot: number
  direction?: 'auto' | 'up' | 'down'
}): boolean {
  if (direction !== 'auto') return direction === 'up'
  const below = vBot - rect.bottom
  return below < need && rect.top - vTop > below
}
