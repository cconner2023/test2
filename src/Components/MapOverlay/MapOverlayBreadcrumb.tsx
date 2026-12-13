interface MapOverlayBreadcrumbProps {
  label: string
  onNavigate: () => void
  className?: string
}

export function MapOverlayBreadcrumb({
  label,
  onNavigate,
  className = '',
}: MapOverlayBreadcrumbProps) {
  return (
    <button
      type="button"
      onClick={onNavigate}
      className={`block max-w-full truncate text-left text-[10pt] text-tertiary hover:text-primary active:scale-95 transition-all ${className}`}
    >
      {label}
    </button>
  )
}
