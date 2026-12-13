export interface Cam {
  x: number
  y: number
  s: number
}

export interface Band {
  l: number
  r: number
  t: number
  b: number
}

export interface Size {
  w: number
  h: number
}

export interface IsoAngles {
  ca: number
  sa: number
  cp: number
  sp: number
}

export const RING_TILT = 0.35
export const MAX_YAW = (36 * Math.PI) / 180
export const MAX_PITCH = (56 * Math.PI) / 180
export const SIN_MAX_PITCH = Math.sin(MAX_PITCH)
export const MIN_SCALE = 1
export const MAX_SCALE = 60
export const TAP_SLOP = 6
export const FILL_X = 0.9
export const FILL_Y = 0.82
export const TARGET_AREA = 0.55

export function isoAngles(t: number): IsoAngles {
  const yaw = MAX_YAW * t
  const pitch = MAX_PITCH * t
  return { ca: Math.cos(yaw), sa: Math.sin(yaw), cp: Math.cos(pitch), sp: Math.sin(pitch) }
}

export interface Frame {
  rect: { x: number; y: number; w: number; h: number }
  z0: number
  z1: number
  targeted?: boolean
  fill?: number
}

export function bandCenter(band: Band): { cx: number; cy: number } {
  return { cx: (band.l + band.r) / 2, cy: (band.t + band.b) / 2 }
}

export function clampScale(s: number): number {
  return Math.max(MIN_SCALE, Math.min(MAX_SCALE, s))
}

export function project(
  x: number,
  y: number,
  z: number,
  cam: Cam,
  a: IsoAngles,
  size: Size,
): [number, number] {
  const dx = x - cam.x
  const dy = y - cam.y
  const rx = dx * a.ca - dy * a.sa
  const ry = dx * a.sa + dy * a.ca
  return [size.w / 2 + rx * cam.s, size.h / 2 + (ry * a.cp - z * a.sp) * cam.s]
}

export function projectPoint(
  x: number,
  y: number,
  z: number,
  cam: Cam,
  a: IsoAngles,
  size: Size,
): string {
  const [px, py] = project(x, y, z, cam, a, size)
  return `${px.toFixed(1)},${py.toFixed(1)}`
}

export function fitFrame(frame: Frame, t: number, band: Band, size: Size): Cam {
  const { rect, z0, z1 } = frame
  const a = isoAngles(t)
  const cx = rect.x + rect.w / 2
  const cy = rect.y + rect.h / 2
  const corners: [number, number][] = []
  for (const z of [z0, z1]) {
    for (const [X, Y] of [
      [rect.x, rect.y],
      [rect.x + rect.w, rect.y],
      [rect.x, rect.y + rect.h],
      [rect.x + rect.w, rect.y + rect.h],
    ]) {
      const dx = X - cx
      const dy = Y - cy
      corners.push([dx * a.ca - dy * a.sa, (dx * a.sa + dy * a.ca) * a.cp - z * a.sp])
    }
  }
  const xs = corners.map(c => c[0])
  const ys = corners.map(c => c[1])
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  const bw = Math.max(maxX - minX, 0.001)
  const bh = Math.max(maxY - minY, 0.001)
  const w = Math.max(band.r - band.l, 1)
  const h = Math.max(band.b - band.t, 1)
  const k = frame.fill ?? 1
  const fit = Math.min((w * FILL_X * k) / bw, (h * FILL_Y * k) / bh)
  const footprint = rect.w * rect.h * a.cp + Math.abs(z1 - z0) * a.sp * bw
  const areaFit = footprint > 1e-9 ? Math.sqrt((TARGET_AREA * w * h) / footprint) : fit
  const tightFit = Math.min(w / bw, h / bh)
  const s = clampScale(frame.targeted ? Math.min(Math.max(fit, areaFit), tightFit) : fit)
  const mx = (maxX + minX) / 2
  const my = (maxY + minY) / 2
  const { cx: bx, cy: by } = bandCenter(band)
  const u = mx - (bx - size.w / 2) / s
  const v = (my - (by - size.h / 2) / s) / Math.max(a.cp, 0.3)
  return {
    x: cx + u * a.ca + v * a.sa,
    y: cy - u * a.sa + v * a.ca,
    s,
  }
}

export function panFrom(from: Cam, dxPx: number, dyPx: number, t: number): { x: number; y: number } {
  const a = isoAngles(t)
  const rx = -dxPx / from.s
  const ry = -dyPx / from.s / Math.max(a.cp, 0.3)
  return {
    x: from.x + rx * a.ca + ry * a.sa,
    y: from.y - rx * a.sa + ry * a.ca,
  }
}

export function niceStep(raw: number): number {
  return Math.pow(2, Math.round(Math.log2(Math.max(raw, 1e-6))))
}

export function lerpScale(from: number, to: number, k: number): number {
  const a = Math.log(Math.max(from, 1e-6))
  const b = Math.log(Math.max(to, 1e-6))
  return Math.exp(a + (b - a) * k)
}

export function springK(dt: number, reduced: boolean): number {
  return reduced ? 1 : 1 - Math.exp(-Math.min(dt, 0.05) * 7)
}

export function settled(cam: Cam, target: Cam): boolean {
  return (
    Math.hypot((target.x - cam.x) * cam.s, (target.y - cam.y) * cam.s) < 0.5 &&
    Math.abs(Math.log(Math.max(target.s, 0.001) / Math.max(cam.s, 0.001))) < 0.002
  )
}
