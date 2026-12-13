import { useState, useRef, useMemo, useLayoutEffect, type ReactNode } from 'react'
import { StackBody } from '@/Components/primitives/StackBody'
import { type StackNav, type StackScreen } from '@/Components/stackNav'

interface Frame { key: string; params: unknown; screen?: StackScreen }

export interface StackController {
  nav: StackNav
  depth: number
  canBack: boolean
  hasScreen: boolean
  title?: string
  onBack?: () => void
  footer?: ReactNode
  rightFooter?: ReactNode
  headerActions?: ReactNode
  headerLeft?: ReactNode
  searchPlaceholder?: string
  screenMaxWidth?: number | string
  screenPreviewMaxHeight?: string
  body: (filter?: string) => ReactNode
  dir: 1 | -1
  frames: { key: string; render: (filter?: string) => ReactNode; flush?: boolean }[]
}

export function useStack({
  isOpen,
  initial,
  screens,
  navRef,
}: {
  isOpen: boolean
  initial: { key: string; params?: unknown }
  screens: Record<string, StackScreen>
  navRef?: React.MutableRefObject<StackNav | null>
}): StackController {
  const [stack, setStack] = useState<Frame[]>([{ key: initial.key, params: initial.params }])
  const [dir, setDir] = useState<1 | -1>(1)
  const adHocId = useRef(0)

  const initialKey = initial.key
  useLayoutEffect(() => {
    if (isOpen) { setStack([{ key: initial.key, params: initial.params }]); setDir(1) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialKey])

  const nav: StackNav = useMemo(() => ({
    push: (key, params) => { setDir(1); setStack(s => [...s, { key, params }]) },
    replace: (key, params) => { setDir(1); setStack(s => [...s.slice(0, -1), { key, params }]) },
    pushScreen: (screen, params) => {
      const key = `__adhoc_${++adHocId.current}`
      setDir(1); setStack(s => [...s, { key, params, screen }])
    },
    pop: () => { setDir(-1); setStack(s => (s.length > 1 ? s.slice(0, -1) : s)) },
    reset: () => { setDir(-1); setStack(s => (s.length > 1 ? [s[0]] : s)) },
    depth: stack.length,
  }), [stack.length])

  useLayoutEffect(() => {
    if (navRef) navRef.current = nav
  }, [navRef, nav])

  const top = stack[stack.length - 1]
  const screen: StackScreen | undefined = top.screen ?? screens[top.key]

  const resolve = <T,>(v: T | ((p: any, n: StackNav) => T)): T =>
    (typeof v === 'function' ? (v as (p: any, n: StackNav) => T)(top.params, nav) : v)

  const canBack = stack.length > 1
  const title = screen
    ? (typeof screen.title === 'function' ? screen.title(top.params) : screen.title)
    : undefined
  const footer = screen ? resolve(screen.footer) : undefined
  const rightFooter = screen ? resolve(screen.rightFooter) : undefined
  const headerActions = screen ? resolve(screen.headerActions) : undefined
  const headerLeft = screen ? resolve(screen.headerLeft) : undefined
  const onBack = screen?.onBack
    ? () => screen.onBack!(nav)
    : (canBack ? nav.pop : undefined)

  const body = (filter = '') =>
    screen ? (
      <StackBody screenKey={top.key} dir={dir} flush={screen.flush}>
        {screen.render(top.params, nav, filter)}
      </StackBody>
    ) : null

  const frames = stack.map((f, i) => {
    const s = f.screen ?? screens[f.key]
    return {
      key: `${f.key}#${i}`,
      render: (filter = '') => (s ? s.render(f.params, nav, filter) : null),
      flush: s?.flush,
    }
  })

  return {
    nav,
    depth: stack.length,
    canBack,
    hasScreen: !!screen,
    title,
    onBack,
    footer,
    rightFooter,
    headerActions,
    headerLeft,
    searchPlaceholder: screen?.searchPlaceholder,
    screenMaxWidth: screen?.maxWidth,
    screenPreviewMaxHeight: screen?.previewMaxHeight,
    body,
    dir,
    frames,
  }
}
