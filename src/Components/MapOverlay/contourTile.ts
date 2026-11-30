import { addProtocol } from 'maplibre-gl';
import { fetchTileBlob, type TileTheme } from './ThemedTileLayer';

export const DEM_TILE_URL = 'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png';
export const DEM_MAX_ZOOM = 15;
const PX = 256;
const STEP = 2;
const N = PX / STEP + 1;

interface SourceCoords {
  z: number;
  x: number;
  y: number;
  ox: number;
  oy: number;
  span: number;
}

function sourceCoords(z: number, x: number, y: number): SourceCoords {
  const dz = Math.max(0, z - DEM_MAX_ZOOM);
  const k = 1 << dz;
  const span = PX / k;
  return { z: z - dz, x: x >> dz, y: y >> dz, ox: (x % k) * span, oy: (y % k) * span, span };
}

function decodeTerrarium(img: CanvasImageSource): Float32Array | null {
  const c = document.createElement('canvas');
  c.width = PX;
  c.height = PX;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, PX, PX);
  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, PX, PX).data;
  } catch {
    return null;
  }
  const out = new Float32Array(PX * PX);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) {
    out[i] = data[p] * 256 + data[p + 1] + data[p + 2] / 256 - 32768;
  }
  return out;
}

export function contourInterval(z: number): number {
  if (z <= 8) return 500;
  if (z === 9) return 250;
  if (z <= 11) return 100;
  if (z === 12) return 50;
  if (z === 13) return 40;
  if (z === 14) return 20;
  if (z <= 16) return 10;
  return 5;
}

function drawContourLines(ctx: CanvasRenderingContext2D, heights: Float32Array, src: SourceCoords, colors: TileTheme, z: number): void {
  const scale = src.span / PX;
  const grid = new Float32Array(N * N);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = Math.max(0, Math.min(PX - 1.001, src.ox + i * STEP * scale - 0.5));
      const y = Math.max(0, Math.min(PX - 1.001, src.oy + j * STEP * scale - 0.5));
      const x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0, k = y0 * PX + x0;
      const a = heights[k], b = heights[k + 1], c = heights[k + PX], d = heights[k + PX + 1];
      grid[j * N + i] = a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
    }
  }
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < grid.length; i++) { if (grid[i] < lo) lo = grid[i]; if (grid[i] > hi) hi = grid[i]; }
  const iv = contourInterval(z);
  const minor = new Path2D(), major = new Path2D();
  for (let lv = Math.max(0, Math.ceil(lo / iv) * iv); lv <= hi; lv += iv) {
    const path = Math.round(lv / iv) % 5 === 0 ? major : minor;
    for (let j = 0; j < N - 1; j++) {
      for (let i = 0; i < N - 1; i++) {
        const a = grid[j * N + i], b = grid[j * N + i + 1], c = grid[(j + 1) * N + i + 1], e = grid[(j + 1) * N + i];
        const x0 = i * STEP, y0 = j * STEP;
        const pts: number[] = [];
        if ((a > lv) !== (b > lv)) pts.push(x0 + (STEP * (lv - a)) / (b - a), y0);
        if ((b > lv) !== (c > lv)) pts.push(x0 + STEP, y0 + (STEP * (lv - b)) / (c - b));
        if ((e > lv) !== (c > lv)) pts.push(x0 + (STEP * (lv - e)) / (c - e), y0 + STEP);
        if ((a > lv) !== (e > lv)) pts.push(x0, y0 + (STEP * (lv - a)) / (e - a));
        if (pts.length === 4) {
          path.moveTo(pts[0], pts[1]); path.lineTo(pts[2], pts[3]);
        } else if (pts.length === 8) {
          const order = a > lv ? [0, 6, 2, 4] : [0, 2, 4, 6];
          path.moveTo(pts[order[0]], pts[order[0] + 1]); path.lineTo(pts[order[1]], pts[order[1] + 1]);
          path.moveTo(pts[order[2]], pts[order[2] + 1]); path.lineTo(pts[order[3]], pts[order[3] + 1]);
        }
      }
    }
  }
  const fg = colors.foreground;
  ctx.lineCap = 'round';
  ctx.strokeStyle = `rgba(${fg[0]},${fg[1]},${fg[2]},0.16)`;
  ctx.lineWidth = 0.8;
  ctx.stroke(minor);
  ctx.strokeStyle = `rgba(${fg[0]},${fg[1]},${fg[2]},0.4)`;
  ctx.lineWidth = 1.3;
  ctx.stroke(major);
}

const themes = new Map<string, TileTheme>();
let ready = false;

async function loadContourTile(url: string, signal: AbortSignal): Promise<ImageBitmap> {
  const m = url.match(/^contour:\/\/([^/]+)\/(\d+)\/(\d+)\/(\d+)/);
  const theme = m ? themes.get(m[1]) : undefined;
  if (!m || !theme) throw new Error('unknown contour tile');
  const z = +m[2], x = +m[3], y = +m[4];
  const src = sourceCoords(z, x, y);
  const canvas = document.createElement('canvas');
  canvas.width = PX;
  canvas.height = PX;
  const ctx = canvas.getContext('2d');
  const blob = await fetchTileBlob(DEM_TILE_URL.replace('{z}', String(src.z)).replace('{x}', String(src.x)).replace('{y}', String(src.y)), signal);
  if (blob && ctx) {
    try {
      const bmp = await createImageBitmap(blob);
      const heights = decodeTerrarium(bmp);
      bmp.close();
      if (heights) drawContourLines(ctx, heights, src, theme, z);
    } catch {
      return createImageBitmap(canvas);
    }
  }
  return createImageBitmap(canvas);
}

export function contourTileUrl(theme: TileTheme): string {
  if (!ready) {
    ready = true;
    addProtocol('contour', async (params, abort) => ({ data: await loadContourTile(params.url, abort.signal) }));
  }
  const key = theme.foreground.join('.');
  themes.set(key, theme);
  return `contour://${key}/{z}/{x}/{y}`;
}
