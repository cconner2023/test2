import { useEffect, useRef, useState } from 'react'
import { useSpring, type SpringValue } from '@react-spring/web'
import { DRAWER_TIMING } from '@/Utilities/constants'

type MorphPhase = 'enter' | 'collapse' | 'hud' | 'expand' | 'done'

interface LoadingMorph {
  opted: boolean
  phase: MorphPhase
  isPuck: boolean
  morph: { width: SpringValue<number>; height: SpringValue<number> }
  hudFade: { opacity: SpringValue<number>; scale: SpringValue<number> }
  contentFade: { opacity: SpringValue<number> }
}

export function useLoadingMorph({
  loading,
  shown = true,
  fullW,
  fullH,
  vesselH,
  puckW = 140,
  puckH,
  hasVessel,
  config = { tension: 210, friction: 24 },
}: {
  loading: boolean | undefined
  shown?: boolean
  fullW: number
  fullH: number
  vesselH?: number
  puckW?: number
  puckH: number
  hasVessel: boolean
  config?: { tension: number; friction: number }
}): LoadingMorph {
  const opted = loading !== undefined

  const [phase, setPhase] = useState<MorphPhase>(() =>
    loading && !hasVessel ? 'hud' : 'done',
  )
  const phaseRef = useRef<MorphPhase>(phase)
  phaseRef.current = phase

  const isPuck = phase === 'collapse' || phase === 'hud'

  const fullWResolved = fullW || puckW
  const targetW = isPuck ? puckW : fullWResolved
  const targetH = phase === 'enter'
    ? (vesselH ?? (fullH || puckH))
    : isPuck ? puckH : (fullH || puckH)

  const morph = useSpring({
    width: targetW,
    height: targetH,
    immediate: phase === 'enter' || phase === 'done',
    config,
    onRest: () => {
      if (phaseRef.current === 'collapse') setPhase('hud')
      else if (phaseRef.current === 'expand') setPhase('done')
    },
  })
  const hudFade = useSpring({
    opacity: isPuck ? 1 : 0,
    scale: phase === 'expand' || phase === 'done' ? 1.08 : 1,
    config,
  })
  const contentFade = useSpring({
    opacity: phase === 'expand' || phase === 'done' ? 1 : 0,
    immediate: phase !== 'expand',
    delay: phase === 'expand' ? 90 : 0,
    config,
  })

  useEffect(() => {
    if (!opted) return
    if (loading) {
      setPhase(p =>
        hasVessel
          ? (p === 'done' && shown ? 'collapse' : 'enter')
          : 'hud',
      )
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, opted])

  useEffect(() => {
    if (!hasVessel || phase !== 'enter') return
    const t = window.setTimeout(() => setPhase('collapse'), DRAWER_TIMING.TRANSITION)
    return () => window.clearTimeout(t)
  }, [phase, hasVessel])

  useEffect(() => {
    if (phase === 'hud' && !loading) setPhase('expand')
  }, [phase, loading])

  return { opted, phase, isPuck, morph, hudFade, contentFade }
}
