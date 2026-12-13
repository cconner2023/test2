
const pt = (r: number, a: number, cx = 100, cy = 100): [number, number] => [
  cx + r * Math.cos((a * Math.PI) / 180),
  cy + r * Math.sin((a * Math.PI) / 180),
]

export function arc(r: number, a0: number, a1: number) {
  const [x0, y0] = pt(r, a0)
  const [x1, y1] = pt(r, a1)
  const large = Math.abs(a1 - a0) > 180 ? 1 : 0
  const sweep = a1 > a0 ? 1 : 0
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} ${sweep} ${x1.toFixed(2)} ${y1.toFixed(2)}`
}

export function sector(r0: number, r1: number, a0: number, a1: number) {
  const [ox0, oy0] = pt(r1, a0)
  const [ox1, oy1] = pt(r1, a1)
  const [ix1, iy1] = pt(r0, a1)
  const [ix0, iy0] = pt(r0, a0)
  const large = Math.abs(a1 - a0) > 180 ? 1 : 0
  return [
    `M ${ox0.toFixed(2)} ${oy0.toFixed(2)}`,
    `A ${r1} ${r1} 0 ${large} 1 ${ox1.toFixed(2)} ${oy1.toFixed(2)}`,
    `L ${ix1.toFixed(2)} ${iy1.toFixed(2)}`,
    `A ${r0} ${r0} 0 ${large} 0 ${ix0.toFixed(2)} ${iy0.toFixed(2)}`,
    'Z',
  ].join(' ')
}

export interface HudOrbit { dur: number; dir: 1 | -1; dim: string[]; bright: string[] }
export interface HudSweep { dur: number; dir: 1 | -1; d: string; opacity: number }

export const HUD_GROUPS: HudOrbit[] = [
  { dur: 25, dir: 1, dim: [arc(84, -30, 95)], bright: [arc(90, 60, 10)] },
  { dur: 24, dir: 1, dim: [arc(80, -30, 1)], bright: [arc(76, 60, 180)] },
  { dur: 16, dir: -1, dim: [arc(70, 160, 270)], bright: [arc(65, 50, 67)] },
  { dur: 12, dir: -1, dim: [arc(46, 80, 0)], bright: [arc(40, 80, 180)] },
]

export const HUD_SWEEPS: HudSweep[] = [
  { dur: 4.5, dir: -1, d: sector(24, 40, 70, 135), opacity: 0.16 },
  { dur: 3.4, dir: 1, d: sector(30, 80, -130, -40), opacity: 0.18 },
  { dur: 6, dir: -1, d: sector(50, 82, 30, 95), opacity: 0.14 },
  { dur: 9, dir: 1, d: sector(58, 82, 135, 235), opacity: 0.1 },
  { dur: 12, dir: 1, d: sector(76, 100, -55, 85), opacity: 0.08 },
  { dur: 5.2, dir: 1, d: sector(44, 64, 195, 240), opacity: 0.15 },
  { dur: 8, dir: -1, d: sector(34, 58, 105, 205), opacity: 0.12 },
]

export const STAR_SCALE = 1.9

export const HUD_STYLE = {
  dimWidth: 3.5,
  dimOpacity: 0.5,
  briWidth: 3.5,
  briOpacity: 0.7,
  glow: [
    { offset: '0%', opacity: 0.16 },
    { offset: '60%', opacity: 0.04 },
    { offset: '100%', opacity: 0 },
  ],
}


export function hudSplashMarkup(): string {
  const S = HUD_STYLE
  const spin = (dir: 1 | -1, dur: number) =>
    `<g class="hud-spin" style="animation: ${dir === 1 ? 'hudCW' : 'hudCCW'} ${dur}s linear infinite">`
  const stroke = (d: string, cls: string, w: number, o: number) =>
    `<path class="${cls}" d="${d}" fill="none" stroke-width="${w}" stroke-linecap="round" opacity="${o}" />`
  const orbit = (g: HudOrbit) =>
    spin(g.dir, g.dur) +
    g.dim.map(d => stroke(d, 'hud-dim', S.dimWidth, S.dimOpacity)).join('') +
    g.bright.map(d => stroke(d, 'hud-bri', S.briWidth, S.briOpacity)).join('') +
    '</g>'
  const sweep = (s: HudSweep) =>
    spin(s.dir, s.dur) + `<path class="hud-sweep" opacity="${s.opacity}" d="${s.d}" /></g>`
  const star =
    `<g class="hud-breathe"><g transform="translate(100,100) scale(${STAR_SCALE})">` +
    [0, 60, 120]
      .map(r => `<rect class="hud-star" x="-3" y="-11" width="6" height="22" rx="1.5"${r ? ` transform="rotate(${r})"` : ''} />`)
      .join('') +
    '</g></g>'
  const glow =
    '<defs><radialGradient id="hudGlow" cx="50%" cy="50%" r="50%">' +
    S.glow.map(g => `<stop class="hud-glow-stop" offset="${g.offset}" stop-opacity="${g.opacity}" />`).join('') +
    '</radialGradient></defs>' +
    '<circle cx="100" cy="100" r="80" fill="url(#hudGlow)" />'
  return glow + HUD_GROUPS.map(orbit).join('') + HUD_SWEEPS.map(sweep).join('') + star
}
