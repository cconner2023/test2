import { useRef, useLayoutEffect, useContext, type ReactNode } from 'react'
import { StackPadContext, STACK_PAD_X, STACK_PAD_BLEED } from '@/Components/stackNav'

export function StackBody({ screenKey, dir, flush, children }: { screenKey: string; dir: 1 | -1; flush?: boolean; children: ReactNode }) {
  const pad = useContext(StackPadContext)
  const wrapRef = useRef<HTMLDivElement>(null)
  const innerRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const inner = innerRef.current
    const wrap = wrapRef.current
    if (!inner || !wrap) return
    const apply = () => { wrap.style.height = `${inner.offsetHeight}px` }
    apply()
    const ro = new ResizeObserver(apply)
    ro.observe(inner)
    inner.animate(
      [
        { opacity: 0, transform: `translateX(${dir * 14}px)` },
        { opacity: 1, transform: 'translateX(0)' },
      ],
      { duration: 220, easing: 'ease-out' },
    )
    return () => ro.disconnect()
  }, [screenKey, dir])

  return (
    <div
      ref={wrapRef}
      className={pad ? STACK_PAD_BLEED[pad] : undefined}
      style={{ overflow: 'hidden', transition: 'height 260ms cubic-bezier(0.22, 0.61, 0.36, 1)' }}
    >
      <div ref={innerRef} key={screenKey} className={pad && !flush ? STACK_PAD_X[pad] : undefined}>
        {children}
      </div>
    </div>
  )
}
