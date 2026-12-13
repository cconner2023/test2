import { useRef, useState, useLayoutEffect, useEffect, useContext, type ReactNode } from 'react'
import { StackPadContext, STACK_PAD_X, STACK_PAD_BLEED } from '@/Components/stackNav'
import { SearchInput } from '@/Components/primitives/SearchInput'

export function LayeredStackBody({
  frames,
  searchPlaceholder,
}: {
  frames: { key: string; render: (filter?: string) => ReactNode; flush?: boolean }[]
  searchPlaceholder?: string
}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const frameRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const [filter, setFilter] = useState('')
  const pad = useContext(StackPadContext)

  const topIndex = frames.length - 1
  const activeKey = frames[topIndex]?.key

  useEffect(() => { setFilter('') }, [activeKey])

  useLayoutEffect(() => {
    const wrap = wrapRef.current
    const active = activeKey ? frameRefs.current.get(activeKey) : null
    if (!wrap || !active) return
    const apply = () => { wrap.style.height = `${active.offsetHeight}px` }
    apply()
    const ro = new ResizeObserver(apply)
    ro.observe(active)
    active.animate(
      [{ opacity: 0 }, { opacity: 1 }],
      { duration: 200, easing: 'ease-out' },
    )
    return () => ro.disconnect()
  }, [activeKey])

  return (
    <>
      {searchPlaceholder && (
        <div className="pt-1 pb-1 border-b border-primary/6">
          <SearchInput value={filter} onChange={setFilter} placeholder={searchPlaceholder} />
        </div>
      )}
      <div
        ref={wrapRef}
        className={pad ? STACK_PAD_BLEED[pad] : undefined}
        style={{ overflow: 'hidden', transition: 'height 260ms cubic-bezier(0.22, 0.61, 0.36, 1)' }}
      >
        {frames.map((f, i) => {
          const isTop = i === topIndex
          return (
            <div
              key={f.key}
              ref={(el) => {
                if (el) frameRefs.current.set(f.key, el)
                else frameRefs.current.delete(f.key)
              }}
              className={pad && !f.flush ? STACK_PAD_X[pad] : undefined}
              style={isTop ? undefined : { display: 'none' }}
            >
              {f.render(isTop ? filter : '')}
            </div>
          )
        })}
      </div>
    </>
  )
}
