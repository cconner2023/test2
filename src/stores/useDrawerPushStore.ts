import { create } from 'zustand'

export type DrawerSide = 'left' | 'right'

export interface PushingDrawer {
    id: string
    side: DrawerSide
    width: number
    seq: number
}

interface DrawerPushState {
    stack: PushingDrawer[]
    nextSeq: number
    pushDrawer: (id: string, side: DrawerSide, width: number) => number
    removeDrawer: (id: string) => void
}

export function drawerShift(drawer: PushingDrawer): number {
    return (drawer.side === 'left' ? 1 : -1) * drawer.width
}

export const useDrawerPushStore = create<DrawerPushState>((set, get) => ({
    stack: [],
    nextSeq: 1,
    pushDrawer: (id, side, width) => {
        const seq = get().nextSeq
        set((s) => ({
            stack: [...s.stack.filter((d) => d.id !== id), { id, side, width, seq }],
            nextSeq: seq + 1,
        }))
        return seq
    },
    removeDrawer: (id) => set((s) => ({ stack: s.stack.filter((d) => d.id !== id) })),
}))
