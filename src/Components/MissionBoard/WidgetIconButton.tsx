import type { LucideIcon } from 'lucide-react'
import type { MouseEvent } from 'react'
import { TOUCH_HIT } from '@/Components/primitives/HeaderPill'
import { useIsMobile } from '@/Hooks/useIsMobile'

export function WidgetIconButton({ icon: Icon, label, onClick }: {
  icon: LucideIcon
  label: string
  onClick: (e: MouseEvent<HTMLButtonElement>) => void
}) {
  const size = useIsMobile() ? 20 : 16
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`relative w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-tertiary hover:text-primary hover:bg-themeblue2/8 active:scale-95 transition-all ${TOUCH_HIT}`}
    >
      <Icon style={{ width: size, height: size }} />
    </button>
  )
}
