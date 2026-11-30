import type { WaypointType } from '../../Types/MapOverlayTypes';
import { resolveColor } from '../../Types/MapOverlayTypes';

interface WaypointIconProps {
  type: WaypointType;
  color: string;
  size?: number;
  selected?: boolean;
}

const KNOWN_TYPES: WaypointType[] = [
  'circle', 'cross', 'triangle',
  'friendly', 'enemy', 'neutral',
  'lz', 'pz', 'dz',
  'ccp', 'axp', 'obj', 'rally',
  'hazard', 'target', 'supply', 'vehicle', 'medic', 'comms',
];

function normalize(type: string | undefined): WaypointType {
  return (KNOWN_TYPES as string[]).includes(type ?? '') ? (type as WaypointType) : 'circle';
}

/**
 * Feature colours reach this markup from imported GPX/KML files and from overlays
 * other clinic members sync, and the markup is injected as HTML (L.divIcon,
 * dangerouslySetInnerHTML). Anything that isn't a plain hex, rgb(a) or theme var()
 * becomes the default, so a crafted colour can't close the style attribute.
 */
const SAFE_COLOR = /^(#[0-9a-f]{3,8}|var\(--[a-z0-9-]{1,64}\)|rgba?\(\s*[\d.]+%?(\s*,\s*[\d.]+%?){2,3}\s*\))$/i;
export function safeCssColor(color: unknown): string {
  return typeof color === 'string' && SAFE_COLOR.test(color.trim()) ? color.trim() : 'var(--color-themeblue2)';
}

const RING = 'M12 4.5a7.5 7.5 0 100 15 7.5 7.5 0 100-15z';

const GLYPHS: Record<WaypointType, { d: string; t?: string; dash?: boolean }> = {
  circle: { d: 'M12 7a5 5 0 100 10 5 5 0 100-10z M12 11.4v1.2' },
  cross: { d: 'M12 5v14 M5 12h14' },
  triangle: { d: 'M12 4.5l8 14H4z' },
  friendly: { d: 'M3.5 7h17v10h-17z' },
  enemy: { d: 'M12 3.5l8.5 8.5-8.5 8.5L3.5 12z' },
  neutral: { d: 'M5.5 5.5h13v13h-13z' },
  lz: { d: RING, t: 'H' },
  pz: { d: RING, t: 'P' },
  dz: { d: RING, t: 'D', dash: true },
  ccp: { d: 'M5 5h14v14H5z M12 8.5v7 M8.5 12h7' },
  axp: { d: 'M7.5 4.5h9l4.5 7.5-4.5 7.5h-9L3 12z', t: 'X' },
  obj: { d: `${RING} M12 9a3 3 0 100 6 3 3 0 100-6z` },
  rally: { d: 'M6.5 21V4 M6.5 4.5h11l-3 4 3 4h-11' },
  hazard: { d: 'M12 4l9 16H3z M12 10v4.5 M12 17.2v.3' },
  target: { d: 'M12 3v4 M12 17v4 M3 12h4 M17 12h4 M12 7a5 5 0 100 10 5 5 0 100-10z' },
  supply: { d: 'M3 7.5l9-4.5 9 4.5v9l-9 4.5-9-4.5z M3 7.5l9 4.5 9-4.5 M12 12v9' },
  vehicle: { d: 'M2 7h12v9H2z M14 10h4l3 3v3h-7z M6 19a1.5 1.5 0 100-3 1.5 1.5 0 000 3z M17 19a1.5 1.5 0 100-3 1.5 1.5 0 000 3z' },
  medic: { d: 'M10 4.5h4v5.5h5.5v4H14v5.5h-4V14H4.5v-4H10z' },
  comms: { d: 'M12 21V11 M8.5 7.5a5 5 0 017 0 M5.5 4.5a9.5 9.5 0 0113 0 M12 11a1.5 1.5 0 100-3 1.5 1.5 0 000 3z' },
};

function glyphMarkup(type: WaypointType, x: number, y: number, size: number, color: string): string {
  const g = GLYPHS[type];
  const k = size / 24;
  let s = `<path transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${k.toFixed(4)})" d="${g.d}" fill="none" style="stroke: ${color}" stroke-width="${(1.9 / k > 2.6 ? 2.6 : 1.9 / k).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"${g.dash ? ' stroke-dasharray="3 2.4"' : ''}/>`;
  if (g.t) {
    s += `<text x="${(x + size / 2).toFixed(2)}" y="${(y + size * 0.64).toFixed(2)}" text-anchor="middle" style="fill: ${color}; font: 700 ${(size * 0.38).toFixed(1)}px ui-monospace,monospace; user-select: none">${g.t}</text>`;
  }
  return s;
}

function framedMarkup(type: WaypointType, color: string, size: number, surface: string, selected: boolean): string {
  const c = size / 2;
  const r = selected ? size * 0.4 : size * 0.46;
  const g = r * 1.24;
  let s = '';
  if (selected) s += `<circle cx="${c}" cy="${c}" r="${(size * 0.48).toFixed(2)}" fill="none" style="stroke: ${color}" stroke-width="1.2" opacity="0.45"/>`;
  s += `<circle cx="${c}" cy="${c}" r="${r.toFixed(2)}" style="fill: ${surface}; stroke: ${color}" fill-opacity="0.94" stroke-width="1.4"/>`;
  s += glyphMarkup(type, c - g / 2, c - g / 2, g, color);
  return s;
}

export function WaypointIcon({ type, color, size = 28, selected = false }: WaypointIconProps) {
  const normalized = normalize(type);
  const c = safeCssColor(color);
  const html = selected
    ? framedMarkup(normalized, c, size, 'var(--color-themewhite)', true)
    : glyphMarkup(normalized, size * 0.08, size * 0.08, size * 0.84, c);
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      xmlns="http://www.w3.org/2000/svg"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export function waypointIconSvg(
  type: string | undefined,
  color: string,
  size = 28,
  selected = false,
): string {
  const normalized = normalize(type);
  const surface = safeCssColor(resolveColor('var(--color-themewhite)'));
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">${framedMarkup(normalized, safeCssColor(color), size, surface, selected)}</svg>`;
}

export interface PinElement {
  el: HTMLDivElement;
  anchorX: number;
  anchorY: number;
  topY: number;
}

export function createPinElement(
  type: string | undefined,
  rawColor: string,
  opts: { selected?: boolean; tracking?: boolean; tall?: boolean; label?: string | null; dim?: boolean } = {},
): PinElement {
  const normalized = normalize(type);
  const color = safeCssColor(rawColor);
  const selected = !!opts.selected;
  const D = selected ? 30 : 26;
  const stem = (opts.tall ? 30 : 10) + (selected ? 6 : 0);
  const width = D + 6;
  const height = D + stem + 8;
  const cx = width / 2;
  const cy = D / 2 + 3;
  const gy = height - 3;
  const g = D * 0.62;
  let s = '';
  s += `<line x1="${cx}" y1="${cy + D / 2 - 1}" x2="${cx}" y2="${gy}" style="stroke: ${color}" stroke-width="1.2"/>`;
  s += `<ellipse cx="${cx}" cy="${gy}" rx="3.2" ry="1.7" style="fill: ${color}"/>`;
  if (selected) s += `<circle cx="${cx}" cy="${cy}" r="${D / 2 + 2}" fill="none" style="stroke: ${color}" stroke-width="1" opacity="0.5"/>`;
  s += `<circle cx="${cx}" cy="${cy}" r="${D / 2 - 1}" style="fill: var(--color-themewhite); stroke: ${color}" fill-opacity="0.92" stroke-width="${selected ? 1.8 : 1.3}"/>`;
  s += glyphMarkup(normalized, cx - g / 2, cy - g / 2, g, color);
  if (opts.tracking) {
    s += `<circle cx="${(cx + D * 0.36).toFixed(1)}" cy="${(cy - D * 0.36).toFixed(1)}" r="3.4" style="fill: ${color}; stroke: var(--color-themewhite)" stroke-width="1.5"/>`;
  }
  const el = document.createElement('div');
  el.className = `map-pin${selected ? ' is-selected' : ''}${opts.dim ? ' is-dim' : ''}`;
  el.style.width = `${width}px`;
  el.style.height = `${height}px`;
  el.innerHTML = `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" style="overflow: visible">${s}</svg>`;
  if (opts.label) {
    const lab = document.createElement('span');
    lab.className = 'map-pin-label';
    lab.style.left = `${cx + D / 2 + 4}px`;
    lab.style.top = `${cy}px`;
    lab.style.color = color;
    lab.textContent = opts.label;
    el.appendChild(lab);
  }
  return { el, anchorX: cx, anchorY: gy, topY: cy - D / 2 };
}

export function createReticleElement(rawColor: string): HTMLDivElement {
  const color = safeCssColor(rawColor);
  const el = document.createElement('div');
  el.className = 'map-reticle';
  el.innerHTML = `<svg width="72" height="72" viewBox="-36 -36 72 72" xmlns="http://www.w3.org/2000/svg">
    <circle r="7" fill="none" style="stroke: ${color}" stroke-width="1.6"/>
    <circle r="17" fill="none" style="stroke: ${color}" stroke-width="1" opacity="0.45"/>
    <circle r="28" fill="none" style="stroke: ${color}" stroke-width="1" stroke-dasharray="1.5 4" opacity="0.4"/>
    <g class="map-reticle-spin"><path d="M17 0A17 17 0 0 1 4.4 16.4 M-8.5 14.7A17 17 0 0 1 -15.9 -6 M-4.4 -16.4A17 17 0 0 1 13 -11" fill="none" style="stroke: ${color}" stroke-width="2.4" stroke-linecap="round"/></g>
    <g class="map-reticle-ticks" style="stroke: ${color}" stroke-width="1.2"><path d="M21 0h8 M-21 0h-8 M0 21v8 M0 -21v-8"/></g>
  </svg>`;
  return el;
}

export function createCalloutElement(
  lines: { text: string; tone?: 'title' | 'muted' }[],
  side: 'left' | 'right',
  rawColor: string,
): HTMLDivElement {
  const color = safeCssColor(rawColor);
  const el = document.createElement('div');
  el.className = `map-callout is-${side}`;
  const leader = side === 'right'
    ? `<path d="M0 0 L34 -34 H156" fill="none" style="stroke: ${color}" stroke-width="1"/><circle cx="156" cy="-34" r="2.5" style="fill: ${color}"/>`
    : `<path d="M0 0 L-34 -34 H-156" fill="none" style="stroke: ${color}" stroke-width="1"/><circle cx="-156" cy="-34" r="2.5" style="fill: ${color}"/>`;
  el.innerHTML = `<svg class="map-callout-leader" width="1" height="1" style="overflow: visible">${leader}</svg>`;
  const box = document.createElement('div');
  box.className = 'map-callout-text';
  for (const l of lines) {
    const d = document.createElement('div');
    d.className = l.tone === 'title' ? 'is-title' : 'is-muted';
    d.textContent = l.text;
    box.appendChild(d);
  }
  el.appendChild(box);
  return el;
}
