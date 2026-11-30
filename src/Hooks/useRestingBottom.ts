import { useCallback, useRef } from 'react'

const measures = new Set<() => void>()
let probe: HTMLDivElement | null = null

function fixedViewportBottom(): number {
  if (!probe || !probe.isConnected) {
    probe = document.createElement('div')
    probe.setAttribute('aria-hidden', 'true')
    probe.style.cssText = 'position:fixed;left:0;bottom:0;width:0;height:0;visibility:hidden;pointer-events:none'
    document.body.appendChild(probe)
  }
  return probe.getBoundingClientRect().top
}

export function remeasureRestingBottoms() {
  measures.forEach(m => m())
}

export function useRestingBottom<T extends HTMLElement>() {
  const cleanupRef = useRef<(() => void) | null>(null)
  return useCallback((el: T | null) => {
    cleanupRef.current?.()
    cleanupRef.current = null
    if (!el) return
    const ro = new ResizeObserver(() => measure())
    let observedParent: Element | null = null
    const measure = () => {
      const parent = el.offsetParent as HTMLElement | null
      if (!parent) return
      if (parent !== observedParent) {
        if (observedParent) ro.unobserve(observedParent)
        ro.observe(parent)
        observedParent = parent
      }
      const parentGap = fixedViewportBottom() - parent.getBoundingClientRect().bottom
      const inParent = parent.clientHeight - (el.offsetTop + el.offsetHeight)
      const pad = parseFloat(getComputedStyle(el).paddingBottom) || 0
      el.style.setProperty('--rest-bottom', `${Math.max(0, parentGap + inParent + pad)}px`)
    }
    measure()
    ro.observe(el)
    measures.add(measure)
    window.addEventListener('resize', measure)
    cleanupRef.current = () => {
      ro.disconnect()
      measures.delete(measure)
      window.removeEventListener('resize', measure)
    }
  }, [])
}
