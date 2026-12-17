import type { ReactNode } from 'react'

export function CardWatermark({ children }: { children: ReactNode }) {
    return (
        <div aria-hidden className="absolute -top-2 -left-2 -z-10 opacity-15 pointer-events-none [&>svg]:w-24 [&>svg]:h-24 [&_*]:[vector-effect:non-scaling-stroke] [&_*]:[stroke-width:1.75px]">
            {children}
        </div>
    )
}
