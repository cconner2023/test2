import { memo } from 'react'
import { HudLoader } from '@/Components/primitives/HudLoader'

interface LoadingSpinnerProps {
  size?: 'sm' | 'md' | 'lg'
  label?: string
  className?: string
}

const sizes = { sm: 28, md: 44, lg: 72 }

export const LoadingSpinner = memo(function LoadingSpinner({ size = 'md', label, className = '' }: LoadingSpinnerProps) {
  return (
    <div className={`flex flex-col items-center justify-center ${className}`}>
      <HudLoader size={sizes[size]} />
      {label && <p className="mt-2 text-[10pt] text-tertiary">{label}</p>}
    </div>
  )
})
