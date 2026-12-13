import { useRef } from 'react'

export function useHeldWhileOpen<T>(isOpen: boolean, live: T): T {
    const held = useRef(live)
    // eslint-disable-next-line react-hooks/refs
    if (isOpen) held.current = live
    // eslint-disable-next-line react-hooks/refs
    return isOpen ? live : held.current
}
