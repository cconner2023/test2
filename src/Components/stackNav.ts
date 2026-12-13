import { createContext, type ReactNode } from 'react'

export interface StackNav {
  push: (key: string, params?: unknown) => void
  replace: (key: string, params?: unknown) => void
  pushScreen: (screen: StackScreen, params?: unknown) => void
  pop: () => void
  reset: () => void
  depth: number
}

export interface StackScreen {
  title?: string | ((params: any) => string)
  searchPlaceholder?: string
  render: (params: any, nav: StackNav, filter: string) => ReactNode
  footer?: ReactNode | ((params: any, nav: StackNav) => ReactNode)
  rightFooter?: ReactNode | ((params: any, nav: StackNav) => ReactNode)
  headerActions?: ReactNode | ((params: any, nav: StackNav) => ReactNode)
  headerLeft?: ReactNode | ((params: any, nav: StackNav) => ReactNode)
  onBack?: (nav: StackNav) => void
  maxWidth?: number | string
  previewMaxHeight?: string
  flush?: boolean
}

import { INSET } from '@/Components/primitives/rowDensity'

export type StackPadSurface = 'pane' | 'sheet'

export const STACK_PAD_X: Record<StackPadSurface, string> = { pane: INSET, sheet: INSET }

export const STACK_PAD_BLEED: Record<StackPadSurface, string> = { pane: '-ml-(--inset-l) -mr-(--inset-r)', sheet: '-ml-(--inset-l) -mr-(--inset-r)' }

export const StackPadContext = createContext<StackPadSurface | null>(null)

export const StackNavContext = createContext<StackNav | null>(null)
