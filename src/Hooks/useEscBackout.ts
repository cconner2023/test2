import { useEffect, useRef } from 'react'

export function useEscBackout(active: boolean, onBack: () => void) {
    const onBackRef = useRef(onBack)
    onBackRef.current = onBack
    useEffect(() => {
        if (!active) return
        const handler = (e: Event) => {
            e.preventDefault()
            onBackRef.current()
        }
        window.addEventListener('hotkey:esc', handler)
        return () => window.removeEventListener('hotkey:esc', handler)
    }, [active])
}
