import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { useRowDensity } from '@/Components/primitives/rowDensity'

export function RailGroupLabel({ children }: { children: string }) {
  return (
    <div className="shrink-0 px-4 py-2 border-t border-primary/10">
      <p className="text-[10pt] font-medium text-tertiary uppercase tracking-wide">{children}</p>
    </div>
  )
}

export function RailRow({ icon: Icon, label, active, current = false, onClick, trailing }: {
  icon?: LucideIcon
  label: string
  active: boolean
  current?: boolean
  onClick: () => void
  trailing?: ReactNode
}) {
  const { trailingInset } = useRowDensity()
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={current && active ? 'page' : undefined}
      aria-pressed={current ? undefined : active}
      className={`w-full flex items-center gap-3 py-2.5 pl-4 ${trailingInset} text-left transition-colors active:scale-95 border-l-2 ${
        active ? 'bg-themeblue3/8 border-l-themeblue3' : 'border-l-transparent hover:bg-secondary/5'
      }`}
    >
      {Icon && <Icon size={16} className="text-tertiary shrink-0" />}
      <span className="text-[10pt] font-medium text-primary truncate flex-1">{label}</span>
      {trailing}
    </button>
  )
}
