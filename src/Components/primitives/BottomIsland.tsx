import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { SPRING, useShellCard } from '@/Components/primitives/ComponentCard'
import { GlassBand } from '@/Components/primitives/GlassBand'
import { ISLAND_RADIUS, PAD, RAIL_GLASS, SliderRail, THUMB, type SliderStop } from '@/Components/primitives/SliderRail'

interface BottomIslandProps {
  stops?: SliderStop[]
  activeId?: string | null
  onSelect?: (id: string) => void
  children?: ReactNode
  /** Island extension — a control at the far end of the rail, inside the same
   *  shell past a hairline, that is NOT a slider stop: a drag along the track can
   *  never reach it. See AddFab tone="island" tray={false}. */
  trail?: ReactNode
  fab?: ReactNode
  z?: string
  barClassName?: string
  role?: string
  ariaLabel?: string
  glass?: boolean
  maxVisible?: number
  stopNoun?: string
}

export function BottomIsland({
  stops,
  activeId = null,
  onSelect,
  children,
  trail,
  fab,
  z = 'z-20',
  barClassName = '',
  role,
  ariaLabel,
  glass = false,
  maxVisible,
  stopNoun,
}: BottomIslandProps) {
  const card = useShellCard()
  const ownerId = useId()
  const inBar = !!card && !!stops && !!onSelect
  const claimBar = card?.claimBar
  useEffect(() => {
    if (!inBar || !claimBar) return
    return claimBar(ownerId)
  }, [inBar, claimBar, ownerId])

  const ownsBar = inBar && card!.barOwner === ownerId
  const body = ownsBar ? card!.body : null
  const prevActive = useRef(activeId)
  const running = useRef<Animation[]>([])
  useLayoutEffect(() => {
    const prev = prevActive.current
    prevActive.current = activeId
    if (!body || !stops || prev === activeId || prev == null || activeId == null) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const from = stops.findIndex(s => s.id === prev)
    const to = stops.findIndex(s => s.id === activeId)
    if (from < 0 || to < 0) return
    running.current.forEach(a => a.cancel())
    const dx = to > from ? 24 : -24
    running.current = [
      body.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 }),
      body.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 450, easing: SPRING }),
    ]
  }, [activeId, body, stops])

  if (inBar) {
    const n = stops!.length
    const spacing = n > 1 ? Math.max(44, Math.min(96, (window.innerWidth - 80 - THUMB) / (n - 1))) : undefined
    return (
      <>
        {ownsBar && card!.bar && createPortal(
          <SliderRail
            stops={stops!}
            activeId={activeId}
            onSelect={onSelect!}
            orientation="horizontal"
            role={role ?? 'tablist'}
            label={ariaLabel ?? 'View'}
            maxVisible={maxVisible}
            stopNoun={stopNoun}
            tone="bar"
            spacing={spacing}
            trail={trail}
            className="-mt-3"
          />,
          card!.bar,
        )}
        {fab && card!.sheet && createPortal(
          <div className={`absolute bottom-0 inset-x-0 flex flex-col items-center justify-end ${z} pointer-events-none pb-4`}>
            <div aria-hidden style={{ height: THUMB + 2 * PAD }} />
            {fab}
          </div>,
          card!.sheet,
        )}
      </>
    )
  }

  return (
    <div className={`absolute bottom-0 inset-x-0 flex flex-col items-center justify-end ${z} pointer-events-none pb-[calc(1rem+var(--sab,0px))] ${glass ? 'pt-8' : 'pt-4'}`}>
      {glass && <GlassBand edge="bottom" surface="raised" className="inset-0" />}
      {stops && onSelect ? (
        <SliderRail
          stops={stops}
          activeId={activeId}
          onSelect={onSelect}
          orientation="horizontal"
          role={role ?? 'tablist'}
          label={ariaLabel ?? 'View'}
          maxVisible={maxVisible}
          stopNoun={stopNoun}
          trail={trail}
          className={`pointer-events-auto ${barClassName}`}
        />
      ) : (
        <div
          role={role}
          aria-label={ariaLabel}
          className={`flex items-center gap-1 pointer-events-auto ${RAIL_GLASS} ${barClassName}`}
          style={{ padding: PAD, minHeight: THUMB + 2 * PAD, borderRadius: ISLAND_RADIUS }}
        >
          {children}
        </div>
      )}
      {fab}
    </div>
  )
}
