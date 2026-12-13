import { useAutoAnimate } from '@formkit/auto-animate/react'
import type { AutoAnimateOptions } from '@formkit/auto-animate'

export const ANIMATION_CONFIG = {
  default: {
    duration: 300,
    easing: 'ease-in-out',
  } as AutoAnimateOptions,

  fast: {
    duration: 200,
    easing: 'ease-in-out',
  } as AutoAnimateOptions,

  slow: {
    duration: 400,
    easing: 'ease-in-out',
  } as AutoAnimateOptions,
} as const

export function useAppAnimate<T extends HTMLElement>(
  speed: keyof typeof ANIMATION_CONFIG = 'default'
) {
  return useAutoAnimate<T>(ANIMATION_CONFIG[speed])
}
