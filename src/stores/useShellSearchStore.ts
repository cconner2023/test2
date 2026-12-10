import { create } from 'zustand'
import type { ReactNode } from 'react'
import type { SearchResultType } from '@/Types/CatTypes'

export interface ShellSearchTakeover {
  id: string
  value: string
  onChange: (value: string) => void
  onSubmit?: () => void
  placeholder?: string
  fieldNode?: ReactNode
  onClear?: () => void
  results: SearchResultType[]
  isSearching?: boolean
  blankState?: ReactNode
  footer?: ReactNode
  hideIcons?: boolean
  onResultClick: (result: SearchResultType) => boolean | void
  onClose?: () => void
}

interface ShellSearchState {
  takeover: ShellSearchTakeover | null
  dismiss: (() => void) | null
  register: (takeover: ShellSearchTakeover) => void
  clear: (id: string) => void
  setDismiss: (fn: (() => void) | null) => void
}

export const useShellSearchStore = create<ShellSearchState>((set) => ({
  takeover: null,
  dismiss: null,
  register: (takeover) => set({ takeover }),
  clear: (id) => set((s) => (s.takeover?.id === id ? { takeover: null } : s)),
  setDismiss: (fn) => set({ dismiss: fn }),
}))
