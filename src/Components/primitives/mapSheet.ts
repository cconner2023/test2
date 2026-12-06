export const MAP_SHEET_VH = 50
export const MAP_SHEET_BODY_PX = 4 * 48
export const MAX_LIFT_VH = 60
export const SHEET_LIFT_TRANSFORM = (heightVar: string) =>
  `translateY(calc(-1 * min(${MAX_LIFT_VH}svh, max(0px, var(${heightVar}, 0px) + 0.5rem - var(--rest-bottom, 0px)))))`
