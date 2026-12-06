import { create } from 'zustand'
import type { ShellSearchScope } from '@/Hooks/search/searchScope'

export interface ShellCard {
  id: string
  title: string
  close: () => void
  searchScope?: ShellSearchScope
}

interface ShellState {
  cards: ShellCard[]
  upsert: (card: ShellCard) => void
  remove: (id: string) => void
}

export const useShellStore = create<ShellState>((set) => ({
  cards: [],
  upsert: (card) => set((s) => {
    const i = s.cards.findIndex((c) => c.id === card.id)
    if (i === -1) return { cards: [...s.cards, card] }
    const cards = s.cards.slice()
    cards[i] = card
    return { cards }
  }),
  remove: (id) => set((s) => ({ cards: s.cards.filter((c) => c.id !== id) })),
}))

export const useTopShellCard = () => useShellStore((s) => s.cards[s.cards.length - 1] ?? null)

export const SHELL_HOST_ID = 'app-shell-host'
