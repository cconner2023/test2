import type { LocalPropertyLocation } from '../../Types/PropertyTypes'

interface PropertyBreadcrumbProps {
  parentId: string | null
  locations: LocalPropertyLocation[]
  rootLabel: string
  onNavigate: (locationId: string | null) => void
  className?: string
}

export function PropertyBreadcrumb({
  parentId,
  locations,
  rootLabel,
  onNavigate,
  className = '',
}: PropertyBreadcrumbProps) {
  const parent = parentId ? locations.find((l) => l.id === parentId) ?? null : null
  const label = parent ? parent.name : rootLabel

  return (
    <button
      type="button"
      onClick={() => onNavigate(parent ? parent.id : null)}
      className={`block max-w-full truncate text-left text-[10pt] text-tertiary hover:text-primary active:scale-95 transition-all ${className}`}
    >
      {label}
    </button>
  )
}
