import { Check } from 'lucide-react'

export function SelectedCheck({ className = '', colorClass = 'text-themeblue2' }: { className?: string; colorClass?: string }) {
  return (
    <Check
      size={14}
      role="img"
      aria-label="Selected"
      className={`shrink-0 ${colorClass} ${className}`}
    />
  )
}
