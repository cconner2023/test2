import type { ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import { LoginArt } from './LoginArt'
import { useIsWide } from '@/Hooks/useIsMobile'

export const AUTH_CARD = 'rounded-2xl bg-themewhite2/70 backdrop-blur-md border border-primary/6 overflow-hidden'

export const TAGLINE = 'Medical Knowledge Repository and Operational Network'

export function AuthBackdrop({ className = '' }: { className?: string }) {
  return (
    <div className={`absolute inset-0 overflow-hidden bg-themewhite2 dark:bg-themewhite pointer-events-none ${className}`}>
      <LoginArt className="absolute inset-0 w-full h-full" fade="bottom" fog fogClassName="text-themewhite dark:text-themewhite3" />
      <div className="absolute inset-x-0 bottom-0 h-[55%] bg-linear-to-b from-transparent to-themewhite dark:to-themewhite3" />
    </div>
  )
}

export function ScreenTitle({ title, subtitle, className = '' }: { title?: string; subtitle?: ReactNode; className?: string }) {
  return (
    <div className={`min-w-0 max-w-full ${className}`}>
      {title && <h1 className="text-[24pt] leading-tight font-semibold tracking-tight text-primary">{title}</h1>}
      {subtitle && <p className="mt-1 text-[10pt] text-secondary">{subtitle}</p>}
    </div>
  )
}

export function BrandMark({ className = '' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <g transform="translate(20,20)">
        <rect x="-3" y="-11" width="6" height="22" rx="1.5" className="fill-themeblue3 dark:fill-themeblue1" />
        <rect x="-3" y="-11" width="6" height="22" rx="1.5" className="fill-themeblue3 dark:fill-themeblue1" transform="rotate(60)" />
        <rect x="-3" y="-11" width="6" height="22" rx="1.5" className="fill-themeblue3 dark:fill-themeblue1" transform="rotate(120)" />
      </g>
    </svg>
  )
}

export function Disclaimer({ className = '' }: { className?: string }) {
  return (
    <p className={`text-center leading-relaxed mx-auto ${className}`}>
      Not affiliated with or endorsed by the Department of Defense. Clinical references derived from publicly available U.S. Army doctrine.
    </p>
  )
}

export function AuthHeader({ title, subtitle, small = false, className = '' }: { title?: string; subtitle?: ReactNode; small?: boolean; className?: string }) {
  return (
    <div className={`relative isolate overflow-x-clip flex flex-col items-center text-center ${className}`}>
      <div aria-hidden="true" className="absolute -z-10 -inset-x-10 -inset-y-6 rounded-full bg-themewhite2 dark:bg-themewhite opacity-90 blur-2xl" />
      <BrandMark className={`mb-2 transition-all duration-300 ease-out ${small ? 'w-10 h-10' : 'w-16 h-16'}`} />
      <ScreenTitle title={title} subtitle={subtitle} />
    </div>
  )
}

export function AuthShell({ title, subtitle, smallMark = false, onBack, children }: {
  title?: string
  subtitle?: ReactNode
  smallMark?: boolean
  onBack?: () => void
  children: ReactNode
}) {
  const isWide = useIsWide()
  const desktopSubtitle = subtitle === TAGLINE ? null : subtitle
  return (
    <div className="fixed inset-0 z-30 bg-themewhite dark:bg-themewhite3 overflow-x-hidden overflow-y-auto flex flex-col lg:flex-row lg:overflow-hidden lg:pt-[var(--sat)]"
      style={{ paddingBottom: 'var(--sab)' }}>

      <header className="hidden lg:flex absolute z-10 left-4 top-[calc(var(--sat)+1rem)] items-center gap-3">
        <BrandMark className="shrink-0 w-10 h-10" />
        <p className="text-[10pt] text-secondary leading-snug max-w-[220px]">
          {TAGLINE}
        </p>
      </header>

      <aside className="relative overflow-hidden hidden lg:flex lg:w-[45%] shrink-0 flex-col justify-end px-12 py-10 bg-linear-to-r from-themewhite2 from-45% to-themewhite dark:from-themewhite dark:to-themewhite3">
        {isWide && <LoginArt className="absolute inset-0 w-full h-full pointer-events-none" fog />}
        <Disclaimer className="relative max-w-sm text-[9pt] text-tertiary" />
      </aside>

      {!isWide && <AuthBackdrop className="lg:hidden" />}

      {onBack && (
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="lg:hidden absolute left-3 top-[calc(var(--sat)+0.75rem)] z-10 w-9 h-9 rounded-full flex items-center justify-center text-primary active:scale-95 transition-all"
        >
          <ArrowLeft size={20} />
        </button>
      )}

      <section className="relative lg:hidden mt-auto px-5 pb-5"
        style={{ paddingTop: 'calc(var(--sat) + 3.5rem)' }}>
        <AuthHeader title={title} subtitle={subtitle} small={smallMark} />
      </section>

      <div className="relative mb-auto flex flex-col items-center px-5 pt-0 pb-8 lg:mb-0 lg:justify-start lg:flex-1 lg:min-w-0 lg:min-h-0 lg:h-full lg:overflow-y-auto lg:py-12 lg:px-12">
        <div className="relative w-full max-w-sm lg:max-w-[400px] lg:my-auto">
          {(title || desktopSubtitle) && (
            <ScreenTitle title={title} subtitle={desktopSubtitle} className="hidden lg:block mb-6" />
          )}
          {children}
          <Disclaimer className="mt-6 max-w-xs text-[10pt] text-secondary lg:hidden" />
        </div>
      </div>
    </div>
  )
}
