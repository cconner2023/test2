import { addProtocol, type LayerSpecification, type ExpressionSpecification } from 'maplibre-gl';
import type { TileTheme } from './ThemedTileLayer';
import { fetchTileBlob } from './ThemedTileLayer';
import { getTileFromCache } from '../../lib/mapTileService';
import { ofmTileUrl, OFM_MAX_ZOOM } from '../../lib/openFreeMap';
import type { BakePalette } from '../../lib/basemapBakeShared';

type RGB = [number, number, number];

const FONT = ['Noto Sans Regular'];
const FONT_BOLD = ['Noto Sans Bold'];
const FONT_ITALIC = ['Noto Sans Italic'];
const NAME: ExpressionSpecification = ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']];

let protocolReady = false;

export async function fetchVectorTile(overlayId: string | null, z: number, x: number, y: number, signal: AbortSignal): Promise<ArrayBuffer> {
  if (overlayId) {
    const cached = await getTileFromCache(overlayId, z, x, y, 'osm-v').catch(() => null);
    if (cached) return cached.arrayBuffer();
  }
  const blob = await fetchTileBlob(await ofmTileUrl(z, x, y), signal);
  return blob ? blob.arrayBuffer() : new ArrayBuffer(0);
}

async function loadVectorTile(url: string, signal: AbortSignal): Promise<ArrayBuffer> {
  const m = url.match(/^ofm:\/\/([^/]*)\/(\d+)\/(\d+)\/(\d+)/);
  if (!m) throw new Error('bad ofm url');
  return fetchVectorTile(decodeURIComponent(m[1]) || null, +m[2], +m[3], +m[4], signal);
}

export function vectorTileUrl(overlayId?: string | null): string {
  if (!protocolReady) {
    protocolReady = true;
    addProtocol('ofm', async (params, abort) => ({ data: await loadVectorTile(params.url, abort.signal) }));
  }
  return `ofm://${encodeURIComponent(overlayId ?? '')}/{z}/{x}/{y}`;
}

export const VECTOR_MAX_ZOOM = OFM_MAX_ZOOM;

function mix(a: RGB, b: RGB, t: number, alpha = 1): string {
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * t));
  return alpha === 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
}

const zw = (pairs: [number, number][]): ExpressionSpecification =>
  ['interpolate', ['exponential', 1.5], ['zoom'], ...pairs.flat()] as unknown as ExpressionSpecification;

export function basemapPalette(theme: TileTheme): BakePalette {
  const { background: bg, foreground: fg, accent: ac } = theme;
  return {
    background: mix(bg, bg, 0),
    water: mix(bg, ac, 0.42),
    green: mix(bg, ac, 0.14),
    urban: mix(bg, fg, 0.04),
    building: mix(bg, fg, 0.1),
    buildingLine: mix(bg, fg, 0.18),
    minor: mix(bg, fg, 0.2),
    major: mix(bg, fg, 0.34),
    highway: mix(bg, fg, 0.5),
    text: mix(fg, bg, 0),
    textSoft: mix(fg, bg, 0.3),
    halo: mix(bg, bg, 0, 0.9),
    waterText: mix(ac, fg, 0.35),
  };
}

export function vectorLayers(theme: TileTheme, source: string): { base: LayerSpecification[]; labels: LayerSpecification[] } {
  const { water, green, urban, building, buildingLine, minor, major, highway, text, textSoft, halo, waterText } = basemapPalette(theme);

  const base: LayerSpecification[] = [
    { id: 'bm-landuse', type: 'fill', source, 'source-layer': 'landuse',
      filter: ['in', ['get', 'class'], ['literal', ['residential', 'commercial', 'industrial', 'retail', 'military', 'hospital', 'school', 'university', 'college']]],
      paint: { 'fill-color': urban } },
    { id: 'bm-landcover', type: 'fill', source, 'source-layer': 'landcover',
      filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass', 'farmland', 'wetland', 'scrub']]],
      paint: { 'fill-color': green, 'fill-opacity': ['match', ['get', 'class'], 'wood', 0.9, 0.5] } },
    { id: 'bm-park', type: 'fill', source, 'source-layer': 'park', paint: { 'fill-color': green, 'fill-opacity': 0.8 } },
    { id: 'bm-water', type: 'fill', source, 'source-layer': 'water', paint: { 'fill-color': water } },
    { id: 'bm-waterway', type: 'line', source, 'source-layer': 'waterway',
      paint: { 'line-color': water, 'line-width': zw([[8, 0.5], [14, 2], [18, 6]]) } },
    { id: 'bm-building', type: 'fill', source, 'source-layer': 'building', minzoom: 13,
      paint: { 'fill-color': building, 'fill-outline-color': buildingLine } },
    { id: 'bm-aeroway', type: 'line', source, 'source-layer': 'aeroway', filter: ['==', ['geometry-type'], 'LineString'],
      paint: { 'line-color': major, 'line-width': zw([[11, 1], [16, 24]]) } },
    { id: 'bm-path', type: 'line', source, 'source-layer': 'transportation', minzoom: 13,
      filter: ['in', ['get', 'class'], ['literal', ['path', 'track']]],
      paint: { 'line-color': minor, 'line-width': zw([[13, 0.6], [18, 2]]), 'line-dasharray': [2, 1.5] } },
    { id: 'bm-rail', type: 'line', source, 'source-layer': 'transportation',
      filter: ['==', ['get', 'class'], 'rail'],
      paint: { 'line-color': major, 'line-width': zw([[10, 0.6], [18, 2]]), 'line-dasharray': [3, 2] } },
    { id: 'bm-road-minor', type: 'line', source, 'source-layer': 'transportation', minzoom: 11,
      filter: ['in', ['get', 'class'], ['literal', ['minor', 'service']]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': minor, 'line-width': zw([[12, 0.5], [14, 1.5], [18, 10]]) } },
    { id: 'bm-road-major', type: 'line', source, 'source-layer': 'transportation',
      filter: ['in', ['get', 'class'], ['literal', ['primary', 'secondary', 'tertiary']]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': major, 'line-width': zw([[8, 0.5], [12, 1.5], [18, 16]]) } },
    { id: 'bm-road-highway', type: 'line', source, 'source-layer': 'transportation',
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk']]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': highway, 'line-width': zw([[5, 0.6], [10, 1.6], [18, 20]]) } },
    { id: 'bm-boundary', type: 'line', source, 'source-layer': 'boundary',
      filter: ['all', ['<=', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]],
      paint: { 'line-color': major, 'line-width': ['match', ['get', 'admin_level'], 2, 1.4, 0.8], 'line-dasharray': [3, 2] } },
  ];

  const labels: LayerSpecification[] = [
    { id: 'bm-label-water', type: 'symbol', source, 'source-layer': 'water_name',
      filter: ['==', ['geometry-type'], 'Point'],
      layout: { 'text-field': NAME, 'text-font': FONT_ITALIC, 'text-size': 12, 'text-pitch-alignment': 'viewport' },
      paint: { 'text-color': waterText, 'text-halo-color': halo, 'text-halo-width': 1.2 } },
    { id: 'bm-label-water-line', type: 'symbol', source, 'source-layer': 'water_name',
      filter: ['==', ['geometry-type'], 'LineString'],
      layout: { 'text-field': NAME, 'text-font': FONT_ITALIC, 'text-size': 12, 'symbol-placement': 'line' },
      paint: { 'text-color': waterText, 'text-halo-color': halo, 'text-halo-width': 1.2 } },
    { id: 'bm-label-waterway', type: 'symbol', source, 'source-layer': 'waterway', minzoom: 13,
      layout: { 'text-field': NAME, 'text-font': FONT_ITALIC, 'text-size': 11, 'symbol-placement': 'line' },
      paint: { 'text-color': waterText, 'text-halo-color': halo, 'text-halo-width': 1.2 } },
    { id: 'bm-label-road', type: 'symbol', source, 'source-layer': 'transportation_name', minzoom: 13,
      layout: { 'text-field': NAME, 'text-font': FONT, 'text-size': zw([[13, 10], [18, 14]]), 'symbol-placement': 'line', 'text-max-angle': 30 },
      paint: { 'text-color': textSoft, 'text-halo-color': halo, 'text-halo-width': 1.4 } },
    { id: 'bm-label-peak', type: 'symbol', source, 'source-layer': 'mountain_peak', minzoom: 11,
      layout: {
        'text-field': ['concat', NAME, ['case', ['has', 'ele'], ['concat', '\n', ['to-string', ['get', 'ele']], ' m'], '']] as never,
        'text-font': FONT, 'text-size': 11, 'text-pitch-alignment': 'viewport',
      },
      paint: { 'text-color': textSoft, 'text-halo-color': halo, 'text-halo-width': 1.4 } },
    { id: 'bm-label-place-minor', type: 'symbol', source, 'source-layer': 'place',
      filter: ['in', ['get', 'class'], ['literal', ['village', 'hamlet', 'suburb', 'neighbourhood', 'quarter', 'locality']]],
      minzoom: 11,
      layout: { 'text-field': NAME, 'text-font': FONT, 'text-size': zw([[11, 11], [16, 14]]), 'text-pitch-alignment': 'viewport', 'text-max-width': 8 },
      paint: { 'text-color': textSoft, 'text-halo-color': halo, 'text-halo-width': 1.4 } },
    { id: 'bm-label-town', type: 'symbol', source, 'source-layer': 'place',
      filter: ['==', ['get', 'class'], 'town'],
      layout: { 'text-field': NAME, 'text-font': FONT_BOLD, 'text-pitch-alignment': 'viewport', 'text-max-width': 8, 'text-size': zw([[8, 11], [14, 16]]) },
      paint: { 'text-color': text, 'text-halo-color': halo, 'text-halo-width': 1.6 } },
    { id: 'bm-label-city', type: 'symbol', source, 'source-layer': 'place',
      filter: ['==', ['get', 'class'], 'city'],
      layout: { 'text-field': NAME, 'text-font': FONT_BOLD, 'text-pitch-alignment': 'viewport', 'text-max-width': 8, 'text-size': zw([[5, 12], [12, 20]]), 'text-letter-spacing': 0.04 },
      paint: { 'text-color': text, 'text-halo-color': halo, 'text-halo-width': 1.6 } },
  ];

  return { base, labels };
}
