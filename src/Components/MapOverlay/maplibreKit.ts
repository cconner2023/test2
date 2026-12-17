import { setWorkerUrl, type Map as MapLibreMap, type StyleSpecification, type GeoJSONSource, type LngLatBoundsLike, type RasterTileSource } from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { OverlayFeature } from '../../Types/MapOverlayTypes';
import { resolveColor } from '../../Types/MapOverlayTypes';
import { getTileSource, type VectorTileSpec } from '../../lib/mapTileService';
import { themedTileUrl, type TileTheme } from './ThemedTileLayer';
import { vectorLayers, vectorTileUrl } from './vectorStyle';
import { OFM_GLYPHS } from '../../lib/openFreeMap';
import { BAKE_MAX_ZOOM, BAKE_TILE_SIZE, bakeTileUrl, canBake } from './basemapBake';
import { isLowPowerRenderer } from './renderTier';

setWorkerUrl(maplibreWorkerUrl);

export const ZOOM_OFFSET = 1;
export const toLibreZoom = (leafletZoom: number) => leafletZoom - ZOOM_OFFSET;
export const fromLibreZoom = (libreZoom: number) => libreZoom + ZOOM_OFFSET;

type Props = Record<string, unknown>;
export type Collection = { type: 'FeatureCollection'; features: { type: 'Feature'; properties: Props; geometry: unknown }[] };
export const emptyCollection = (): Collection => ({ type: 'FeatureCollection', features: [] });

const rgb = (c: [number, number, number]) => `rgb(${c[0]},${c[1]},${c[2]})`;

export function glColor(color: string | undefined): string {
  const c = resolveColor(color ?? 'var(--color-themeblue2)');
  return c.startsWith('var(') ? 'rgb(21,142,172)' : c;
}

export function baseStyle(theme: TileTheme): StyleSpecification {
  return {
    version: 8,
    glyphs: OFM_GLYPHS,
    sources: {},
    layers: [{ id: 'background', type: 'background', paint: { 'background-color': rgb(theme.background) } }],
  };
}

const appliedBasemap = new WeakMap<MapLibreMap, string>();

function beforeLayer(map: MapLibreMap, id?: string): string | undefined {
  return id && map.getLayer(id) ? id : undefined;
}

const appliedLabels = new WeakMap<MapLibreMap, string>();
function applyRasterLabels(
  map: MapLibreMap,
  spec: VectorTileSpec | undefined,
  opts: { theme: TileTheme; below?: string; labelsBelow?: string },
  cacheOverlay: string | null,
  bakedUrl: string | null,
): void {
  for (const l of map.getStyle().layers) if ('source' in l && l.source === 'basemap-labels') map.removeLayer(l.id);
  const key = spec ? `${spec.cacheId}|${cacheOverlay ?? ''}|${bakedUrl ?? ''}` : '';
  if (appliedLabels.get(map) !== key && map.getSource('basemap-labels')) map.removeSource('basemap-labels');
  appliedLabels.set(map, key);
  if (!spec) return;
  const labelsBelow = beforeLayer(map, opts.labelsBelow ?? opts.below);
  if (bakedUrl) {
    if (!map.getSource('basemap-labels')) {
      map.addSource('basemap-labels', { type: 'raster', tiles: [bakedUrl], tileSize: BAKE_TILE_SIZE, minzoom: 0, maxzoom: BAKE_MAX_ZOOM });
    }
    map.addLayer({ id: 'bm-label-raster', type: 'raster', source: 'basemap-labels', paint: { 'raster-fade-duration': 0 } }, labelsBelow);
    return;
  }
  if (!map.getSource('basemap-labels')) {
    map.addSource('basemap-labels', { type: 'vector', tiles: [vectorTileUrl(cacheOverlay)], minzoom: 0, maxzoom: spec.maxZoom });
  }
  for (const l of vectorLayers(opts.theme, 'basemap-labels').labels) map.addLayer(l, labelsBelow);
}

export function applyBasemap(
  map: MapLibreMap,
  opts: {
    basemapId?: string; theme: TileTheme; overlayId?: string | null; useCache?: boolean; below?: string; labelsBelow?: string;
    baked?: boolean; hidden?: readonly string[];
  },
): void {
  const source = getTileSource(opts.basemapId);
  const cacheOverlay = opts.useCache ? opts.overlayId ?? null : null;
  const bake = (opts.baked ?? isLowPowerRenderer()) && canBake();
  const bakeUrl = (labelsOnly: boolean) => bakeTileUrl({ theme: opts.theme, hidden: opts.hidden ?? [], labelsOnly }, cacheOverlay);
  const bakedBase = bake && source.vector ? bakeUrl(false) : null;
  const mode = bakedBase ? `b:${bakedBase}` : source.vector ? 'v' : 'r';
  const key = `${source.id}|${mode}|${cacheOverlay ?? ''}`;
  const same = appliedBasemap.get(map) === key && !!map.getSource('basemap');
  const rasterUrl = () => themedTileUrl({ basemapId: source.id, theme: opts.theme, overlayId: cacheOverlay, useCache: !!cacheOverlay });

  if (same && !source.vector) {
    (map.getSource('basemap') as RasterTileSource).setTiles([rasterUrl()]);
  } else if (!(same && bakedBase)) {
    for (const l of map.getStyle().layers) if (l.id.startsWith('bm-')) map.removeLayer(l.id);
    if (!same) {
      if (map.getSource('basemap')) map.removeSource('basemap');
      if (bakedBase) {
        map.addSource('basemap', { type: 'raster', tiles: [bakedBase], tileSize: BAKE_TILE_SIZE, minzoom: 0, maxzoom: BAKE_MAX_ZOOM });
      } else if (source.vector) {
        map.addSource('basemap', { type: 'vector', tiles: [vectorTileUrl(cacheOverlay)], minzoom: 0, maxzoom: source.vector.maxZoom });
      } else {
        map.addSource('basemap', { type: 'raster', tiles: [rasterUrl()], tileSize: 256, minzoom: source.minZoom, maxzoom: source.maxZoom });
      }
      appliedBasemap.set(map, key);
    }
    if (source.vector && !bakedBase) {
      const { base, labels } = vectorLayers(opts.theme, 'basemap');
      const below = beforeLayer(map, opts.below);
      for (const l of base) map.addLayer(l, below);
      const labelsBelow = beforeLayer(map, opts.labelsBelow ?? opts.below);
      for (const l of labels) map.addLayer(l, labelsBelow);
    } else if (!map.getLayer('bm-raster')) {
      map.addLayer({ id: 'bm-raster', type: 'raster', source: 'basemap', paint: { 'raster-fade-duration': bakedBase ? 0 : 150 } }, beforeLayer(map, opts.below));
    }
  }
  const labelSpec = source.vector ? undefined : source.labels;
  applyRasterLabels(map, labelSpec, opts, cacheOverlay, labelSpec && bake ? bakeUrl(true) : null);
  map.setPaintProperty('background', 'background-color', rgb(opts.theme.background));
}

function lngLat(geometry: [number, number][]): [number, number][] {
  return geometry.map(([lat, lng]) => [lng, lat]);
}

const VERTEX_BG = 'rgba(10,20,30,0.9)';

function tileImage(cssSize: number, draw: (ctx: CanvasRenderingContext2D, px: number) => void): ImageData | null {
  const px = cssSize * 2;
  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = px;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  draw(ctx, px);
  return ctx.getImageData(0, 0, px, px);
}

const hatchId = (color: string) => `zone-hatch:${color}`;

function ensureHatchImage(map: MapLibreMap, color: string): void {
  if (!map.hasImage(hatchId(color))) {
    const img = tileImage(8, (ctx, px) => {
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 2.4;
      for (const k of [-px, 0, px]) {
        ctx.beginPath();
        ctx.moveTo(k, px);
        ctx.lineTo(k + px, 0);
        ctx.stroke();
      }
    });
    if (img) map.addImage(hatchId(color), img, { pixelRatio: 2 });
  }
}

function ensureZoneImages(map: MapLibreMap): void {
  if (!map.hasImage('zone-vertex')) {
    const img = tileImage(8, (ctx, px) => {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, px, px);
    });
    if (img) map.addImage('zone-vertex', img, { pixelRatio: 2, sdf: true });
  }
}

export function featureCollections(features: OverlayFeature[], selectedId?: string | null) {
  const areas = emptyCollection();
  const routes = emptyCollection();
  const vertices = emptyCollection();
  const hasSelection = !!selectedId && features.some(f => f.id === selectedId);
  for (const f of features) {
    const color = glColor(f.style?.color);
    const selected = f.id === selectedId;
    const opacity = f.style?.opacity ?? 1;
    if (f.type === 'area' && f.geometry.length >= 3) {
      const ring = lngLat(f.geometry);
      ring.push(ring[0]);
      const dim = hasSelection && !selected ? 0.5 : 1;
      const lineOpacity = (selected ? 0.95 : 0.5) * dim * opacity;
      areas.features.push({
        type: 'Feature',
        properties: { id: f.id, color, opacity: lineOpacity, dim, weight: selected ? 1.8 : 1.1, dashed: !!f.style?.dash, selected, hatch: hatchId(color) },
        geometry: { type: 'Polygon', coordinates: [ring] },
      });
    } else if (f.type === 'route' && f.geometry.length >= 2) {
      routes.features.push({
        type: 'Feature',
        properties: { id: f.id, color, opacity, weight: (f.style?.weight ?? 3) + (selected ? 3 : 0), dashed: f.style?.dash !== '', selected },
        geometry: { type: 'LineString', coordinates: lngLat(f.geometry) },
      });
    }
    if (selected && f.type === 'area') {
      for (const [lat, lng] of f.geometry) {
        vertices.features.push({ type: 'Feature', properties: { color }, geometry: { type: 'Point', coordinates: [lng, lat] } });
      }
    }
  }
  return { areas, routes, vertices };
}

export function addOverlayLayers(map: MapLibreMap, prefix: string, opts: { readOnly?: boolean } = {}): void {
  const op = opts.readOnly ? 0.35 : 1;
  ensureZoneImages(map);
  map.addSource(`${prefix}-areas`, { type: 'geojson', data: emptyCollection() as never });
  map.addSource(`${prefix}-routes`, { type: 'geojson', data: emptyCollection() as never });
  map.addLayer({
    id: `${prefix}-area-fill`, type: 'fill', source: `${prefix}-areas`,
    paint: {
      'fill-color': ['get', 'color'],
      'fill-opacity': opts.readOnly
        ? 0.02
        : ['*', ['get', 'dim'], ['case', ['get', 'selected'], 0.12, 0.035]],
    },
  });
  map.addLayer({
    id: `${prefix}-area-hatch`, type: 'fill', source: `${prefix}-areas`,
    paint: { 'fill-pattern': ['get', 'hatch'], 'fill-opacity': ['*', ['get', 'dim'], op] },
  });
  map.addLayer({
    id: `${prefix}-area-glow`, type: 'line', source: `${prefix}-areas`,
    filter: ['==', ['get', 'selected'], true],
    layout: { 'line-join': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': 4, 'line-blur': 3, 'line-opacity': 0.45 },
  });
  for (const dashed of [false, true]) {
    map.addLayer({
      id: `${prefix}-area-line${dashed ? '-dash' : ''}`, type: 'line', source: `${prefix}-areas`,
      filter: ['==', ['get', 'dashed'], dashed],
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['get', 'weight'],
        'line-opacity': ['*', ['get', 'opacity'], op],
        ...(dashed ? { 'line-dasharray': [8, 4, 2, 4] } : {}),
      },
    });
  }
  map.addLayer({
    id: `${prefix}-route-casing`, type: 'line', source: `${prefix}-routes`,
    filter: ['==', ['get', 'selected'], true],
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': 'rgba(10,20,30,0.55)', 'line-width': ['+', ['get', 'weight'], 4] },
  });
  for (const dashed of [false, true]) {
    map.addLayer({
      id: `${prefix}-route-line${dashed ? '-dash' : ''}`, type: 'line', source: `${prefix}-routes`,
      filter: ['==', ['get', 'dashed'], dashed],
      layout: { 'line-join': 'round', 'line-cap': dashed ? 'butt' : 'round' },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['get', 'weight'],
        'line-opacity': ['*', ['get', 'opacity'], op],
        ...(dashed ? { 'line-dasharray': [2.4, 1.8] } : {}),
      },
    });
  }
  map.addLayer({
    id: `${prefix}-route-hit`, type: 'line', source: `${prefix}-routes`,
    paint: { 'line-color': '#000', 'line-opacity': 0, 'line-width': 10 },
  });
  if (!opts.readOnly) {
    map.addSource(`${prefix}-vertices`, { type: 'geojson', data: emptyCollection() as never });
    for (const [suffix, size, color] of [['', 0.9, ['get', 'color']], ['-core', 0.6, VERTEX_BG]] as const) {
      map.addLayer({
        id: `${prefix}-vertices${suffix}`, type: 'symbol', source: `${prefix}-vertices`,
        layout: {
          'icon-image': 'zone-vertex',
          'icon-size': size,
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-pitch-alignment': 'map',
          'icon-rotation-alignment': 'map',
        },
        paint: { 'icon-color': color as never },
      });
    }
  }
}

export function setOverlayData(map: MapLibreMap, prefix: string, features: OverlayFeature[], selectedId?: string | null): void {
  const { areas, routes, vertices } = featureCollections(features, selectedId);
  for (const a of areas.features) ensureHatchImage(map, a.properties.color as string);
  (map.getSource(`${prefix}-areas`) as GeoJSONSource | undefined)?.setData(areas as never);
  (map.getSource(`${prefix}-routes`) as GeoJSONSource | undefined)?.setData(routes as never);
  (map.getSource(`${prefix}-vertices`) as GeoJSONSource | undefined)?.setData(vertices as never);
}

export function setCollection(map: MapLibreMap, id: string, data: Collection): void {
  (map.getSource(id) as GeoJSONSource | undefined)?.setData(data as never);
}

export function circlePolygon(lat: number, lng: number, radiusM: number, n = 64): [number, number][] {
  const out: [number, number][] = [];
  const dLat = radiusM / 111320;
  const dLng = radiusM / (111320 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push([lng + Math.cos(a) * dLng, lat + Math.sin(a) * dLat]);
  }
  return out;
}

export function bboxBounds(bbox: [number, number, number, number]): LngLatBoundsLike {
  const [west, south, east, north] = bbox;
  return [[west, south], [east, north]];
}

export function tipHtml(text: string): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'map-tip';
  el.textContent = text;
  return el;
}
