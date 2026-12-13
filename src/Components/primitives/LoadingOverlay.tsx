import { memo } from 'react'
import { useSpring, animated } from '@react-spring/web'
import { HudLoader } from '@/Components/primitives/HudLoader'

interface LoadingOverlayProps {
  visible: boolean
  className?: string
  size?: number
  label?: string
  zClassName?: string
}

export const LoadingOverlay = memo(function LoadingOverlay({
  visible,
  className = '',
  size = 140,
  label,
  zClassName = 'z-50',
}: LoadingOverlayProps) {
  const spring = useSpring({
    opacity: visible ? 1 : 0,
    config: { tension: 200, friction: 22 },
  })
  return (
    <animated.div
      className={`absolute inset-0 ${zClassName} flex flex-col items-center justify-center gap-5 bg-themewhite dark:bg-themewhite ${className}`}
      style={{ opacity: spring.opacity, pointerEvents: visible ? 'auto' : 'none' }}
    >
      <HudLoader size={size} />
      {label && (
        <div className="hud-breathe text-[11pt] tracking-[0.25em] text-themeblue2/80 font-semibold">
          {label}
        </div>
      )}
    </animated.div>
  )
})
