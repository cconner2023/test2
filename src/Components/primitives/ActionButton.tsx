import type { LucideIcon } from 'lucide-react'
import { useFooterSlot } from '@/Components/primitives/FooterPill'
import { useRowDensity } from '@/Components/primitives/rowDensity'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { ActionRow } from '@/Components/primitives/ActionRow'

export type ActionButtonVariant = 'default' | 'danger' | 'disabled' | 'success' | 'confirm'

interface ActionButtonProps {
  icon: LucideIcon
  label: string
  onClick?: () => void
  variant?: ActionButtonVariant
  iconSize?: number
  /** When set, renders a real `<a href>` instead of a `<button>` — the only form
   *  that reliably launches the OS handler for non-http schemes (`mailto:`/`tel:`)
   *  in the installed PWA shell. See src/lib/mailto.ts. `onClick` still fires (e.g.
   *  to close a menu) without blocking native navigation. Ignored when disabled. */
  href?: string
  external?: boolean
}

/**
 * `success` is blue, not green — it names the active-toggle state, not a commit.
 * Roughly a dozen toggles depend on it, so it can't be repointed. A commit takes
 * `confirm`, which matches `PillButton` accent="success".
 */
const STYLES: Record<ActionButtonVariant, string> = {
  default:  'bg-themeblue2/8 text-primary active:scale-95',
  danger:   'bg-themeredred/8 text-themeredred active:scale-95',
  disabled: 'bg-tertiary/4 text-tertiary cursor-default',
  success:  'bg-themeblue2 text-white active:scale-95',
  confirm:  'bg-themegreen text-white active:scale-95',
}

export function ActionButton({ icon: Icon, label, onClick, variant = 'default', iconSize, href, external }: ActionButtonProps) {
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
        disabled={variant === 'disabled'}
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
        pad={row.isMobile ? `pl-4 ${row.trailingInset} py-3.5` : `pl-3 ${row.trailingInset} py-2.5`}
        press={row.press}
        href={href}
        external={external}
      />
    )
  }

  const className = `w-9 h-9 rounded-full flex items-center justify-center transition-all ${STYLES[variant]}`
  const content = <Icon size={iconSize ?? 16} />
  if (href && variant !== 'disabled') {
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
      disabled={variant === 'disabled'}
      onClick={onClick}
      aria-label={label}
      title={label}
      className={className}
    >
      {content}
    </button>
  )
}
