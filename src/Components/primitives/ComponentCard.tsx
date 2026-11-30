import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, ChevronLeft } from 'lucide-react'
import { DesktopChrome, PillButton } from '@/Components/primitives/HeaderPill'
import { GlassBand } from '@/Components/primitives/GlassBand'
import { DrawerTravelContext, type DrawerTravel } from '@/Components/primitives/BaseOverlay'
import { useNavigationStore } from '@/stores/useNavigationStore'
import { SHELL_HOST_ID, useShellStore } from '@/stores/useShellStore'

export const SHELL_HEADER_H = 'calc(var(--sat, 0px) + 3.75rem)'
const PARTIAL_TOP = 'calc(var(--sat, 0px) + 3.75rem + 4px)'
const ROW_H = 58
const BAR_H = 74
const BAR_GRAIN = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0.09 0"/></filter><rect width="100%" height="100%" filter="url(#n)"/></svg>',
)}")`
const SLIDE_MS = 550
const DISMISS_PULL = 120
export const SPRING = 'cubic-bezier(.34,1.36,.5,1)'
const EASE = 'cubic-bezier(.22,1,.36,1)'

export interface ShellCardApi {
  sheet: HTMLDivElement | null
  body: HTMLDivElement | null
  bar: HTMLDivElement | null
  barOwner: string | null
  claimBar: (id: string) => () => void
  isFull: boolean
  setFull: (v: boolean) => void
  pullHandlers: {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => void
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => void
    onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => void
  }
}

export const ShellCardContext = createContext<ShellCardApi | null>(null)
export const useShellCard = () => useContext(ShellCardContext)

type Phase = 'in' | 'enter' | 'out-right' | 'out-down'

interface ComponentCardProps {
  isVisible: boolean
  onClose: () => void
  title: string
  actions?: ReactNode
  leftContent?: ReactNode
  showBack?: boolean
  onBack?: () => void
  extraRow?: ReactNode
  actionsFill?: boolean
  glass?: boolean
  children: ReactNode | ((close: () => void) => ReactNode)
}

type Keyboard = { top: number; bottom: number } | null

function useKeyboardViewport(active: boolean): Keyboard {
  const [kb, setKb] = useState<Keyboard>(null)
  useEffect(() => {
    const vv = window.visualViewport
    if (!active || !vv) { setKb(null); return }
    let base = vv.height
    let baseWidth = window.innerWidth
    const fit = () => {
      if (window.innerWidth !== baseWidth) { baseWidth = window.innerWidth; base = vv.height }
      base = Math.max(base, vv.height, document.documentElement.clientHeight)
      if (base - vv.height <= 80) { setKb((p) => (p ? null : p)); return }
      const top = Math.max(0, vv.offsetTop)
      const bottom = Math.max(0, window.innerHeight - vv.offsetTop - vv.height)
      setKb((p) => (p && p.top === top && p.bottom === bottom ? p : { top, bottom }))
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

const hostMoving = () =>!!document.getElementById(SHELL_HOST_ID)?.style.transform

export function ComponentCard({
  isVisible, onClose, title, actions, leftContent, showBack, onBack, extraRow, actionsFill, glass = false, children,
}: ComponentCardProps) {
  const id = useId()
  const [host, setHost] = useState<HTMLElement | null>(null)
  const [mounted, setMounted] = useState(isVisible)
  const [phase, setPhase] = useState<Phase>('enter')
  const [full, setFullState] = useState(false)
  const [drag, setDrag] = useState<{ top: number; pull: number } | null>(null)
  const [sheet, setSheet] = useState<HTMLDivElement | null>(null)
  const [bar, setBar] = useState<HTMLDivElement | null>(null)
  const [body, setBody] = useState<HTMLDivElement | null>(null)
  const [barOwner, setBarOwner] = useState<string | null>(null)
  const barClaims = useRef<string[]>([])
  const partialRef = useRef<HTMLDivElement>(null)
  const closingRef = useRef(false)
  const visibleRef = useRef(isVisible)
  const onCloseRef = useRef(onClose)
  const timers = useRef<number[]>([])
  visibleRef.current = isVisible
  onCloseRef.current = onClose

  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)) }
  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  const isMobile = useNavigationStore((s) => s.isMobile)
  useLayoutEffect(() => { setHost(document.getElementById(SHELL_HOST_ID)) }, [isMobile])

  const setFull = useCallback((v: boolean) => { setFullState(v) }, [])

  const requestClose = useCallback((dir: 'right' | 'down' = 'right') => {
    if (closingRef.current) return
    closingRef.current = true
    const entry = useShellStore.getState().cards.find((c) => c.id === id)
    useShellStore.getState().remove(id)
    setPhase(dir === 'down' ? 'out-down' : 'out-right')
    later(() => {
      onCloseRef.current()
      later(() => {
        if (!visibleRef.current) return
        closingRef.current = false
        if (entry) useShellStore.getState().upsert(entry)
        setPhase('in')
      }, 80)
    }, SLIDE_MS)
  }, [id])

  useLayoutEffect(() => {
    if (isVisible) {
      closingRef.current = false
      setFullState(false)
      setDrag(null)
      setMounted(true)
      if (hostMoving() || useNavigationStore.getState().isMenuOpen) {
        setPhase('in')
      } else {
        setPhase('enter')
        const raf = requestAnimationFrame(() => requestAnimationFrame(() => setPhase('in')))
        return () => cancelAnimationFrame(raf)
      }
      return
    }
    if (!mounted) return
    if (closingRef.current) {
      closingRef.current = false
      setMounted(false)
      return
    }
    const t = window.setTimeout(() => {
      const others = useShellStore.getState().cards.some((c) => c.id !== id)
      if (others || hostMoving() || useNavigationStore.getState().isMenuOpen) {
        setMounted(false)
        return
      }
      setPhase('out-right')
      later(() => { if (!visibleRef.current) setMounted(false) }, SLIDE_MS)
    }, 0)
    return () => clearTimeout(t)
  }, [isVisible]) // eslint-disable-line react-hooks/exhaustive-deps

  const upsert = useShellStore((s) => s.upsert)
  const remove = useShellStore((s) => s.remove)
  useEffect(() => {
    if (!isVisible || !mounted || closingRef.current) return
    upsert({ id, title, close: () => requestClose('right') })
  }, [isVisible, mounted, title, id, upsert, requestClose])
  useEffect(() => {
    if (!isVisible) remove(id)
  }, [isVisible, id, remove])
  useEffect(() => () => remove(id), [id, remove])

  const claimBar = useCallback((owner: string) => {
    barClaims.current = [...barClaims.current.filter((o) => o !== owner), owner]
    setBarOwner(owner)
    return () => {
      barClaims.current = barClaims.current.filter((o) => o !== owner)
      setBarOwner(barClaims.current[barClaims.current.length - 1] ?? null)
    }
  }, [])

  const pullRef = useRef<{ y0: number; base: number; partial: number; pos: number; pointerId: number } | null>(null)
  const partialPx = () => partialRef.current?.offsetHeight ?? 64

  const onPointerDown = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return
    if ((e.target as Element).closest('button, a, input, textarea, select, [role="button"]')) return
    const partial = partialPx()
    const base = full ? 0 : partial
    pullRef.current = { y0: e.clientY, base, partial, pos: base, pointerId: e.pointerId }
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* pointer gone */ }
  }, [full])

  const onPointerMove = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    const p = pullRef.current
    if (!p || e.pointerId !== p.pointerId) return
    const pos = Math.max(0, p.base + e.clientY - p.y0)
    p.pos = pos
    if (Math.abs(pos - p.base) < 4 && !drag) return
    setDrag({ top: Math.min(pos, p.partial), pull: Math.max(0, pos - p.partial) })
  }, [drag])

  const release = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    const p = pullRef.current
    if (!p || e.pointerId !== p.pointerId) return
    pullRef.current = null
    if (!drag) return
    const { pos, base, partial } = p
    if (pos - partial > DISMISS_PULL) {
      setDrag({ top: partial, pull: pos - partial })
      requestAnimationFrame(() => {
        setDrag(null)
        requestClose('down')
      })
      return
    }
    setDrag(null)
    setFull(base === 0 ? pos < 60 : pos < partial - 40)
  }, [drag, requestClose, setFull])

  const pullHandlers = { onPointerDown, onPointerMove, onPointerUp: release, onPointerCancel: release }

  const kb = useKeyboardViewport(mounted && !!host)

  if (!mounted || !host) return null

  const hasBar = !!barOwner
  const close = () => requestClose('right')
  const content = typeof children === 'function' ? children(close) : children
  const rowHeight = full ? SHELL_HEADER_H : `${ROW_H}px`
  const transform = phase === 'enter' || phase === 'out-right'
    ? 'translateX(105%)'
    : phase === 'out-down'
      ? 'translateY(110%)'
      : drag && drag.pull > 0 ? `translateY(${drag.pull}px)` : 'none'
  const baseTop = drag ? `${drag.top}px` : full ? '0px' : PARTIAL_TOP
  const rootStyle: CSSProperties = {
    top: kb ? `calc(${baseTop} + ${kb.top}px)` : baseTop,
    bottom: kb ? kb.bottom : 0,
    transform,
    transition: drag ? 'none' : kb ? `transform ${SLIDE_MS}ms ${EASE}` : `transform ${SLIDE_MS}ms ${EASE}, top 500ms ${SPRING}`,
    willChange: drag || phase !== 'in' ? 'transform, top' : 'auto',
    ...(kb ? { '--sab': '0px' } : {}),
  } as CSSProperties
  const sheetRadius = full ? '0 0 30px 30px' : hasBar ? '28px 28px 30px 30px' : '28px 28px 0 0'
  const bodyVars = {
    '--sat': '0px',
    ...(glass ? {} : { '--drawer-header-h': '0px' }),
    ...(hasBar ? { '--sab': '0px' } : {}),
  } as CSSProperties

  const api: ShellCardApi = { sheet, body, bar, barOwner, claimBar, isFull: full, setFull, pullHandlers }
  const travel: DrawerTravel = {
    offset: drag?.pull ?? 0,
    dragging: !!drag,
    dismissing: phase === 'out-down' || phase === 'out-right',
  }

  return createPortal(
    <ShellCardContext.Provider value={api}>
    <DrawerTravelContext.Provider value={travel}>
      <div ref={partialRef} aria-hidden className="absolute top-0 left-0 w-0 pointer-events-none" style={{ height: PARTIAL_TOP }} />
      <div
        role="dialog"
        aria-label={title}
        className="absolute inset-x-0 pointer-events-auto overflow-hidden"
        style={{
          ...rootStyle,
          borderRadius: full ? 0 : '28px 28px 0 0',
          ...(hasBar ? {
            backgroundImage: `${BAR_GRAIN}, linear-gradient(to bottom, var(--color-themeblue3) calc(100% - ${BAR_H}px - var(--sab, 0px) - 30px), var(--color-themewhite) 100%)`,
            backgroundSize: '160px 160px, 100% 100%',
            backgroundRepeat: 'repeat, no-repeat',
          } : {}),
        }}
      >
        <div
          ref={setSheet}
          className={`absolute inset-x-0 top-0 bg-themewhite overflow-hidden text-primary border-themeblue3 ${full ? 'border-x border-b' : 'border'}`}
          style={{
            bottom: hasBar ? `calc(${BAR_H}px + var(--sab, 0px))` : 0,
            borderRadius: sheetRadius,
            boxShadow: hasBar ? '0 8px 18px -8px rgba(0,0,0,.35)' : '0 -6px 24px rgba(0,0,0,.08)',
            transition: `border-radius 400ms ${EASE}`,
            ...(glass ? { '--drawer-header-h': rowHeight } : {}),
          } as CSSProperties}
        >
          <div
            {...pullHandlers}
            className="absolute inset-x-0 top-0 z-[5] flex items-end gap-1 px-2.5 pb-1 cursor-grab"
            style={{ height: rowHeight, touchAction: 'none', transition: drag ? 'none' : `height 500ms ${SPRING}` }}
          >
            {glass && <GlassBand edge="top" className="inset-0" />}
            <div
              aria-hidden
              className="absolute left-1/2 top-[7px] -ml-[19px] w-[38px] h-[5px] rounded-full bg-tertiary/25"
              style={{ opacity: full ? 0 : 1, transition: 'opacity 250ms' }}
            />
            <DesktopChrome>
              <div className="flex items-center gap-0.5 min-w-0">
                {full && <PillButton icon={ChevronDown} onClick={() => setFull(false)} label="Collapse" />}
                {showBack && onBack && <PillButton icon={ChevronLeft} onClick={onBack} label="Go back" />}
                {leftContent}
              </div>
              <div className={`flex-1 min-w-0 flex items-center gap-0.5 ${actionsFill ? '' : 'justify-end'}`}>
                {actions}
              </div>
            </DesktopChrome>
          </div>
          <div
            className="absolute inset-x-0 bottom-0 flex flex-col overflow-hidden"
            style={{ ...bodyVars, top: glass ? 0 : rowHeight, transition: drag ? 'none' : `top 500ms ${SPRING}` }}
          >
            {extraRow && <div {...pullHandlers} className="shrink-0 cursor-grab" style={{ touchAction: 'none' }}>{extraRow}</div>}
            <div ref={setBody} className="relative flex-1 min-h-0 flex flex-col">{content}</div>
          </div>
        </div>
        {hasBar && (
          <div
            ref={setBar}
            className="absolute inset-x-0 bottom-0 flex items-center justify-center"
            style={{ height: `calc(${BAR_H}px + var(--sab, 0px))`, paddingBottom: 'var(--sab, 0px)' }}
          />
        )}
      </div>
    </DrawerTravelContext.Provider>
    </ShellCardContext.Provider>,
    host,
  )
}
