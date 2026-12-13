interface GlassBandProps {
  edge: 'top' | 'bottom'
  surface?: 'content' | 'raised'
  className?: string
}

export function GlassBand({ edge, surface = 'content', className = '' }: GlassBandProps) {
  const mask =
    edge === 'top'
      ? 'linear-gradient(to bottom, black 55%, transparent 100%)'
      : 'linear-gradient(to top, black 55%, transparent 100%)'
  return (
    <div
      aria-hidden
      className={`absolute -z-10 pointer-events-none backdrop-blur-[2px] ${surface === 'raised' ? 'bg-themewhite3/15' : 'bg-themewhite/15'} ${className}`}
      style={{ maskImage: mask, WebkitMaskImage: mask }}
    />
  )
}
