import { createContext } from 'react'

export const Z = {
  AUTH: 30,     // full-screen auth shells (login, lock, ack) — base layer; pickers opened from within must render above
  TOAST: 40,    // notifications, banners
  SHEET: 50,    // bottom drawer / action sheet
  MODAL: 70,    // centered card modals
  POPOVER: 80,  // anchor-based pickers (above modals so they nest)
  TOUR: 90,     // tour spotlight
  CALL: 100,    // full-screen call UI — above everything (publishes its own ceiling so in-call dialogs stack)
} as const

/** Headroom an overlay reserves above its backdrop z for its own card content.
 *  Used both as the per-depth bump and as the safety gap a child overlay clears. */
export const STACK_BUMP = 30

export const OverlayStackContext = createContext(0)

export interface DrawerTravel { offset: number; dragging: boolean; dismissing: boolean }
export const DrawerTravelContext = createContext<DrawerTravel | null>(null)
