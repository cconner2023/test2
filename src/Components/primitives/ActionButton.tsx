import { RefreshCw, type LucideIcon } from 'lucide-react'
import { useFooterSlot } from '@/Components/primitives/FooterPill'
import { useRowDensity } from '@/Components/primitives/rowDensity'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { ActionRow } from '@/Components/primitives/ActionRow'

export type ActionButtonVariant = 'default' | 'danger' | 'success' | 'confirm'

interface ActionButtonProps {
  icon: LucideIcon
  label: string
  onClick?: () => void
  variant?: ActionButtonVariant
  iconSize?: number
  href?: string
  external?: boolean
  busy?: boolean
}

const STYLES: Record<ActionButtonVariant, string> = {
  default:  'bg-themeblue2/8 text-primary active:scale-95',
  danger:   'bg-themeredred/8 text-themeredred active:scale-95',
  success:  'bg-themeblue2 text-white active:scale-95',
  confirm:  'bg-themegreen text-white active:scale-95',
}

export function ActionButton({ icon: Icon, label, onClick, variant = 'default', iconSize, href, external, busy }: ActionButtonProps) {
  const slot = useFooterSlot()
  const row = useRowDensity()
  const asRow = slot === 'row'

  if (slot === 'header' && !href) {
    return (
      <PillButton
        icon={Icon}
        iconSize={iconSize}
        label={label}
        onClick={() => onClick?.()}
        busy={busy}
        variant={variant === 'danger' ? 'danger' : 'default'}
        accent={variant === 'confirm' || variant === 'success' ? 'success' : undefined}
      />
    )
  }

  if (asRow) {
    return (
      <ActionRow
        icon={Icon}
        label={label}
        onClick={onClick}
        tone={variant}
        iconSize={iconSize ?? (row.isMobile ? 22 : 20)}
        pad={`${row.insetL} ${row.trailingInset} ${row.isMobile ? 'py-3.5' : 'py-2.5'}`}
        press={row.press}
        href={href}
        external={external}
        busy={busy}
      />
    )
  }

  const className = `w-9 h-9 rounded-full flex items-center justify-center transition-all ${STYLES[variant]} ${busy ? 'pointer-events-none' : ''}`
  const content = busy ? <RefreshCw size={iconSize ?? 16} className="animate-spin" /> : <Icon size={iconSize ?? 16} />
  if (href && !busy) {
    return (
      <a
        href={href}
        onClick={onClick}
        target={external ? '_blank' : undefined}
        rel={external ? 'noopener noreferrer' : undefined}
        aria-label={label}
        title={label}
        className={className}
      >
        {content}
      </a>
    )
  }
  return (
    <button
      disabled={busy}
      aria-busy={busy || undefined}
      onClick={onClick}
      aria-label={label}
      title={label}
      className={className}
    >
      {content}
    </button>
  )
}
