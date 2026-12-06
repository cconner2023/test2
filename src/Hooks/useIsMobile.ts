import { useState, useEffect } from 'react'

/** Returns true when viewport width ≤ 767px. Updates on resize. */
export function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches
  )

  useEffect(() => {
    const mql = window.matchMedia('(max-width: 767px)')
    const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches)
    mql.addEventListener('change', handler)
    return () => mql.removeEventListener('change', handler)
  }, [])

  return isMobile
}


/** Returns true at Tailwind `lg` and up (viewport width >= 1024px). Updates on
 *  resize. Use for layouts that need a third state above `useIsMobile`'s
 *  mobile/desktop split — e.g. a side-by-side pane that only fits at lg. */
export function useIsWide(): boolean {
  const query = '(min-width: 1024px)'
  const [isWide, setIsWide] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia(query).matches
  )

  useEffect(() => {
    const mql = window.matchMedia(query)
    const handler = (e: MediaQueryListEvent) => setIsWide(e.matches)
    mql.addEventListener('change', handler)
    return () => mql.removeEventListener('change', handler)
  }, [])

  return isWide
}


/** True when the primary pointer is touch. */
export function useIsTouch(): boolean {
  const query = '(pointer: coarse)'
  const [isTouch, setIsTouch] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia(query).matches
  )

  useEffect(() => {
    const mql = window.matchMedia(query)
    const handler = (e: MediaQueryListEvent) => setIsTouch(e.matches)
    mql.addEventListener('change', handler)
    return () => mql.removeEventListener('change', handler)
  }, [])

  return isTouch
}
