import { createContext } from 'react'

export const Z = {
  AUTH: 30,     // full-screen auth shells (login, lock, ack) — base layer; pickers opened from within must render above
  TOAST: 40,    // notifications, banners
  SHEET: 50,    // bottom drawer / action sheet
  MODAL: 70,    // centered card modals
  POPOVER: 80,  // anchor-based pickers (above modals so they nest)
  TOUR: 90,     // tour spotlight
  CALL: 100,    // full-screen call UI — above everything (publishes its own ceiling so in-call dialogs stack)
  UPDATE: 110,  // service-worker update prompt — mounted outside LockGate, above the call UI and every lock
  BOOT: 10050,  // boot-time blockers that must clear the HTML splash (index.html z-index 9999)
} as const

/** Geometry + skin of the floating bottom sheet card. Any surface that has to read
 *  as a sibling of the sheet (the text-expander accessory bar) uses these so the
 *  inset, radius and glass stay in one place. */
export const SHEET_FLOAT = {
  INSET: '0.625rem',
  RADIUS: '1.625rem',
  PUCK_RADIUS: '1.5rem',
  SKIN: 'bg-themewhite3/85 backdrop-blur-[18px] backdrop-saturate-[1.3] border border-primary/10',
  SHADOW: '0 -20px 40px -20px rgba(0, 0, 0, 0.45), 0 4px 30px rgba(0, 0, 0, 0.12)',
} as const

/** Headroom an overlay reserves above its backdrop z for its own card content.
 *  Used both as the per-depth bump and as the safety gap a child overlay clears. */
export const STACK_BUMP = 30

export const OverlayStackContext = createContext(0)

export interface DrawerTravel { offset: number; dragging: boolean; dismissing: boolean }
export const DrawerTravelContext = createContext<DrawerTravel | null>(null)
