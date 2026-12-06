import { useEffect, useState, type ReactNode } from 'react'
import { DRAWER_TIMING } from '@/Utilities/constants'

const HOLD_MS = DRAWER_TIMING.UNMOUNT_HOLD

export function DrawerMount({ isVisible, children }: { isVisible: boolean; children: ReactNode }) {
    const [held, setHeld] = useState(false)

    useEffect(() => {
        if (isVisible) {
            setHeld(true)
            return
        }
        if (!held) return
        const t = setTimeout(() => setHeld(false), HOLD_MS)
        return () => clearTimeout(t)
    }, [isVisible, held])

    return isVisible || held ? <>{children}</> : null
}
