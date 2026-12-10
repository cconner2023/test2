import { useContext, useEffect, useLayoutEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { XCircle, AlertTriangle, CheckCircle2, HelpCircle, type LucideIcon } from 'lucide-react'
import { Z, OverlayStackContext, STACK_BUMP } from '@/Components/primitives/BaseOverlay'
import { Scrim } from '@/Components/primitives/Scrim'
import { Sheet } from '@/Components/primitives/Sheet'
import { useOverlay } from '@/Hooks/useOverlay'
import { useIsMobile } from '@/Hooks/useIsMobile'

interface ConfirmDialogProps {
  visible: boolean
  title: string
  subtitle?: string
  confirmLabel?: string
  cancelLabel?: string
  variant?: 'danger' | 'warning' | 'success' | 'primary'
  processing?: boolean
  processingLabel?: string
  onConfirm?: () => void
  onCancel: () => void
  /** When true, renders as a read-only notification (single dismiss button). */
  notifyOnly?: boolean
  /** Auto-dismiss after N ms. Meaningful only with notifyOnly. */
  autoDismissMs?: number
  /** Bump above default Z.MODAL when launched from inside a popover/overlay at a higher tier. */
  zIndex?: number
  /** When provided, renders a required text field between subtitle and buttons.
   * Confirm is gated until the value is non-empty. Ignored when notifyOnly. */
  inputValue?: string
  onInputChange?: (value: string) => void
  inputPlaceholder?: string
  icon?: LucideIcon
  children?: ReactNode
}

const variantStyles = {
  danger: {
    confirmBtn: 'bg-themeredred',
    cancelText: 'text-themeredred',
    cancelBorder: 'border-themeredred/40',
    inputFocus: 'focus:border-themeredred/40',
    icon: 'text-themeredred',
    iconBg: 'bg-themeredred/15',
    Icon: XCircle,
  },
  warning: {
    confirmBtn: 'bg-themeyellow',
    cancelText: 'text-themeyellow',
    cancelBorder: 'border-themeyellow/40',
    inputFocus: 'focus:border-themeyellow/40',
    icon: 'text-themeyellow',
    iconBg: 'bg-themeyellow/15',
    Icon: AlertTriangle,
  },
  success: {
    confirmBtn: 'bg-themegreen',
    cancelText: 'text-themegreen',
    cancelBorder: 'border-themegreen/40',
    inputFocus: 'focus:border-themegreen/40',
    icon: 'text-themegreen',
    iconBg: 'bg-themegreen/15',
    Icon: CheckCircle2,
  },
  primary: {
    confirmBtn: 'bg-themeblue2',
    cancelText: 'text-themeblue2',
    cancelBorder: 'border-themeblue2/40',
    inputFocus: 'focus:border-themeblue2/40',
    icon: 'text-themeblue2',
    iconBg: 'bg-themeblue2/15',
    Icon: HelpCircle,
  },
} as const

function useAppRect(enabled: boolean) {
  const [rect, setRect] = useState<DOMRect | null>(null)
  useLayoutEffect(() => {
    const el = enabled ? document.getElementById('app-drawer-root') : null
    if (!el) {
      setRect(null)
      return
    }
    const measure = () => setRect(el.getBoundingClientRect())
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [enabled])
  return rect
}

function DialogCard({ isOpen, onClose, zIndex, children }: { isOpen: boolean; onClose: () => void; zIndex: number; children: ReactNode }) {
  const { mounted, open } = useOverlay(isOpen)
  const parentCeiling = useContext(OverlayStackContext)
  const appRect = useAppRect(mounted)

  if (!mounted) return null

  const effectiveZ = Math.max(zIndex, parentCeiling)
  const box = appRect
    ? { position: 'fixed' as const, top: appRect.top, left: appRect.left, width: appRect.width, height: appRect.height }
    : null

  return createPortal(
    <OverlayStackContext.Provider value={effectiveZ + STACK_BUMP}>
      <Scrim progress={open ? 1 : 0} zIndex={effectiveZ} onClick={onClose} />
      <div
        className={`${box ? '' : 'fixed inset-0'} flex items-center justify-center pointer-events-none px-6`}
        style={{ ...box, zIndex: effectiveZ + 1 }}
      >
        <div
          className={`pointer-events-auto w-full bg-themewhite3 rounded-2xl surface-shadow flex flex-col surface-motion ${
            open ? '' : 'surface-hidden-below'
          }`}
          style={{ maxWidth: 400, maxHeight: '85dvh' }}
          role="dialog"
          aria-modal="true"
        >
          <div className="flex-1 overflow-y-auto min-h-0">{children}</div>
        </div>
      </div>
    </OverlayStackContext.Provider>,
    document.body,
  )
}

export function ConfirmDialog({
  visible,
  title,
  subtitle,
  confirmLabel = 'Delete',
  cancelLabel,
  variant = 'danger',
  processing,
  processingLabel = 'Processing...',
  onConfirm,
  onCancel,
  notifyOnly,
  autoDismissMs,
  zIndex = Z.MODAL,
  inputValue,
  onInputChange,
  inputPlaceholder,
  icon,
  children,
}: ConfirmDialogProps) {
  const isMobile = useIsMobile()
  const styles = variantStyles[variant]
  const Icon = icon ?? styles.Icon
  const resolvedCancelLabel = cancelLabel ?? (notifyOnly ? 'Dismiss' : 'Cancel')
  const hasInput = !notifyOnly && !!onInputChange
  const inputBlocked = hasInput && (inputValue ?? '').trim() === ''

  useEffect(() => {
    if (!visible || !notifyOnly || !autoDismissMs) return
    const t = setTimeout(onCancel, autoDismissMs)
    return () => clearTimeout(t)
  }, [visible, notifyOnly, autoDismissMs, onCancel])

  const body = (
    <div className="px-6 py-5 flex flex-col">
      <div className="flex justify-center mb-4">
        <div className={`w-10 h-10 rounded-full flex items-center justify-center ${styles.iconBg}`}>
          <Icon className={`w-5 h-5 ${styles.icon}`} />
        </div>
      </div>

      <p className="text-sm font-semibold text-primary text-center mb-1">{title}</p>
      {subtitle && (
        <p className="text-[10pt] text-tertiary text-center leading-relaxed mb-5">{subtitle}</p>
      )}
      {!subtitle && !children && <div className="mb-5" />}

      {children && <div className={`${subtitle ? '' : 'mt-3'} mb-5`}>{children}</div>}

      {hasInput && (
        <textarea
          value={inputValue ?? ''}
          onChange={(e) => onInputChange?.(e.target.value)}
          placeholder={inputPlaceholder}
          rows={3}
          autoFocus
          className={`w-full mb-5 px-3.5 py-2.5 rounded-xl bg-tertiary/5 border border-tertiary/15 text-sm text-primary placeholder:text-tertiary resize-none focus:outline-none ${styles.inputFocus}`}
        />
      )}

      <div className="flex flex-col gap-3">
        {!notifyOnly && (
          <button
            onClick={onConfirm}
            disabled={processing || inputBlocked}
            className={`w-full py-2 rounded-full text-[11pt] font-medium text-white active:scale-95 transition-all ${styles.confirmBtn} ${processing || inputBlocked ? 'opacity-60' : ''}`}
          >
            {processing ? processingLabel : confirmLabel}
          </button>
        )}
        <button
          onClick={onCancel}
          disabled={processing}
          className={`w-full py-2 rounded-full text-[11pt] font-medium active:scale-95 transition-all ${styles.cancelText} border ${styles.cancelBorder}`}
        >
          {resolvedCancelLabel}
        </button>
      </div>
    </div>
  )

  if (isMobile) {
    return (
      <Sheet isOpen={visible} onClose={onCancel} hideClose zIndex={zIndex}>
        {body}
      </Sheet>
    )
  }

  return (
    <DialogCard isOpen={visible} onClose={onCancel} zIndex={zIndex}>
      {body}
    </DialogCard>
  )
}
