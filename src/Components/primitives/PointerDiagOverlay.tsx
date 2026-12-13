import { useEffect, useRef, useState } from 'react'

interface Shot {
  n: number
  type: string
  id: number
  primary: boolean
  button: number
  moves: number
  maxGap: number
  frames: number
  slow: number
  held: number
  lostAt: number | null
  cancel: boolean
  lost: boolean
  nativeDrag: boolean
  upDx: number
  dur: number
  open: boolean
}

const held = (t: EventTarget | null, id: number) => {
  const el = t as (Element & { hasPointerCapture?: (id: number) => boolean }) | null
  try { return !!el?.hasPointerCapture?.(id) } catch { return false }
}

export function PointerDiagOverlay() {
  const [shot, setShot] = useState<Shot | null>(null)
  const seq = useRef(0)
  const live = useRef<(Shot & { t0: number; tLast: number; x: number; y: number }) | null>(null)
  const raf = useRef<number | null>(null)

  useEffect(() => {
    const flush = () => {
      const g = live.current
      if (!g) return
      setShot({ ...g, dur: Math.round(performance.now() - g.t0) })
    }
    const stopRaf = () => {
      if (raf.current != null) cancelAnimationFrame(raf.current)
      raf.current = null
    }
    const pump = () => {
      let prev = performance.now()
      let painted = prev
      const step = () => {
        const g = live.current
        if (!g) { raf.current = null; return }
        const now = performance.now()
        g.frames += 1
        if (now - prev > 32) g.slow += 1
        prev = now
        if (now - painted > 120) { painted = now; flush() }
        raf.current = requestAnimationFrame(step)
      }
      raf.current = requestAnimationFrame(step)
    }

    const down = (e: PointerEvent) => {
      if (!e.isPrimary) return
      seq.current += 1
      live.current = {
        n: seq.current, type: e.pointerType, id: e.pointerId, primary: e.isPrimary, button: e.button,
        moves: 0, maxGap: 0, frames: 0, slow: 0, held: 0, lostAt: null,
        cancel: false, lost: false, nativeDrag: false, upDx: 0, dur: 0, open: true,
        t0: performance.now(), tLast: performance.now(), x: e.clientX, y: e.clientY,
      }
      flush()
      stopRaf()
      pump()
    }
    const move = (e: PointerEvent) => {
      const g = live.current
      if (!g || e.pointerId !== g.id) return
      const now = performance.now()
      g.moves += 1
      g.maxGap = Math.max(g.maxGap, Math.round(now - g.tLast))
      g.tLast = now
      g.x = e.clientX
      g.y = e.clientY
      if (held(e.target, g.id)) g.held += 1
      else if (g.held > 0 && g.lostAt == null) g.lostAt = g.moves
    }
    const up = (e: PointerEvent) => {
      const g = live.current
      if (!g || e.pointerId !== g.id) return
      g.upDx = Math.round(Math.abs(e.clientX - g.x) + Math.abs(e.clientY - g.y))
      g.open = false
      g.dur = Math.round(performance.now() - g.t0)
      flush()
      live.current = null
      stopRaf()
    }
    const cancel = (e: PointerEvent) => {
      const g = live.current
      if (!g || e.pointerId !== g.id) return
      g.cancel = true
      g.open = false
      g.dur = Math.round(performance.now() - g.t0)
      flush()
      live.current = null
      stopRaf()
    }
    const lost = (e: PointerEvent) => {
      const g = live.current
      if (!g || e.pointerId !== g.id) return
      g.lost = true
      if (g.lostAt == null) g.lostAt = g.moves
    }
    const native = () => {
      const g = live.current
      if (!g) return
      g.nativeDrag = true
    }

    window.addEventListener('pointerdown', down, true)
    window.addEventListener('pointermove', move, true)
    window.addEventListener('pointerup', up, true)
    window.addEventListener('pointercancel', cancel, true)
    window.addEventListener('lostpointercapture', lost, true)
    window.addEventListener('dragstart', native, true)
    return () => {
      window.removeEventListener('pointerdown', down, true)
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('pointerup', up, true)
      window.removeEventListener('pointercancel', cancel, true)
      window.removeEventListener('lostpointercapture', lost, true)
      window.removeEventListener('dragstart', native, true)
      stopRaf()
    }
  }, [])

  const vv = window.visualViewport
  const rows: string[] = shot
    ? [
      `#${shot.n} ${shot.type} id${shot.id}${shot.primary ? '' : ' NONPRIMARY'} btn${shot.button} ${shot.open ? 'live' : `${shot.dur}ms`}`,
      `moves ${shot.moves}  maxgap ${shot.maxGap}ms  rate ${shot.dur > 0 ? Math.round((shot.moves * 1000) / shot.dur) : 0}/s`,
      `frames ${shot.frames}  slow>32ms ${shot.slow}`,
      `capture held ${shot.held}/${shot.moves}${shot.lostAt != null ? `  LOST at move ${shot.lostAt}` : ''}${shot.lost ? '  lostpointercapture' : ''}`,
      `${shot.cancel ? 'POINTERCANCEL  ' : ''}${shot.nativeDrag ? 'dragstart  ' : ''}up-vs-lastmove ${shot.upDx}px`,
    ]
    : ['press and drag anything']

  return (
    <div
      className="fixed left-1 bottom-1 z-[99999] pointer-events-none select-none rounded bg-black/80 px-2 py-1 font-mono text-[9px] leading-[13px] text-lime-300"
      style={{ maxWidth: '60vw' }}
    >
      {rows.map((r, i) => <div key={i}>{r}</div>)}
      <div className="text-lime-300/60">
        {`dpr ${window.devicePixelRatio} vvscale ${vv ? Math.round(vv.scale * 100) / 100 : '-'} vw ${Math.round(window.innerWidth)} cores ${navigator.hardwareConcurrency ?? '-'}`}
      </div>
    </div>
  )
}
