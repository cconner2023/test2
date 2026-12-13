import { createContext } from 'react'

export const Z = {
  AUTH: 30,
  TOAST: 40,
  SHEET: 50,
  MODAL: 70,
  POPOVER: 80,
  TOUR: 90,
  CALL: 100,
  UPDATE: 110,
  BOOT: 10050,
} as const

export const SHEET_FLOAT = {
  INSET: '0.625rem',
  RADIUS: '1.625rem',
  PUCK_RADIUS: '1.5rem',
  SKIN: 'bg-themewhite3/85 backdrop-blur-[18px] backdrop-saturate-[1.3] border border-primary/10',
  SHADOW: '0 -20px 40px -20px rgba(0, 0, 0, 0.45), 0 4px 30px rgba(0, 0, 0, 0.12)',
} as const

export const STACK_BUMP = 30

export const OverlayStackContext = createContext(0)

export interface DrawerTravel { offset: number; dragging: boolean; dismissing: boolean }
export const DrawerTravelContext = createContext<DrawerTravel | null>(null)
