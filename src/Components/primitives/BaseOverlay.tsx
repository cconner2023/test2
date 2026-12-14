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

export const SURFACE = {
  GRIP: 'w-9 h-1 rounded-full bg-primary/20',
  PANE_SKIN: 'rounded-2xl bg-themewhite3 border border-primary/15 shadow-xl',
  DIVIDER: 'border-b border-tertiary/10',
  CAPTION: 'truncate text-[9pt] text-tertiary',
  TITLE: {
    sheet: 'truncate text-[13pt] font-semibold text-primary',
    pane: 'truncate text-[10pt] font-semibold text-primary',
    module: 'truncate text-[11pt] font-medium text-primary',
  },
  HEADER_PAD: {
    sheet: 'pt-1 pb-2',
    pane: 'py-2',
  },
} as const

export const STACK_BUMP = 30

export const OverlayStackContext = createContext(0)

export interface DrawerTravel { offset: number; dragging: boolean; dismissing: boolean }
export const DrawerTravelContext = createContext<DrawerTravel | null>(null)
