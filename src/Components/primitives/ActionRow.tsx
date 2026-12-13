import type { LucideIcon } from 'lucide-react'
import { INSET } from '@/Components/primitives/rowDensity'

export type ActionRowTone = 'default' | 'danger' | 'disabled' | 'success' | 'confirm'

const TONE: Record<ActionRowTone, string> = {
  default:  'text-tertiary',
  danger:   'text-themeredred',
  disabled: 'text-tertiary cursor-default',
  success:  'text-themeblue2',
  confirm:  'text-themegreen',
}

export interface ActionRowProps {
  icon: LucideIcon
  label: string
  onClick?: () => void
  tone?: ActionRowTone
  iconSize?: number
  pad?: string
  press?: string
  divider?: boolean
  className?: string
  href?: string
  external?: boolean
}

export function ActionRow({
  icon: Icon,
  label,
  onClick,
  tone = 'default',
  iconSize = 16,
  pad = `${INSET} py-3`,
  press = 'active:scale-95',
  divider = false,
  className = '',
  href,
  external,
}: ActionRowProps) {
  const cx = `w-full min-w-0 bg-transparent ${pad} text-left text-base md:text-sm flex items-center justify-between gap-3 focus:outline-none transition-all ${press} ${TONE[tone]} ${divider ? 'border-b border-primary/6 last:border-b-0' : ''} ${className}`
  const content = (
    <>
      <span className="truncate">{label}</span>
      <Icon size={iconSize} className="shrink-0" />
    </>
  )

  if (href && tone !== 'disabled') {
    return (
      <a
        href={href}
        onClick={onClick}
        target={external ? '_blank' : undefined}
        rel={external ? 'noopener noreferrer' : undefined}
        title={label}
        className={cx}
      >
        {content}
      </a>
    )
  }
  return (
    <button type="button" disabled={tone === 'disabled'} onClick={onClick} title={label} className={cx}>
      {content}
    </button>
  )
}
