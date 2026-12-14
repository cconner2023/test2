import { useEffect, useRef } from 'react'

const stack: { current: () => void }[] = []

function onEsc(e: Event) {
    const top = stack[stack.length - 1]
    if (!top) return
    e.preventDefault()
    top.current()
}

export function useEscBackout(active: boolean, onBack: () => void) {
    const onBackRef = useRef(onBack)
    onBackRef.current = onBack
    useEffect(() => {
        if (!active) return
        const entry = onBackRef
        if (stack.length === 0) window.addEventListener('hotkey:esc', onEsc)
        stack.push(entry)
        return () => {
            const i = stack.lastIndexOf(entry)
            if (i >= 0) stack.splice(i, 1)
            if (stack.length === 0) window.removeEventListener('hotkey:esc', onEsc)
        }
    }, [active])
}
