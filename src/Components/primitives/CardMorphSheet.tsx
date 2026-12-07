import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Scrim } from '@/Components/primitives/Scrim'
import { OverlayStackContext, STACK_BUMP } from '@/Components/primitives/BaseOverlay'
import { LoadingOverlay } from '@/Components/primitives/LoadingOverlay'
import { useShellCard } from '@/Components/primitives/ComponentCard'

const GUTTER = 12
const FADE_MS = 120
const OPEN_MS = 420
const CLOSE_MS = 340
const EASE_OPEN = 'cubic-bezier(.2,.9,.25,1)'
const EASE_CLOSE = 'cubic-bezier(.4,0,.2,1)'
const CARD_RADIUS = 16
const SHEET_RADIUS = 24
const GEO = ['left', 'top', 'width', 'height', 'border-radius']

interface Rect { left: number; top: number; width: number; height: number }

const place = (el: HTMLElement, r: Rect) =>
  Object.assign(el.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` })
const geo = (ms: number, ease: string) => GEO.map(p => `${p} ${ms}ms ${ease}`).join(',')
const later = (ms: number) => new Promise<void>(res => setTimeout(res, ms))

let vvBase = 0
let vvBaseWidth = 0
const keyboardUp = () => {
  const vv = window.visualViewport
  if (!vv) return false
  if (window.innerWidth !== vvBaseWidth) { vvBaseWidth = window.innerWidth; vvBase = vv.height }
  vvBase = Math.max(vvBase, vv.height, document.documentElement.clientHeight)
  return vvBase - vv.height > 80
}

export interface CardMorphSheetProps {
  faceId: string | null
  face: (id: string) => HTMLElement | null
  open: boolean
  onClose: () => void
  label: string
  overlays?: ReactNode
  children: (contentClass: string, hosted: boolean) => ReactNode
  loading?: boolean
  zIndex?: number
}

export function CardMorphSheet({
  faceId, face: faceOf, open, onClose, label, overlays, children, loading = false, zIndex = 1200,
}: CardMorphSheetProps) {
  const [mounted, setMounted] = useState(false)
  const [stage, setStage] = useState<'enter' | 'open' | 'leave'>('enter')
  const [scrimOn, setScrimOn] = useState(false)
  const [seq, setSeq] = useState(0)
  const shellRef = useRef<HTMLDivElement>(null)
  const satRef = useRef<HTMLDivElement>(null)
  const sabRef = useRef<HTMLDivElement>(null)
  const fromRef = useRef<Rect | null>(null)
  const idRef = useRef<string | null>(null)
  const tokenRef = useRef(0)
  const faceRef = useRef(faceOf)
  faceRef.current = faceOf
  const card = useShellCard()
  const host = card?.sheet ?? null

  const measure = (r: DOMRect): Rect => {
    if (!host) return { left: r.left, top: r.top, width: r.width, height: r.height }
    const h = host.getBoundingClientRect()
    const k = h.width / host.offsetWidth || 1
    return { left: (r.left - h.left) / k, top: (r.top - h.top) / k, width: r.width / k, height: r.height / k }
  }

  const full = (): Rect => {
    if (host) return { left: 0, top: 0, width: host.offsetWidth, height: host.offsetHeight }
    const vv = window.visualViewport
    const vh = vv?.height ?? window.innerHeight
    const sat = satRef.current?.offsetHeight ?? 0
    const sab = keyboardUp() ? 0 : sabRef.current?.offsetHeight ?? 0
    return { left: GUTTER, top: (vv?.offsetTop ?? 0) + sat + GUTTER, width: window.innerWidth - GUTTER * 2, height: vh - sat - sab - GUTTER * 2 }
  }

  const faceFor = (id: string | null) => (id ? faceRef.current(id) : null)

  useEffect(() => {
    if (!open || !faceId) return
    const token = ++tokenRef.current
    idRef.current = faceId
    const face = faceFor(faceId)
    void (async () => {
      if (face && face.dataset.morph !== 'hidden') {
        face.dataset.morph = 'out'
        await later(FADE_MS)
      }
      if (token !== tokenRef.current) return
      const r = face?.getBoundingClientRect()
      fromRef.current = r ? measure(r) : null
      setStage('enter')
      setMounted(true)
      setSeq(token)
    })()
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    const el = shellRef.current
    if (!seq || !el) return
    const from = fromRef.current
    el.style.transition = 'none'
    if (from) {
      place(el, from)
      el.style.borderRadius = `${CARD_RADIUS}px`
      el.style.opacity = '1'
      el.style.transform = ''
    } else {
      place(el, full())
      el.style.borderRadius = `${SHEET_RADIUS}px`
      el.style.opacity = '0'
      el.style.transform = 'scale(.96)'
    }
    const face = faceFor(idRef.current)
    if (face) face.dataset.morph = 'hidden'
    void el.offsetHeight
    el.style.transition = from
      ? geo(OPEN_MS, EASE_OPEN)
      : `opacity ${OPEN_MS}ms ${EASE_OPEN}, transform ${OPEN_MS}ms ${EASE_OPEN}`
    place(el, full())
    el.style.borderRadius = host ? '0px' : `${SHEET_RADIUS}px`
    el.style.opacity = '1'
    el.style.transform = ''
    const raf = requestAnimationFrame(() => setScrimOn(true))
    const t = setTimeout(() => {
      if (seq !== tokenRef.current) return
      if (host) {
        el.style.transition = 'none'
        Object.assign(el.style, { left: '0px', top: '0px', width: '100%', height: '100%' })
      }
      setStage('open')
    }, OPEN_MS)
    return () => { cancelAnimationFrame(raf); clearTimeout(t) }
  }, [seq]) // eslint-disable-line react-hooks/exhaustive-deps

  const viewportRect = (): Rect => {
    const vv = window.visualViewport
    const vh = vv?.height ?? window.innerHeight
    const sat = satRef.current?.offsetHeight ?? 0
    return { left: GUTTER, top: (vv?.offsetTop ?? 0) + sat + GUTTER, width: window.innerWidth - GUTTER * 2, height: vh - sat - GUTTER * 2 }
  }

  const exitKeyboard = (el: HTMLElement) => {
    if (!el.dataset.kb) return
    delete el.dataset.kb
    el.style.transition = 'none'
    el.style.position = ''
    el.style.zIndex = '6'
    el.style.borderRadius = '0px'
    el.style.removeProperty('--sat')
    Object.assign(el.style, { left: '0px', top: '0px', width: '100%', height: '100%' })
    for (let a = host?.parentElement ?? null; a && a !== document.body; a = a.parentElement) {
      if (a.scrollTop) a.scrollTop = 0
      if (a.scrollLeft) a.scrollLeft = 0
    }
  }

  useEffect(() => {
    if (stage !== 'open') return
    const vv = window.visualViewport
    const ownsFocus = () => {
      const el = shellRef.current
      const a = document.activeElement
      return !!el && !!a && el.contains(a)
    }
    const fit = () => {
      const el = shellRef.current
      if (!el) return
      el.style.transition = 'none'
      if (!host) { place(el, full()); return }
      if (!keyboardUp() || !ownsFocus()) { exitKeyboard(el); return }
      if (!el.dataset.kb) {
        el.dataset.kb = '1'
        el.style.position = 'fixed'
        el.style.zIndex = String(zIndex + 15)
        el.style.borderRadius = `${SHEET_RADIUS}px`
        el.style.setProperty('--sat', '0px')
      }
      place(el, viewportRect())
    }
    vv?.addEventListener('resize', fit)
    vv?.addEventListener('scroll', fit)
    window.addEventListener('resize', fit)
    const settle = () => requestAnimationFrame(fit)
    document.addEventListener('focusin', settle)
    document.addEventListener('focusout', settle)
    return () => {
      vv?.removeEventListener('resize', fit)
      vv?.removeEventListener('scroll', fit)
      window.removeEventListener('resize', fit)
      document.removeEventListener('focusin', settle)
      document.removeEventListener('focusout', settle)
      const el = shellRef.current
      if (el) exitKeyboard(el)
    }
  }, [stage]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (open) return
    if (!mounted) {
      ++tokenRef.current
      const pending = faceFor(idRef.current)
      if (pending) delete pending.dataset.morph
      return
    }
    const token = ++tokenRef.current
    const id = idRef.current
    setStage('leave')
    void (async () => {
      await later(FADE_MS)
      const el = shellRef.current
      if (token !== tokenRef.current || !el) return
      setScrimOn(false)
      const face = faceFor(id)
      const vr = face?.getBoundingClientRect()
      const onScreen = !!vr && vr.bottom > 0 && vr.top < window.innerHeight
      const r = vr ? measure(vr) : null
      if (host) {
        el.style.transition = 'none'
        place(el, full())
        void el.offsetHeight
      }
      if (r && onScreen) {
        el.style.transition = geo(CLOSE_MS, EASE_CLOSE)
        place(el, r)
        el.style.borderRadius = `${CARD_RADIUS}px`
      } else {
        el.style.transition = `opacity ${CLOSE_MS}ms ease, transform ${CLOSE_MS}ms ease`
        el.style.opacity = '0'
        el.style.transform = 'scale(.96)'
      }
      await later(CLOSE_MS)
      if (token !== tokenRef.current) return
      setMounted(false)
      setSeq(0)
      if (!face) return
      if (!onScreen) { delete face.dataset.morph; return }
      face.dataset.morph = 'in'
      await later(FADE_MS * 2.5)
      if (face.dataset.morph === 'in') delete face.dataset.morph
    })()
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!mounted || !faceId) return null
  const content = stage === 'open' ? 'morph-content-in' : stage === 'leave' ? 'morph-content-out' : 'opacity-0'

  const shell = (
    <div
      ref={shellRef}
      role="dialog"
      aria-label={label}
      className={`${host ? 'absolute' : 'fixed'} flex flex-col bg-themewhite overflow-hidden`}
      style={{ zIndex: host ? 6 : zIndex + 15, boxShadow: host ? '0 18px 44px rgba(0,0,0,0.18)' : '0 18px 44px rgba(0,0,0,0.28)', willChange: 'left, top, width, height' }}
    >
      {children(content, !!(card && host))}
      <LoadingOverlay visible={loading} className={host ? '' : 'rounded-3xl'} />
    </div>
  )

  if (host) {
    return createPortal(
      <OverlayStackContext.Provider value={zIndex + STACK_BUMP}>
        <div ref={satRef} aria-hidden className="absolute top-0 left-0 w-0 pointer-events-none" style={{ height: 'var(--sat, 0px)' }} />
        {shell}
        {overlays}
      </OverlayStackContext.Provider>,
      host,
    )
  }

  return createPortal(
    <OverlayStackContext.Provider value={zIndex + STACK_BUMP}>
      <div ref={satRef} aria-hidden className="fixed top-0 left-0 w-0 pointer-events-none" style={{ height: 'var(--sat, 0px)' }} />
      <div ref={sabRef} aria-hidden className="fixed top-0 left-0 w-0 pointer-events-none" style={{ height: 'env(safe-area-inset-bottom, 0px)' }} />
      <Scrim
        progress={scrimOn ? 1 : 0}
        zIndex={zIndex}
        onClick={onClose}
        transition={`opacity ${scrimOn ? OPEN_MS : CLOSE_MS}ms ${scrimOn ? EASE_OPEN : EASE_CLOSE}`}
      />
      {shell}
      {overlays}
    </OverlayStackContext.Provider>,
    document.body,
  )
}
