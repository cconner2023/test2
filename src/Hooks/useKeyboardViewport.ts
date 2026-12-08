import { useEffect, useState } from 'react'
import { fixedBottomGap, keyboardLift } from '@/lib/viewportInsets'

export type KeyboardViewport = { top: number; bottom: number; height: number } | null

export function useKeyboardViewport(active: boolean): KeyboardViewport {
  const [kb, setKb] = useState<KeyboardViewport>(null)
  useEffect(() => {
    const vv = window.visualViewport
    if (!active || !vv) { setKb(null); return }
    const fit = () => {
      const lift = keyboardLift(fixedBottomGap())
      if (!lift) { setKb(p => (p ? null : p)); return }
      const top = Math.max(0, vv.offsetTop)
      const bottom = Math.round(lift)
      const height = vv.height
      setKb(p => (p && p.top === top && p.bottom === bottom && p.height === height ? p : { top, bottom, height }))
    }
    fit()
    vv.addEventListener('resize', fit)
    vv.addEventListener('scroll', fit)
    window.addEventListener('resize', fit)
    const settle = () => requestAnimationFrame(fit)
    document.addEventListener('focusin', settle)
    document.addEventListener('focusout', settle)
    return () => {
      vv.removeEventListener('resize', fit)
      vv.removeEventListener('scroll', fit)
      window.removeEventListener('resize', fit)
      document.removeEventListener('focusin', settle)
      document.removeEventListener('focusout', settle)
    }
  }, [active])
  return kb
}
