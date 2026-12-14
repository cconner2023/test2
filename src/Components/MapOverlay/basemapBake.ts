import { addProtocol } from 'maplibre-gl';
import type { TileTheme } from './ThemedTileLayer';
import { basemapPalette, fetchVectorTile } from './vectorStyle';
import { OFM_MAX_ZOOM } from '../../lib/openFreeMap';
import type { BakeRequest, BakeResponse } from '../../lib/basemapBakeShared';

export const BAKE_TILE_SIZE = 512;
export const BAKE_MAX_ZOOM = 18;

export interface BakeConfig {
  theme: TileTheme;
  hidden: readonly string[];
  labelsOnly: boolean;
}

type Job = { resolve: (b: ImageBitmap) => void; reject: (e: Error) => void };

const configs = new Map<string, BakeConfig>();
const pending = new Map<number, Job>();
let protocolReady = false;
let workers: Worker[] | null = null;
let nextWorker = 0;
let seq = 0;

export function canBake(): boolean {
  return typeof OffscreenCanvas !== 'undefined' && typeof Worker !== 'undefined' && typeof createImageBitmap === 'function';
}

function settle(e: MessageEvent<BakeResponse>): void {
  const data = e.data;
  const job = pending.get(data.id);
  if (!job) {
    if ('bitmap' in data) data.bitmap.close();
    return;
  }
  pending.delete(data.id);
  if ('bitmap' in data) job.resolve(data.bitmap);
  else job.reject(new Error(data.error));
}

function failAll(): void {
  for (const job of pending.values()) job.reject(new Error('bake worker failed'));
  pending.clear();
  workers?.forEach(w => w.terminate());
  workers = null;
}

function pool(): Worker[] {
  if (!workers) {
    const n = Math.max(1, Math.min(2, (navigator.hardwareConcurrency || 2) - 1));
    workers = Array.from({ length: n }, () => {
      const w = new Worker(new URL('../../workers/basemapBake.worker.ts', import.meta.url), { type: 'module' });
      w.addEventListener('message', settle);
      w.addEventListener('error', failAll);
      return w;
    });
  }
  return workers;
}

function bake(req: Omit<BakeRequest, 'id'>, signal: AbortSignal): Promise<ImageBitmap> {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      pending.delete(id);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener('abort', onAbort, { once: true });
    pending.set(id, {
      resolve: b => { signal.removeEventListener('abort', onAbort); resolve(b); },
      reject: e => { signal.removeEventListener('abort', onAbort); reject(e); },
    });
    const ws = pool();
    ws[nextWorker++ % ws.length].postMessage({ ...req, id } satisfies BakeRequest, [req.buf]);
  });
}

async function loadBakedTile(url: string, signal: AbortSignal): Promise<ImageBitmap> {
  const m = url.match(/^bake:\/\/([^/]+)\/([^/]*)\/(\d+)\/(\d+)\/(\d+)/);
  const cfg = m ? configs.get(decodeURIComponent(m[1])) : undefined;
  if (!m || !cfg) throw new Error('bad bake url');
  const z = +m[3], x = +m[4], y = +m[5];
  const dz = Math.max(0, z - OFM_MAX_ZOOM);
  const k = 1 << dz;
  const px = x >> dz, py = y >> dz;
  const buf = await fetchVectorTile(decodeURIComponent(m[2]) || null, z - dz, px, py, signal);
  return bake({
    buf, z, dz, sx: x - px * k, sy: y - py * k, size: BAKE_TILE_SIZE,
    palette: basemapPalette(cfg.theme), hidden: [...cfg.hidden], labelsOnly: cfg.labelsOnly,
  }, signal);
}

export function bakeTileUrl(cfg: BakeConfig, overlayId?: string | null): string {
  if (!protocolReady) {
    protocolReady = true;
    addProtocol('bake', async (params, abort) => ({ data: await loadBakedTile(params.url, abort.signal) }));
  }
  const { background, foreground, accent } = cfg.theme;
  const id = `${[...background, ...foreground, ...accent].join('.')}_${[...cfg.hidden].sort().join('.')}${cfg.labelsOnly ? '_l' : ''}`;
  configs.set(id, cfg);
  return `bake://${encodeURIComponent(id)}/${encodeURIComponent(overlayId ?? '')}/{z}/{x}/{y}`;
}
