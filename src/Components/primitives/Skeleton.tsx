import { useState, useEffect, type CSSProperties } from 'react'
import { INSET } from '@/Components/primitives/rowDensity'

export function Skeleton({ className = '', style }: { className?: string; style?: CSSProperties }) {
  return <div className={`animate-pulse bg-tertiary/10 ${className}`} style={style} />
}

const DEFAULT_DELAY = 140

function useDelayedShow(delay: number): boolean {
  const [show, setShow] = useState(delay === 0)
  useEffect(() => {
    if (delay === 0) return
    const t = setTimeout(() => setShow(true), delay)
    return () => clearTimeout(t)
  }, [delay])
  return show
}

type SkeletonRowVariant = 'icon' | 'avatar' | 'text'

function SkeletonRow({ variant, index }: { variant: SkeletonRowVariant; index: number }) {
  const primary = ['w-1/2', 'w-2/5', 'w-3/5'][index % 3]
  const secondary = ['w-1/3', 'w-1/4', 'w-2/5'][index % 3]
  return (
    <div className={`flex items-center gap-3 ${INSET} py-3`}>
      {variant === 'icon' && <Skeleton className="w-7 h-7 rounded-lg shrink-0" />}
      {variant === 'avatar' && <Skeleton className="w-10 h-10 rounded-full shrink-0" />}
      <div className="flex-1 min-w-0 space-y-1.5">
        <Skeleton className={`h-3 ${primary} rounded-full`} />
        <Skeleton className={`h-2.5 ${secondary} rounded-full`} />
      </div>
      {variant === 'icon' && <Skeleton className="h-2.5 w-10 shrink-0 rounded-full" />}
    </div>
  )
}

export function SkeletonRows({
  count = 3,
  delay = DEFAULT_DELAY,
  variant = 'icon',
  divided = true,
  className = '',
}: {
  count?: number
  delay?: number
  variant?: SkeletonRowVariant
  divided?: boolean
  className?: string
}) {
  const show = useDelayedShow(delay)
  if (!show) return null
  return (
    <div className={`${divided ? 'divide-y divide-tertiary/8' : ''} ${className}`} aria-hidden="true">
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonRow key={i} variant={variant} index={i} />
      ))}
    </div>
  )
}

export function SkeletonSections({
  sections = [3, 2],
  delay = DEFAULT_DELAY,
  variant = 'icon',
  className = '',
}: {
  sections?: number[]
  delay?: number
  variant?: SkeletonRowVariant
  className?: string
}) {
  const show = useDelayedShow(delay)
  if (!show) return null
  return (
    <div className={`space-y-4 ${className}`} aria-hidden="true">
      {sections.map((n, s) => (
        <div key={s}>
          <Skeleton className="h-2.5 w-20 ml-(--inset-l) mb-1 rounded-full" />
          <div className="divide-y divide-tertiary/8">
            {Array.from({ length: n }).map((_, i) => (
              <SkeletonRow key={i} variant={variant} index={i + s} />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
