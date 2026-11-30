import { useRef, useLayoutEffect, type ReactNode } from 'react'

export function StackBody({ screenKey, dir, children }: { screenKey: string; dir: 1 | -1; children: ReactNode }) {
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
    // Slide + fade the new screen's content in from the nav direction.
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
      style={{ overflow: 'hidden', transition: 'height 260ms cubic-bezier(0.22, 0.61, 0.36, 1)' }}
    >
      <div ref={innerRef} key={screenKey}>
        {children}
      </div>
    </div>
  )
}
