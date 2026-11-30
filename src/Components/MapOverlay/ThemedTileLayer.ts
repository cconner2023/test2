import { addProtocol } from 'maplibre-gl';
import type { ThemeName, ThemeMode } from '../../Utilities/ThemeContext';
import type { TileSource } from '../../lib/mapTileService';
import { getTileFromCache, getTileSource } from '../../lib/mapTileService';

type RGB = [number, number, number];

export interface TileTheme {
  /** Light pixels (land, open areas) map to this color */
  background: RGB;
  /** Dark pixels (roads, labels, boundaries) map to this color */
  foreground: RGB;
  /** Mid-range pixels (water, parks, features) map to this color */
  accent: RGB;
}

const TILE_THEMES: Record<`${ThemeName}-${ThemeMode}`, TileTheme> = {
  'default-light':    { background: [238, 241, 245], foreground: [8,   18,  28 ], accent: [88,  128, 152] },
  'default-dark':     { background: [14,  22,  32 ], foreground: [232, 242, 250], accent: [45,  90,  118] },

  'ironclad-light':   { background: [248, 242, 225], foreground: [38,  28,  15 ], accent: [160, 100, 20 ] },
  'ironclad-dark':    { background: [30,  26,  20 ], foreground: [215, 205, 188], accent: [180, 120, 35 ] },

  'void-light':       { background: [238, 242, 248], foreground: [10,  12,  22 ], accent: [0,   100, 140] },
  'void-dark':        { background: [10,  12,  16 ], foreground: [195, 218, 235], accent: [0,   140, 175] },

  'slipstream-light': { background: [242, 244, 240], foreground: [10,  18,  28 ], accent: [55,  105, 95 ] },
  'slipstream-dark':  { background: [14,  18,  22 ], foreground: [205, 220, 230], accent: [70,  130, 118] },

  'topo-light':       { background: [241, 234, 211], foreground: [28,  24,  12 ], accent: [96,  88,  36 ] },
  'topo-dark':        { background: [12,  16,  10 ], foreground: [220, 212, 188], accent: [164, 148, 76 ] },

  'violet-light':     { background: [250, 247, 253], foreground: [24,  16,  36 ], accent: [100, 60,  160] },
  'violet-dark':      { background: [16,  12,  24 ], foreground: [228, 220, 242], accent: [142, 100, 214] },
};

export function getTileTheme(name: ThemeName, mode: ThemeMode): TileTheme {
  return TILE_THEMES[`${name}-${mode}`] ?? TILE_THEMES[`default-${mode}`];
}

// Backward-compat aliases
export const TILE_THEME_LIGHT: TileTheme = TILE_THEMES['default-light'];
export const TILE_THEME_DARK: TileTheme  = TILE_THEMES['default-dark'];


export function recolorPixels(data: Uint8ClampedArray, colors: TileTheme): void {
  const { background: bg, foreground: fg, accent: ac } = colors;

  for (let i = 0; i < data.length; i += 4) {
    const lum = (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) / 255;

    let r: number, g: number, b: number;

    if (lum < 0.42) {
      // Dark pixels (text, road outlines, labels) → foreground.
      // OSM text is typically #333–#555 (lum 0.20–0.35), not pure black —
      // the old 0.10 threshold was too low and mapped those to accent.
      const t = lum / 0.42;
      r = fg[0] + (ac[0] - fg[0]) * t * 0.20;
      g = fg[1] + (ac[1] - fg[1]) * t * 0.20;
      b = fg[2] + (ac[2] - fg[2]) * t * 0.20;
    } else if (lum < 0.62) {
      // Anti-aliasing / mid-tones → blend fg → ac
      const t = (lum - 0.42) / 0.20;
      r = fg[0] + (ac[0] - fg[0]) * (0.20 + t * 0.80);
      g = fg[1] + (ac[1] - fg[1]) * (0.20 + t * 0.80);
      b = fg[2] + (ac[2] - fg[2]) * (0.20 + t * 0.80);
    } else {
      // Light pixels (land, buildings, roads) → accent to background
      const t = (lum - 0.62) / 0.38;
      r = ac[0] + (bg[0] - ac[0]) * t;
      g = ac[1] + (bg[1] - ac[1]) * t;
      b = ac[2] + (bg[2] - ac[2]) * t;
    }

    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
  }
}

export type TileCacheFn = (z: number, x: number, y: number) => Promise<Blob | null>;

interface ThemedTileConfig {
  source: TileSource;
  theme: TileTheme;
  cache: TileCacheFn | null;
}

const configs = new Map<string, ThemedTileConfig>();
let protocolReady = false;

function blankTile(theme: TileTheme): Promise<ImageBitmap> {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = `rgb(${theme.background[0]},${theme.background[1]},${theme.background[2]})`;
    ctx.fillRect(0, 0, 256, 256);
  }
  return createImageBitmap(c);
}

async function themedBitmap(blob: Blob, cfg: ThemedTileConfig): Promise<ImageBitmap> {
  const bmp = await createImageBitmap(blob);
  if (cfg.source.category !== 'street') return bmp;
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return bmp;
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  try {
    const data = ctx.getImageData(0, 0, c.width, c.height);
    recolorPixels(data.data, cfg.theme);
    ctx.putImageData(data, 0, 0);
  } catch {
    return createImageBitmap(c);
  }
  return createImageBitmap(c);
}

export const TILE_FETCH_TIMEOUT_MS = 12000

type SignalStatics = { any?: (signals: AbortSignal[]) => AbortSignal; timeout?: (ms: number) => AbortSignal }

export async function fetchTileBlob(url: string, signal: AbortSignal, ms = TILE_FETCH_TIMEOUT_MS): Promise<Blob | null> {
  const S = AbortSignal as unknown as SignalStatics
  let combined: AbortSignal
  let cleanup = () => {}
  if (typeof S.any === 'function' && typeof S.timeout === 'function') {
    combined = S.any([signal, S.timeout(ms)])
  } else {
    const ctrl = new AbortController()
    const onAbort = () => ctrl.abort()
    if (signal.aborted) ctrl.abort()
    else signal.addEventListener('abort', onAbort, { once: true })
    const timer = setTimeout(() => ctrl.abort(), ms)
    combined = ctrl.signal
    cleanup = () => { clearTimeout(timer); signal.removeEventListener('abort', onAbort) }
  }
  try {
    const res = await fetch(url, { signal: combined })
    return res.ok ? await res.blob() : null
  } finally {
    cleanup()
  }
}

async function loadThemedTile(url: string, signal: AbortSignal): Promise<ImageBitmap> {
  const m = url.match(/^themed:\/\/([^/]+)\/(\d+)\/(\d+)\/(\d+)/);
  const cfg = m ? configs.get(m[1]) : undefined;
  if (!m || !cfg) throw new Error('unknown themed tile');
  const z = +m[2], x = +m[3], y = +m[4];
  let blob: Blob | null = null;
  if (cfg.source.getBlob) {
    blob = await cfg.source.getBlob(z, x, y).catch(() => null);
    if (!blob) return blankTile(cfg.theme);
  } else if (cfg.cache) {
    blob = await cfg.cache(z, x, y).catch(() => null);
  }
  if (!blob) blob = await fetchTileBlob(cfg.source.url(z, x, y), signal);
  if (!blob) return blankTile(cfg.theme);
  try {
    return await themedBitmap(blob, cfg);
  } catch {
    return blankTile(cfg.theme);
  }
}

export function ensureThemedProtocol(): void {
  if (protocolReady) return;
  protocolReady = true;
  addProtocol('themed', async (params, abort) => ({ data: await loadThemedTile(params.url, abort.signal) }));
}

export function themedTileUrl(opts: {
  basemapId?: string;
  theme: TileTheme;
  overlayId?: string | null;
  useCache?: boolean;
}): string {
  ensureThemedProtocol();
  const source = getTileSource(opts.basemapId);
  const overlayId = opts.useCache ? opts.overlayId ?? null : null;
  const key = [source.id, opts.theme.background.join('.'), opts.theme.foreground.join('.'), opts.theme.accent.join('.'), overlayId ?? '']
    .join('_').replace(/[^a-zA-Z0-9_.-]/g, '-');
  if (!configs.has(key)) {
    configs.set(key, {
      source,
      theme: opts.theme,
      cache: overlayId ? (z, x, y) => getTileFromCache(overlayId, z, x, y, source.id) : null,
    });
  }
  return `themed://${key}/{z}/{x}/{y}`;
}
