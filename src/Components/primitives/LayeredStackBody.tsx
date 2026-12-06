import { useRef, useState, useLayoutEffect, useEffect, type ReactNode } from 'react'
import { SearchInput } from '@/Components/primitives/SearchInput'

export function LayeredStackBody({
  frames,
  searchPlaceholder,
}: {
  frames: { key: string; render: (filter?: string) => ReactNode }[]
  /** Set when the TOP screen declared `searchPlaceholder` (host forwards
   *  useStack's resolved value) — renders a pinned search box feeding the top frame. */
  searchPlaceholder?: string
}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const frameRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const [filter, setFilter] = useState('')

  const topIndex = frames.length - 1
  const activeKey = frames[topIndex]?.key

  // Reset the search filter whenever the surfaced frame changes (drill or pop) —
  // a fresh screen starts unfiltered.
  useEffect(() => { setFilter('') }, [activeKey])

  useLayoutEffect(() => {
    const wrap = wrapRef.current
    const active = activeKey ? frameRefs.current.get(activeKey) : null
    if (!wrap || !active) return
    // Height tracks the visible frame (ResizeObserver → also follows in-frame
    // growth: a field revealing, async content landing).
    const apply = () => { wrap.style.height = `${active.offsetHeight}px` }
    apply()
    const ro = new ResizeObserver(apply)
    ro.observe(active)
    // Crossfade the newly-surfaced frame in — opacity only, no translate (see the
    // left-clip note above).
    active.animate(
      [{ opacity: 0 }, { opacity: 1 }],
      { duration: 200, easing: 'ease-out' },
    )
    return () => ro.disconnect()
  }, [activeKey])

  return (
    <>
      {searchPlaceholder && (
        // Sticky so it stays put while a long list scrolls under it (the host scroll
        // region owns the overflow). bg matches the Sheet/overlay card surface.
        <div className="sticky top-0 z-10 px-4 pt-1 pb-1 border-b border-primary/6 bg-themewhite3/15 backdrop-blur-[18px] backdrop-saturate-[1.3]">
          <SearchInput value={filter} onChange={setFilter} placeholder={searchPlaceholder} />
        </div>
      )}
      <div
        ref={wrapRef}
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
              // Hidden frames stay MOUNTED (state preserved) but contribute no layout.
              style={isTop ? undefined : { display: 'none' }}
            >
              {/* Only the visible frame consumes the live search filter; hidden
                  frames render with '' (they aren't being searched). */}
              {f.render(isTop ? filter : '')}
            </div>
          )
        })}
      </div>
    </>
  )
}
