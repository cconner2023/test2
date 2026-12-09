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
  onResultClick: (result: SearchResultType) => boolean | void
  onClose?: () => void
}

interface ShellSearchState {
  takeover: ShellSearchTakeover | null
  register: (takeover: ShellSearchTakeover) => void
  clear: (id: string) => void
}

export const useShellSearchStore = create<ShellSearchState>((set) => ({
  takeover: null,
  register: (takeover) => set({ takeover }),
  clear: (id) => set((s) => (s.takeover?.id === id ? { takeover: null } : s)),
}))
