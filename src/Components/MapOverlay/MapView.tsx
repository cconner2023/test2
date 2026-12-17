import { useRef, useEffect, useCallback, useState, forwardRef, useImperativeHandle } from 'react';
import { Map as MapLibreMap, Marker, Popup, type RasterTileSource, type MapMouseEvent } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { latLngToMgrs } from '../../lib/mgrsFormat';
import { Plus, Minus, Info, Copy, LocateFixed, Map as MapIcon, Globe, Box, Navigation2, Layers } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { MAP_CTRL_ARMED, MAP_CTRL_BTN, MAP_CTRL_DIVIDER } from './mapControls';
import { PaneSurface } from '@/Components/primitives/PaneCard';
import { BottomIsland } from '@/Components/primitives/BottomIsland';
import { THUMB } from '@/Components/primitives/SliderRail';
import { useTheme } from '../../Utilities/ThemeContext';
import { getTileTheme } from './ThemedTileLayer';
import { getTileSource, TILE_SOURCES } from '../../lib/mapTileService';
import { copyText } from '../../Utilities/clipboardUtils';
import { buildLLGrid, buildMGRSGrid, getGridTheme, type GridCollection } from './MGRSGridLayer';
import { MGRSGridLabels } from './MGRSGridLabels';
import type { OverlayFeature, DrawMode } from '../../Types/MapOverlayTypes';
import { resolveColor, WAYPOINT_LABELS } from '../../Types/MapOverlayTypes';
import { createCalloutElement, createPinElement, createReticleElement, safeCssColor } from './WaypointIcon';
import { useMapPrefsStore, type MapLayerKey } from '../../stores/useMapPrefsStore';
import { formatBearing } from '../../lib/declination';
import { latLngToUTM } from './utmProjection';
import {
  addOverlayLayers, applyBasemap, baseStyle, bboxBounds, circlePolygon, emptyCollection,
  fromLibreZoom, setCollection, setOverlayData, toLibreZoom, type Collection,
} from './maplibreKit';
import { contourTileUrl, DEM_MAX_ZOOM, DEM_TILE_URL } from './contourTile';
import { useRestingBottom } from '../../Hooks/useRestingBottom';
import { fixedViewportBottom } from '@/lib/viewportInsets';
import { SHEET_LIFT_TRANSFORM } from '@/Components/primitives/mapSheet';
import { isLowPowerRenderer } from './renderTier';

const BASEMAP_ICONS: Record<string, LucideIcon> = {
  osm: MapIcon,
  'esri-imagery': Globe,
};

export interface MapViewHandle {
  flyTo: (lat: number, lng: number, zoom?: number) => void;
  fitBounds: (bbox: [number, number, number, number], opts?: { fill?: number }) => void;
  invalidateSize: () => void;
  containerDistancePx: (latA: number, lngA: number, latB: number, lngB: number) => number;
}

export interface PresenceMarker {
  userId: string
  lat: number
  lng: number
  timestamp: string
  label?: string
}

interface MapViewProps {
  features: OverlayFeature[];
  drawMode: DrawMode;
  selectedFeatureId: string | null;
  onMapClick: (lat: number, lng: number) => void;
  onFeatureClick: (featureId: string) => void;
  onFeatureGeometryChange?: (featureId: string, geometry: [number, number][]) => void;
  onFeatureVertexInsert?: (featureId: string, latlng: [number, number]) => void;
  gpsPosition: { lat: number; lng: number; accuracy: number } | null;
  gpsLabel?: string;
  onGpsSelect?: () => void;
  showGrid?: boolean;
  center?: [number, number];
  zoom?: number;
  onMoveEnd?: (center: [number, number], zoom: number) => void;
  controlsTopOffset?: number | string;
  measurePoints?: [number, number][];
  measureResult?: { distanceM: number; bearing: number } | null;
  overlayId?: string;
  tilesCached?: boolean;
  presenceMarkers?: PresenceMarker[];
  selectedPresenceUserId?: string | null;
  onPresenceClick?: (userId: string) => void;
  readOnlyFeatures?: OverlayFeature[];
  selectedAnchor?: { lat: number; lng: number } | null;
  onLongPress?: (lat: number, lng: number) => void;
  tempPoint?: { lat: number; lng: number } | null;
  tempRoute?: { points: [number, number][]; closed?: boolean } | null;
  onTempRouteChange?: (points: [number, number][]) => void;
  onOpenMyLocation?: () => void;
  myLocationShared?: boolean;
  onToggleOverlays?: () => void;
  overlaysOpen?: boolean;
}

export const DEFAULT_CENTER: [number, number] = [38.8977, -77.0365];
export const DEFAULT_ZOOM = 13;
const TEMP_COLOR = '#2563EB';
const MEASURE_COLOR = '#F59E0B';
const PITCH_3D = 60;const DEM_ATTRIBUTION = 'Elevation: Terrain Tiles (AWS Open Data)';
const PROGRAMMATIC = { programmatic: true };
const motion = (ms: number) => (isLowPowerRenderer() ? 0 : ms);
const LOW_POWER_OPTIONS = { pixelRatio: 1, maxTileCacheSize: 64, renderWorldCopies: false };
const DRAW_MODES: DrawMode[] = ['pin', 'route', 'area', 'measure'];
const HIT_LAYERS = ['ov-route-hit', 'ov-area-fill', 'ro-route-hit', 'ro-area-fill'];
const LAYER_GROUPS: Record<MapLayerKey, string[]> = {
  hillshade: ['hillshade'],
  contours: ['contours'],
  landcover: ['bm-landuse', 'bm-landcover', 'bm-park'],
  water: ['bm-water', 'bm-waterway', 'bm-label-water', 'bm-label-water-line', 'bm-label-waterway'],
  buildings: ['bm-building'],
  roads: ['bm-path', 'bm-rail', 'bm-road-minor', 'bm-road-major', 'bm-road-highway', 'bm-aeroway', 'bm-label-road'],
};

function applyLayerVisibility(map: MapLibreMap, hidden: MapLayerKey[]): void {
  for (const [key, ids] of Object.entries(LAYER_GROUPS) as [MapLayerKey, string[]][]) {
    const visibility = hidden.includes(key) ? 'none' : 'visible';
    for (const id of ids) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visibility);
  }
}

function legGeometry(lat1: number, lng1: number, lat2: number, lng2: number): { distanceM: number; bearing: number } {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const φ1 = toRad(lat1);
  const φ2 = toRad(lat2);
  const Δφ = toRad(lat2 - lat1);
  const Δλ = toRad(lng2 - lng1);
  const a = Math.sin(Δφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2;
  const distanceM = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  const bearing = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  return { distanceM, bearing };
}

function formatLegDistance(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(2)}km` : `${Math.round(m)}m`;
}

function chipElement(text: string, variant: 'leg' | 'label' | 'measure' | 'ring' = 'label', dim = false): HTMLDivElement {
  const el = document.createElement('div');
  el.className = `map-chip is-${variant}`;
  if (dim) el.style.opacity = '0.6';
  el.textContent = text;
  return el;
}

function dotElement(color: string, size: number, dashedRing = false): HTMLDivElement {
  const c = safeCssColor(color);
  const el = document.createElement('div');
  el.style.width = `${size}px`;
  el.style.height = `${size}px`;
  el.style.borderRadius = '50%';
  el.style.background = '#FFFFFF';
  el.style.border = `2px solid ${c}`;
  el.style.boxShadow = '0 1px 2px rgba(0,0,0,0.35)';
  if (dashedRing) {
    const wrap = document.createElement('div');
    wrap.className = 'map-temp-point';
    wrap.style.setProperty('--temp-color', c);
    wrap.appendChild(el);
    return wrap;
  }
  return el;
}

function polygonAreaKm2(geometry: [number, number][]): number {
  const lat0 = geometry.reduce((s, p) => s + p[0], 0) / geometry.length * Math.PI / 180;
  const kx = 111.32 * Math.cos(lat0), ky = 110.574;
  let sum = 0;
  for (let i = 0; i < geometry.length; i++) {
    const [aLat, aLng] = geometry[i];
    const [bLat, bLng] = geometry[(i + 1) % geometry.length];
    sum += aLng * kx * bLat * ky - bLng * kx * aLat * ky;
  }
  return Math.abs(sum) / 2;
}

function lineCenter(geometry: [number, number][]): [number, number] {
  if (geometry.length === 1) return geometry[0];
  const mid = Math.floor((geometry.length - 1) / 2);
  const [aLat, aLng] = geometry[mid];
  const [bLat, bLng] = geometry[mid + 1];
  return [(aLat + bLat) / 2, (aLng + bLng) / 2];
}

function polygonCentroid(geometry: [number, number][]): [number, number] {
  let lat = 0, lng = 0;
  for (const [a, b] of geometry) { lat += a; lng += b; }
  return [lat / geometry.length, lng / geometry.length];
}

type MarkerGroup = 'wp' | 'ro' | 'labels' | 'handles' | 'gps' | 'presence' | 'measure' | 'temp' | 'tempRoute' | 'selection' | 'gpsSelection';

export const MapView = forwardRef<MapViewHandle, MapViewProps>(function MapView({
  features,
  drawMode,
  selectedFeatureId,
  onMapClick,
  onFeatureClick,
  onFeatureGeometryChange,
  onFeatureVertexInsert,
  gpsPosition,
  gpsLabel,
  onGpsSelect,
  showGrid = true,
  center = DEFAULT_CENTER,
  zoom = DEFAULT_ZOOM,
  onMoveEnd,
  controlsTopOffset = 0,
  measurePoints,
  measureResult,
  overlayId,
  tilesCached = false,
  presenceMarkers,
  selectedPresenceUserId,
  onPresenceClick,
  readOnlyFeatures,
  selectedAnchor,
  onLongPress,
  tempPoint,
  tempRoute,
  onTempRouteChange,
  onOpenMyLocation,
  myLocationShared,
  onToggleOverlays,
  overlaysOpen = false,
}, ref) {
  const { theme, themeName } = useTheme();
  const bearingReference = useMapPrefsStore(s => s.bearingReference);
  const labelMode = useMapPrefsStore(s => s.labelMode);
  const coordDisplay = useMapPrefsStore(s => s.coordDisplay);
  const basemapId = useMapPrefsStore(s => s.basemapId);
  const setBasemapId = useMapPrefsStore(s => s.setBasemapId);
  const viewMode = useMapPrefsStore(s => s.viewMode);
  const setViewMode = useMapPrefsStore(s => s.setViewMode);
  const is3d = viewMode === '3d';
  const hiddenLayers = useMapPrefsStore(s => s.hiddenLayers);
  const showsElevation = is3d || !hiddenLayers.includes('hillshade') || !hiddenLayers.includes('contours');
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [mapInstance, setMapInstance] = useState<MapLibreMap | null>(null);
  const [styleReady, setStyleReady] = useState(false);
  const [mapError, setMapError] = useState(false);
  const [grid, setGrid] = useState<GridCollection | null>(null);
  const [bearing, setBearing] = useState(0);
  const [gpsSelected, setGpsSelected] = useState(false);
  const onGpsSelectRef = useRef(onGpsSelect);
  onGpsSelectRef.current = onGpsSelect;
  useEffect(() => { if (selectedFeatureId) setGpsSelected(false); }, [selectedFeatureId]);
  const markersRef = useRef<Partial<Record<MarkerGroup, Marker[]>>>({});
  const prevIs3dRef = useRef<boolean | null>(null);
  const lastAppliedCenterRef = useRef<[number, number] | null>(null);
  const suppressClickUntilRef = useRef(0);
  const hoverPopupRef = useRef<Popup | null>(null);
  const hoverLabelsRef = useRef<Map<string, string>>(new Map());
  const featuresRef = useRef<OverlayFeature[]>(features);
  featuresRef.current = features;
  const cbRef = useRef({ onMapClick, onFeatureClick, onFeatureVertexInsert, onLongPress, onMoveEnd, onPresenceClick, selectedFeatureId, drawMode });
  cbRef.current = { onMapClick, onFeatureClick, onFeatureVertexInsert, onLongPress, onMoveEnd, onPresenceClick, selectedFeatureId, drawMode };

  const [centerLatLng, setCenterLatLng] = useState<{ lat: number; lng: number } | null>(null);
  const [showAttribution, setShowAttribution] = useState(false);
  const attributionTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [showReadout, setShowReadout] = useState(false);
  const [showBasemapPicker, setShowBasemapPicker] = useState(false);
  const [address, setAddress] = useState('');
  const [addressLoading, setAddressLoading] = useState(false);

  const tileTheme = getTileTheme(themeName, theme);
  const gridTheme = getGridTheme(themeName, theme);
  const useCache = !!(overlayId && tilesCached);
  const baked = isLowPowerRenderer() && !is3d;
  const bakedHiddenKey = baked ? hiddenLayers.join(',') : '';

  const clearGroup = useCallback((g: MarkerGroup) => {
    markersRef.current[g]?.forEach(m => m.remove());
    markersRef.current[g] = [];
  }, []);
  const addToGroup = useCallback((g: MarkerGroup, m: Marker) => {
    const map = mapRef.current;
    if (!map) return;
    m.addTo(map);
    (markersRef.current[g] ??= []).push(m);
  }, []);

  const swallowClick = useCallback((ev: MouseEvent) => {
    ev.stopPropagation();
    suppressClickUntilRef.current = Date.now() + 350;
  }, []);

  const controlsLiftRef = useRestingBottom<HTMLDivElement>();  const handleZoomIn = useCallback(() => { mapRef.current?.zoomIn({ duration: motion(300) }); }, []);
  const handleZoomOut = useCallback(() => { mapRef.current?.zoomOut({ duration: motion(300) }); }, []);

  const gpsPositionRef = useRef(gpsPosition);
  useEffect(() => { gpsPositionRef.current = gpsPosition; }, [gpsPosition]);

  const handleRecenterGps = useCallback(() => {
    const pos = gpsPositionRef.current;
    const map = mapRef.current;
    if (!pos || !map) return;
    map.flyTo({ center: [pos.lng, pos.lat], zoom: Math.max(map.getZoom(), toLibreZoom(15)), duration: motion(1000) });
  }, []);

  const toggleAttribution = useCallback(() => {
    setShowAttribution(prev => {
      if (!prev) {
        clearTimeout(attributionTimer.current);
        attributionTimer.current = setTimeout(() => setShowAttribution(false), 4000);
      }
      return !prev;
    });
  }, []);

  const displayLatLng = selectedAnchor ?? centerLatLng;

  const mgrsReadout = displayLatLng
    ? (latLngToMgrs(displayLatLng.lat, displayLatLng.lng, 5) || '---')
    : '';

  const latLngText = displayLatLng
    ? `${displayLatLng.lat.toFixed(6)}, ${displayLatLng.lng.toFixed(6)}`
    : '';

  const utmText = displayLatLng
    ? (() => {
        try {
          const u = latLngToUTM(displayLatLng.lat, displayLatLng.lng);
          const e = Math.round(u.easting).toString().padStart(7, '0');
          const n = Math.round(u.northing).toString().padStart(7, '0');
          return `${u.zone}${u.northern ? 'N' : 'S'} ${e} ${n}`;
        } catch { return ''; }
      })()
    : '';

  const activeCoordText = coordDisplay === 'mgrs'
    ? (mgrsReadout || '---')
    : coordDisplay === 'utm'
      ? (utmText || '---')
      : (latLngText || '---');

  const handleOpenReadout = useCallback(() => {
    setShowReadout(true);
    setAddress('');
    const pos = selectedAnchor ?? centerLatLng;
    if (!pos) return;
    setAddressLoading(true);
    fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${pos.lat}&lon=${pos.lng}`, {
      headers: { 'Accept-Language': 'en' },
    })
      .then(r => r.ok ? r.json() : null)
      .then(d => setAddress(d?.display_name ?? ''))
      .catch(() => setAddress(''))
      .finally(() => setAddressLoading(false));
  }, [centerLatLng, selectedAnchor]);

  const handleCopyField = useCallback((value: string, label: string) => {
    if (!value) return;
    void copyText(value, `${label} copied`);
  }, []);

  const refreshGrid = useCallback(() => {
    const map = mapRef.current;
    if (!map || !map.getSource('grid')) return;
    if (!showGrid) {
      setCollection(map, 'grid', emptyCollection());
      setGrid(null);
      return;
    }
    const b = map.getBounds();
    const padX = (b.getEast() - b.getWest()) * 0.5;
    const padY = (b.getNorth() - b.getSouth()) * 0.5;
    const bounds = {
      west: Math.max(-180, b.getWest() - padX),
      east: Math.min(180, b.getEast() + padX),
      south: Math.max(-85, b.getSouth() - padY),
      north: Math.min(85, b.getNorth() + padY),
    };
    if (map.getPitch() > 0) {
      const c = map.getCenter();
      const el = map.getContainer();
      const cosLat = Math.max(0.01, Math.cos((c.lat * Math.PI) / 180));
      const mPerPx = (40075016.686 * cosLat) / (512 * 2 ** map.getZoom());
      const dLng = (el.clientWidth * mPerPx * 1.5) / (111320 * cosLat);
      const dLat = (el.clientHeight * mPerPx * 1.5) / 111320;
      bounds.west = Math.max(bounds.west, c.lng - dLng);
      bounds.east = Math.min(bounds.east, c.lng + dLng);
      bounds.south = Math.max(bounds.south, c.lat - dLat);
      bounds.north = Math.min(bounds.north, c.lat + dLat);
    }
    const z = fromLibreZoom(map.getZoom());
    const fc = coordDisplay === 'latlng' ? buildLLGrid(bounds, z) : buildMGRSGrid(bounds, z);
    setCollection(map, 'grid', fc as unknown as Collection);
    setGrid(fc);
  }, [showGrid, coordDisplay]);
  const refreshGridRef = useRef(refreshGrid);
  refreshGridRef.current = refreshGrid;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container: containerRef.current,
        style: baseStyle(tileTheme),
        center: [center[1], center[0]],
        zoom: toLibreZoom(zoom),
        pitch: is3d ? PITCH_3D : 0,
        attributionControl: false,
        maxPitch: 75,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        fadeDuration: 0,
        ...(isLowPowerRenderer() ? LOW_POWER_OPTIONS : {}),
      });
    } catch {
      setMapError(true);
      return;
    }
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();

    map.once('style.load', () => {
      map.addSource('dem', { type: 'raster-dem', tiles: [DEM_TILE_URL], encoding: 'terrarium', tileSize: 256, maxzoom: DEM_MAX_ZOOM, attribution: DEM_ATTRIBUTION });
      map.addSource('dem-shade', { type: 'raster-dem', tiles: [DEM_TILE_URL], encoding: 'terrarium', tileSize: 256, maxzoom: DEM_MAX_ZOOM });
      map.addLayer({ id: 'hillshade', type: 'hillshade', source: 'dem-shade', layout: { visibility: 'none' } });
      map.addSource('contours', { type: 'raster', tiles: [contourTileUrl(tileTheme)], tileSize: 256, maxzoom: 17 });
      map.addLayer({ id: 'contours', type: 'raster', source: 'contours', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 150 } });
      map.addSource('grid', { type: 'geojson', data: emptyCollection() as never });
      map.addLayer({ id: 'grid', type: 'line', source: 'grid', paint: { 'line-color': gridTheme.lineColorMajor, 'line-width': 1.5 } });
      addOverlayLayers(map, 'ro', { readOnly: true });
      addOverlayLayers(map, 'ov');
      map.addSource('circles', { type: 'geojson', data: emptyCollection() as never });
      map.addLayer({ id: 'circles-fill', type: 'fill', source: 'circles', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['get', 'fillOpacity'] } });
      map.addLayer({ id: 'circles-line', type: 'line', source: 'circles', paint: { 'line-color': ['get', 'color'], 'line-width': 1, 'line-opacity': 0.7 } });
      map.addSource('rings', { type: 'geojson', data: emptyCollection() as never });
      map.addLayer({ id: 'rings', type: 'line', source: 'rings', paint: { 'line-color': 'rgba(129,161,181,0.45)', 'line-width': 1, 'line-dasharray': [2, 3] } });
      map.addSource('measure', { type: 'geojson', data: emptyCollection() as never });
      map.addLayer({ id: 'measure-line', type: 'line', source: 'measure', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': MEASURE_COLOR, 'line-width': 2, 'line-opacity': 0.9, 'line-dasharray': [4, 3] } });
      map.addLayer({ id: 'measure-points', type: 'circle', source: 'measure', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 5, 'circle-color': MEASURE_COLOR, 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 2 } });
      map.addSource('temp', { type: 'geojson', data: emptyCollection() as never });
      map.addLayer({ id: 'temp-fill', type: 'fill', source: 'temp', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': TEMP_COLOR, 'fill-opacity': 0.12 } });
      map.addLayer({ id: 'temp-line', type: 'line', source: 'temp', paint: { 'line-color': TEMP_COLOR, 'line-width': 3, 'line-opacity': 0.85, 'line-dasharray': [2, 2] } });
      setStyleReady(true);
      refreshGridRef.current();
    });

    map.on('moveend', (e) => {
      const c = map.getCenter();
      setCenterLatLng({ lat: c.lat, lng: c.lng });
      refreshGridRef.current();
      if ((e as { programmatic?: boolean }).programmatic) return;
      cbRef.current.onMoveEnd?.([c.lat, c.lng], fromLibreZoom(map.getZoom()));
    });
    map.on('rotate', () => setBearing(map.getBearing()));

    map.on('click', (e: MapMouseEvent) => {
      if (Date.now() < suppressClickUntilRef.current) return;
      setGpsSelected(false);
      const cb = cbRef.current;
      if (DRAW_MODES.includes(cb.drawMode)) {
        cb.onMapClick(e.lngLat.lat, e.lngLat.lng);
        return;
      }
      const layers = HIT_LAYERS.filter(id => map.getLayer(id));
      const hits = layers.length
        ? map.queryRenderedFeatures([[e.point.x - 6, e.point.y - 6], [e.point.x + 6, e.point.y + 6]], { layers })
        : [];
      const hit = hits.find(h => h.layer.id.startsWith('ov-')) ?? hits[0];
      const id = hit?.properties?.id as string | undefined;
      if (id) {
        const f = featuresRef.current.find(x => x.id === id);
        if (f?.type === 'route' && id === cb.selectedFeatureId && cb.drawMode === 'drag' && cb.onFeatureVertexInsert) {
          cb.onFeatureVertexInsert(id, [e.lngLat.lat, e.lngLat.lng]);
        } else {
          cb.onFeatureClick(id);
        }
        return;
      }
      cb.onMapClick(e.lngLat.lat, e.lngLat.lng);
    });

    const container = map.getContainer();
    let pressTarget: EventTarget | null = null;
    const onPressStart = (ev: Event) => { pressTarget = ev.target; };
    container.addEventListener('pointerdown', onPressStart, { capture: true, passive: true });
    container.addEventListener('touchstart', onPressStart, { capture: true, passive: true });

    map.on('contextmenu', (e: MapMouseEvent) => {
      if (Date.now() < suppressClickUntilRef.current) return;
      const origin = e.originalEvent?.target ?? pressTarget;
      if (origin instanceof Element && origin.closest('.maplibregl-marker')) return;
      e.preventDefault();
      if (!cbRef.current.onLongPress) return;
      suppressClickUntilRef.current = Date.now() + 700;
      cbRef.current.onLongPress(e.lngLat.lat, e.lngLat.lng);
    });

    map.on('mousemove', (e: MapMouseEvent) => {
      const layers = HIT_LAYERS.filter(id => map.getLayer(id));
      const hits = layers.length
        ? map.queryRenderedFeatures([[e.point.x - 4, e.point.y - 4], [e.point.x + 4, e.point.y + 4]], { layers })
        : [];
      const hit = hits.find(h => h.layer.id.startsWith('ov-')) ?? hits[0];
      const id = hit?.properties?.id as string | undefined;
      const interactive = !!hit;
      const mode = cbRef.current.drawMode;
      if (!DRAW_MODES.includes(mode)) map.getCanvas().style.cursor = interactive ? 'pointer' : mode === 'drag' ? 'grab' : '';
      const key = id && hit?.layer.id.startsWith('ro-') ? `ro:${id}` : id;
      const text = key ? hoverLabelsRef.current.get(key) : undefined;
      if (text) {
        if (!hoverPopupRef.current) {
          hoverPopupRef.current = new Popup({ closeButton: false, closeOnClick: false, className: 'map-tip-popup', offset: 12, maxWidth: 'none' });
        }
        hoverPopupRef.current.setLngLat(e.lngLat).setText(text).addTo(map);
      } else {
        hoverPopupRef.current?.remove();
      }
    });
    map.on('mouseout', () => hoverPopupRef.current?.remove());

    mapRef.current = map;
    setMapInstance(map);
    lastAppliedCenterRef.current = center;
    const c0 = map.getCenter();
    setCenterLatLng({ lat: c0.lat, lng: c0.lng });

    let resizeFrame = 0;
    const resizeObs = new ResizeObserver(() => {
      cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(() => {
        map.resize(PROGRAMMATIC);
      });
    });
    resizeObs.observe(containerRef.current);

    return () => {
      cancelAnimationFrame(resizeFrame);
      resizeObs.disconnect();
      container.removeEventListener('pointerdown', onPressStart, { capture: true });
      container.removeEventListener('touchstart', onPressStart, { capture: true });
      hoverPopupRef.current?.remove();
      hoverPopupRef.current = null;
      for (const g of Object.keys(markersRef.current) as MarkerGroup[]) markersRef.current[g]?.forEach(m => m.remove());
      markersRef.current = {};
      map.remove();
      mapRef.current = null;
      setMapInstance(null);
      setStyleReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const last = lastAppliedCenterRef.current;
    if (last && last[0] === center[0] && last[1] === center[1]) return;
    map.jumpTo({ center: [center[1], center[0]], zoom: toLibreZoom(zoom) }, PROGRAMMATIC);
    lastAppliedCenterRef.current = center;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;
    const src = getTileSource(basemapId);
    applyBasemap(map, { basemapId, theme: tileTheme, overlayId, useCache, below: 'hillshade', labelsBelow: 'grid', baked, hidden: hiddenLayers });
    (map.getSource('contours') as RasterTileSource | undefined)?.setTiles([contourTileUrl(tileTheme)]);
    const dark = theme === 'dark';
    const fg = tileTheme.foreground.join(','), ac = tileTheme.accent.join(','), bg = tileTheme.background.join(',');
    map.setPaintProperty('hillshade', 'hillshade-shadow-color', dark ? 'rgba(0,0,0,0.55)' : `rgba(${ac},0.55)`);
    map.setPaintProperty('hillshade', 'hillshade-highlight-color', dark ? `rgba(${fg},0.14)` : 'rgba(255,255,255,0.55)');
    map.setPaintProperty('hillshade', 'hillshade-accent-color', `rgba(${ac},0.6)`);
    map.setPaintProperty('hillshade', 'hillshade-exaggeration', 0.45);
    map.setPaintProperty('grid', 'line-color', gridTheme.lineColorMajor);
    map.setPaintProperty('rings', 'line-color', gridTheme.lineColor);
    map.setSky({
      'sky-color': `rgb(${bg})`,
      'horizon-color': `rgb(${ac})`,
      'fog-color': `rgb(${bg})`,
      'sky-horizon-blend': 0.6,
      'horizon-fog-blend': 0.5,
      'fog-ground-blend': 0.35,
      'atmosphere-blend': 0,
    });
    map.setMaxZoom(Math.max(src.maxZoom, 19) - 1);
    applyLayerVisibility(map, hiddenLayers);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [styleReady, theme, themeName, basemapId, overlayId, useCache, baked, bakedHiddenKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (map && styleReady) applyLayerVisibility(map, hiddenLayers);
  }, [hiddenLayers, styleReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;
    const prev = prevIs3dRef.current;
    prevIs3dRef.current = is3d;
    if (is3d) {
      map.setTerrain({ source: 'dem', exaggeration: 1.5 });
      map.dragRotate.enable();
      map.touchZoomRotate.enableRotation();
      map.touchPitch.enable();
      map.keyboard.enableRotation();
      if (prev !== true && Math.abs(map.getPitch() - PITCH_3D) > 0.5) map.easeTo({ pitch: PITCH_3D, duration: motion(900) }, PROGRAMMATIC);
    } else {
      map.setTerrain(null);
      map.dragRotate.disable();
      map.touchZoomRotate.disableRotation();
      map.touchPitch.disable();
      map.keyboard.disableRotation();
      if (prev === true && (map.getPitch() > 0.01 || Math.abs(map.getBearing()) > 0.01)) map.easeTo({ pitch: 0, bearing: 0, duration: motion(700) }, PROGRAMMATIC);
    }
  }, [is3d, styleReady]);

  useEffect(() => {
    if (styleReady) refreshGrid();
  }, [styleReady, refreshGrid]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const drawing = DRAW_MODES.includes(drawMode);
    map.getCanvas().style.cursor = drawing ? 'crosshair' : drawMode === 'drag' ? 'grab' : '';
    if (drawing) map.doubleClickZoom.disable(); else map.doubleClickZoom.enable();
  }, [drawMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;
    const ro = readOnlyFeatures ?? [];
    setOverlayData(map, 'ov', features, selectedFeatureId);
    setOverlayData(map, 'ro', ro, selectedFeatureId);
    clearGroup('wp');
    clearGroup('ro');
    clearGroup('labels');
    clearGroup('handles');
    clearGroup('selection');
    const hover = hoverLabelsRef.current;
    hover.clear();

    const container = map.getContainer();
    const gps = gpsPositionRef.current;
    let selectedPin: { marker: Marker; el: HTMLElement; group: MarkerGroup } | null = null;

    const merged: { feature: OverlayFeature; readOnly: boolean }[] = [
      ...ro.map(feature => ({ feature, readOnly: true })),
      ...features.map(feature => ({ feature, readOnly: false })),
    ];

    for (const { feature, readOnly } of merged) {
      const isSelected = feature.id === selectedFeatureId;
      const color = resolveColor(feature.style.color);
      const isDraggable = !readOnly && isSelected && drawMode === 'drag';
      const permanent = labelMode === 'always' || isSelected;
      const pinGroup: MarkerGroup = readOnly ? 'ro' : 'wp';
      const labelGroup: MarkerGroup = readOnly ? 'ro' : 'labels';
      const hoverKey = readOnly ? `ro:${feature.id}` : feature.id;

      if (feature.type === 'waypoint' && feature.geometry.length > 0) {
        const [lat, lng] = feature.geometry[0];
        const pin = createPinElement(feature.waypoint_type, color, {
          selected: isSelected,
          tracking: feature.tracking,
          tall: is3d,
          dim: readOnly && !isSelected,
          label: labelMode === 'always' && !isSelected ? feature.label : null,
        });
        pin.el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          suppressClickUntilRef.current = Date.now() + 350;
          cbRef.current.onFeatureClick(feature.id);
        });
        const marker = new Marker({ element: pin.el, anchor: 'top-left', offset: [-pin.anchorX, -pin.anchorY], draggable: isDraggable })
          .setLngLat([lng, lat]);
        if (isDraggable && onFeatureGeometryChange) {
          marker.on('dragend', () => {
            const p = marker.getLngLat();
            onFeatureGeometryChange(feature.id, [[p.lat, p.lng]]);
          });
        }
        if (isSelected) {
          selectedPin = { marker, el: pin.el, group: pinGroup };
          addToGroup('selection', new Marker({ element: createReticleElement(color), pitchAlignment: 'map', rotationAlignment: 'map' }).setLngLat([lng, lat]));
          const pt = map.project([lng, lat]);
          const side = pt.x > container.clientWidth * 0.55 ? 'left' : 'right';
          const lines: { text: string; tone?: 'title' | 'muted' }[] = [
            { text: (feature.label || WAYPOINT_LABELS[feature.waypoint_type ?? 'circle'] || 'Waypoint').toUpperCase(), tone: 'title' },
            { text: latLngToMgrs(lat, lng, 5) || `${lat.toFixed(5)}, ${lng.toFixed(5)}` },
          ];
          if (gps) {
            const { distanceM, bearing: b } = legGeometry(gps.lat, gps.lng, lat, lng);
            lines.push({ text: `${formatLegDistance(distanceM)} · ${formatBearing(b, bearingReference, lat, lng)} FROM YOU` });
          }
          if (feature.tracking) lines.push({ text: 'TRACKING STATION', tone: 'muted' });
          const callout = createCalloutElement(lines, side, color);
          addToGroup('selection', new Marker({ element: callout, anchor: 'top-left', offset: [0, -(pin.anchorY - pin.topY)] }).setLngLat([lng, lat]));
        } else {
          addToGroup(pinGroup, marker);
        }
      }

      if (feature.type === 'route' && feature.geometry.length >= 2) {
        if (isSelected) {
          const [sLat, sLng] = feature.geometry[0];
          let totalM = 0;
          for (let i = 0; i < feature.geometry.length - 1; i++) {
            const [aLat, aLng] = feature.geometry[i];
            const [bLat, bLng] = feature.geometry[i + 1];
            totalM += legGeometry(aLat, aLng, bLat, bLng).distanceM;
          }
          addToGroup('selection', new Marker({ element: createReticleElement(color), pitchAlignment: 'map', rotationAlignment: 'map' }).setLngLat([sLng, sLat]));
          const pt = map.project([sLng, sLat]);
          const side = pt.x > container.clientWidth * 0.55 ? 'left' : 'right';
          const lines: { text: string; tone?: 'title' | 'muted' }[] = [
            { text: (feature.label || 'Route').toUpperCase(), tone: 'title' },
            { text: latLngToMgrs(sLat, sLng, 5) || `${sLat.toFixed(5)}, ${sLng.toFixed(5)}` },
            { text: `${formatLegDistance(totalM)} · ${feature.geometry.length - 1} LEG${feature.geometry.length > 2 ? 'S' : ''}` },
          ];
          if (gps) {
            const { distanceM, bearing: b } = legGeometry(gps.lat, gps.lng, sLat, sLng);
            lines.push({ text: `START ${formatLegDistance(distanceM)} · ${formatBearing(b, bearingReference, sLat, sLng)} FROM YOU` });
          }
          addToGroup('selection', new Marker({ element: createCalloutElement(lines, side, color), anchor: 'top-left' }).setLngLat([sLng, sLat]));
        } else if (feature.label) {
          if (permanent) {
            const [mLat, mLng] = lineCenter(feature.geometry);
            addToGroup(labelGroup, new Marker({ element: chipElement(feature.label, undefined, readOnly), anchor: 'bottom', offset: [0, -8] }).setLngLat([mLng, mLat]));
          } else {
            hover.set(hoverKey, feature.label);
          }
        }
      }

      if (feature.type === 'area' && feature.geometry.length >= 3 && isSelected) {
        const [aLat, aLng] = feature.geometry.reduce((n, p) => (p[0] > n[0] ? p : n));
        const pt = map.project([aLng, aLat]);
        const side = pt.x > container.clientWidth * 0.55 ? 'left' : 'right';
        const callout = createCalloutElement([
          { text: (feature.label || 'Area').toUpperCase(), tone: 'title' },
          { text: `${polygonAreaKm2(feature.geometry).toFixed(1)} KM² · ${latLngToMgrs(aLat, aLng, 5) || `${aLat.toFixed(5)}, ${aLng.toFixed(5)}`}`, tone: 'muted' },
        ], side, color);
        callout.classList.add('is-area');
        callout.querySelector('svg')?.insertAdjacentHTML('beforeend', `<circle cx="0" cy="0" r="3" style="fill: ${safeCssColor(color)}"/>`);
        addToGroup('selection', new Marker({ element: callout, anchor: 'top-left' }).setLngLat([aLng, aLat]));
      } else if (feature.type === 'area' && feature.geometry.length >= 3 && feature.label) {
        const [cLat, cLng] = polygonCentroid(feature.geometry);
        if (permanent) {
          addToGroup(labelGroup, new Marker({ element: chipElement(feature.label, undefined, readOnly) }).setLngLat([cLng, cLat]));
        } else {
          hover.set(hoverKey, feature.label);
        }
      }

      if (isDraggable && onFeatureGeometryChange && feature.type !== 'waypoint') {
        feature.geometry.forEach(([lat, lng], idx) => {
          const handleEl = dotElement(color, 12);
          handleEl.addEventListener('click', swallowClick);
          const handle = new Marker({ element: handleEl, draggable: true }).setLngLat([lng, lat]);
          handle.on('dragend', () => {
            const p = handle.getLngLat();
            const next = feature.geometry.map(([la, ln], i) => i === idx ? [p.lat, p.lng] as [number, number] : [la, ln] as [number, number]);
            onFeatureGeometryChange(feature.id, next);
          });
          addToGroup('handles', handle);
        });
      }
    }
    if (selectedPin) {
      selectedPin.el.style.zIndex = '3';
      addToGroup(selectedPin.group, selectedPin.marker);
    }
  }, [styleReady, features, readOnlyFeatures, selectedFeatureId, drawMode, onFeatureGeometryChange, bearingReference, labelMode, is3d, clearGroup, addToGroup, swallowClick]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;
    clearGroup('gps');
    clearGroup('gpsSelection');
    const circles: Collection = emptyCollection();
    const rings: Collection = emptyCollection();
    if (gpsPosition) {
      const { lat, lng, accuracy } = gpsPosition;
      circles.features.push({ type: 'Feature', properties: { color: '#3B82F6', fillOpacity: 0.18 }, geometry: { type: 'Polygon', coordinates: [circlePolygon(lat, lng, accuracy)] } });
      for (const km of [1, 2, 3]) {
        rings.features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: circlePolygon(lat, lng, km * 1000, 96) } });
        const dLat = (km * 1000 * Math.SQRT1_2) / 111320;
        const dLng = (km * 1000 * Math.SQRT1_2) / (111320 * Math.cos((lat * Math.PI) / 180));
        addToGroup('gps', new Marker({ element: chipElement(`${km} KM`, 'ring') }).setLngLat([lng + dLng, lat - dLat]));
      }
      const color = '#3B82F6';
      const pin = createPinElement('friendly', color, {
        selected: gpsSelected,
        tall: is3d,
        label: labelMode === 'always' && !gpsSelected ? gpsLabel : null,
      });
      pin.el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        suppressClickUntilRef.current = Date.now() + 350;
        const cb = cbRef.current;
        if (DRAW_MODES.includes(cb.drawMode)) {
          cb.onMapClick(lat, lng);
          return;
        }
        onGpsSelectRef.current?.();
        setGpsSelected(true);
      });
      if (gpsSelected) {
        pin.el.style.zIndex = '3';
        addToGroup('gpsSelection', new Marker({ element: createReticleElement(color), pitchAlignment: 'map', rotationAlignment: 'map' }).setLngLat([lng, lat]));
        const pt = map.project([lng, lat]);
        const side = pt.x > map.getContainer().clientWidth * 0.55 ? 'left' : 'right';
        const lines: { text: string; tone?: 'title' | 'muted' }[] = [
          { text: (gpsLabel || 'My location').toUpperCase(), tone: 'title' },
          { text: latLngToMgrs(lat, lng, 5) || `${lat.toFixed(5)}, ${lng.toFixed(5)}` },
          { text: `±${Math.round(accuracy)} M`, tone: 'muted' },
        ];
        addToGroup('gpsSelection', new Marker({ element: createCalloutElement(lines, side, color), anchor: 'top-left', offset: [0, -(pin.anchorY - pin.topY)] }).setLngLat([lng, lat]));
      }
      addToGroup('gps', new Marker({ element: pin.el, anchor: 'top-left', offset: [-pin.anchorX, -pin.anchorY] }).setLngLat([lng, lat]));
    }
    for (const marker of presenceMarkers ?? []) {
      const ageMin = (Date.now() - new Date(marker.timestamp).getTime()) / 60_000;
      const fillOpacity = Math.max(0.6, 0.9 - ageMin * 0.005);
      const decayRadius = Math.min(150, 50 + ageMin * 2);
      circles.features.push({ type: 'Feature', properties: { color: '#22C55E', fillOpacity: fillOpacity * 0.12 }, geometry: { type: 'Polygon', coordinates: [circlePolygon(marker.lat, marker.lng, decayRadius)] } });
    }
    setCollection(map, 'circles', circles);
    setCollection(map, 'rings', rings);
  }, [styleReady, gpsPosition, gpsLabel, gpsSelected, presenceMarkers, is3d, labelMode, clearGroup, addToGroup]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;
    clearGroup('presence');
    const now = Date.now();
    for (const marker of presenceMarkers ?? []) {
      const selected = marker.userId === selectedPresenceUserId;
      const ageMin = (now - new Date(marker.timestamp).getTime()) / 60_000;
      const ageLabel = ageMin < 1 ? 'just now'
        : ageMin < 60 ? `${Math.round(ageMin)}m ago`
        : `${Math.round(ageMin / 60)}h ago`;
      const el = document.createElement('div');
      el.className = `map-presence${selected ? ' is-selected' : ''}`;
      el.title = `${marker.label ?? 'Field'} · ${ageLabel}`;
      const diamond = document.createElement('span');
      diamond.className = 'map-presence-dot';
      el.appendChild(diamond);
      const lab = document.createElement('span');
      lab.className = 'map-presence-label';
      lab.textContent = selected ? `${marker.label ?? 'Field'} · ${ageLabel}` : (marker.label ?? '');
      el.appendChild(lab);
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        suppressClickUntilRef.current = Date.now() + 350;
        const cb = cbRef.current;
        if (DRAW_MODES.includes(cb.drawMode)) {
          cb.onMapClick(marker.lat, marker.lng);
          return;
        }
        cb.onPresenceClick?.(marker.userId);
      });
      addToGroup('presence', new Marker({ element: el }).setLngLat([marker.lng, marker.lat]));
    }
  }, [styleReady, presenceMarkers, selectedPresenceUserId, clearGroup, addToGroup]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;
    clearGroup('measure');
    const fc = emptyCollection();
    for (const [lat, lng] of measurePoints ?? []) {
      fc.features.push({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [lng, lat] } });
    }
    if (measurePoints && measurePoints.length === 2 && measureResult) {
      fc.features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: measurePoints.map(([la, ln]) => [ln, la]) } });
      const distLabel = measureResult.distanceM >= 1000
        ? `${(measureResult.distanceM / 1000).toFixed(2)} km`
        : `${Math.round(measureResult.distanceM)} m`;
      const midLat = (measurePoints[0][0] + measurePoints[1][0]) / 2;
      const midLng = (measurePoints[0][1] + measurePoints[1][1]) / 2;
      const bearLabel = formatBearing(measureResult.bearing, bearingReference, midLat, midLng);
      addToGroup('measure', new Marker({ element: chipElement(`${distLabel} · ${bearLabel}`, 'measure') }).setLngLat([midLng, midLat]));
    }
    setCollection(map, 'measure', fc);
  }, [styleReady, measurePoints, measureResult, bearingReference, clearGroup, addToGroup]);

  useEffect(() => {
    if (!mapRef.current || !styleReady) return;
    clearGroup('temp');
    if (!tempPoint) return;
    const el = dotElement(TEMP_COLOR, 10, true);
    el.style.pointerEvents = 'none';
    addToGroup('temp', new Marker({ element: el }).setLngLat([tempPoint.lng, tempPoint.lat]));
  }, [styleReady, tempPoint, clearGroup, addToGroup]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;
    clearGroup('tempRoute');
    const fc = emptyCollection();
    if (tempRoute && tempRoute.points.length > 0) {
      const coords = tempRoute.points.map(([la, ln]) => [ln, la] as [number, number]);
      if (tempRoute.closed && coords.length >= 3) {
        fc.features.push({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...coords, coords[0]]] } });
      } else if (coords.length >= 2) {
        fc.features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } });
      }
      tempRoute.points.forEach(([lat, lng], idx) => {
        const dotEl = dotElement(TEMP_COLOR, 12);
        dotEl.addEventListener('click', swallowClick);
        const m = new Marker({ element: dotEl, draggable: !!onTempRouteChange }).setLngLat([lng, lat]);
        if (onTempRouteChange) {
          m.on('dragend', () => {
            const p = m.getLngLat();
            onTempRouteChange(tempRoute.points.map(([la, ln], i) => (
              i === idx ? [p.lat, p.lng] as [number, number] : [la, ln] as [number, number]
            )));
          });
        }
        addToGroup('tempRoute', m);
      });
    }
    setCollection(map, 'temp', fc);
  }, [styleReady, tempRoute, onTempRouteChange, clearGroup, addToGroup, swallowClick]);

  useImperativeHandle(ref, () => ({
    flyTo: (lat: number, lng: number, z?: number) => {
      const map = mapRef.current;
      if (!map) return;
      map.flyTo({ center: [lng, lat], zoom: z != null ? toLibreZoom(z) : map.getZoom(), duration: motion(1200) });
    },
    fitBounds: (bbox: [number, number, number, number], opts?: { fill?: number }) => {
      const map = mapRef.current;
      if (!map) return;
      requestAnimationFrame(() => {
        map.resize(PROGRAMMATIC);
        if (opts?.fill) {
          const el = map.getContainer();
          const rect = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          const cssPx = (name: string) => parseFloat(cs.getPropertyValue(name)) || 0;
          const top = cssPx('--drawer-header-h');
          const bottom = Math.max(0, cssPx('--map-sheet-h') - (fixedViewportBottom() - rect.bottom));
          const margin = (1 - opts.fill) / 2;
          const padX = rect.width * margin;
          const padY = (top + bottom) / 2 + Math.max(0, rect.height - top - bottom) * margin;
          const fit = map.cameraForBounds(bboxBounds(bbox), {
            padding: { top: padY, bottom: padY, left: padX, right: padX },
            bearing: map.getBearing(),
          });
          if (fit?.center != null) {
            map.easeTo({ center: fit.center, zoom: fit.zoom ?? map.getZoom(), offset: [0, (top - bottom) / 2], duration: motion(800) });
            return;
          }
        }
        const cam = map.cameraForBounds(bboxBounds(bbox), { padding: 40, maxZoom: toLibreZoom(15) });
        if (cam?.center != null) {
          map.flyTo({ center: cam.center, zoom: cam.zoom ?? map.getZoom(), duration: motion(800) });
          return;
        }
        const [west, south, east, north] = bbox;
        map.flyTo({
          center: [(west + east) / 2, (south + north) / 2],
          zoom: Math.max(map.getZoom(), toLibreZoom(14)),
          duration: motion(800),
        });
      });
    },
    invalidateSize: () => {
      mapRef.current?.resize(PROGRAMMATIC);
    },
    containerDistancePx: (latA, lngA, latB, lngB) => {
      const m = mapRef.current;
      if (!m) return Infinity;
      const a = m.project([lngA, latA]);
      const b = m.project([lngB, latB]);
      return Math.hypot(a.x - b.x, a.y - b.y);
    },
  }), []);

  const attributionText = [getTileSource(basemapId).attribution, showsElevation ? DEM_ATTRIBUTION : ''].filter(Boolean).join(' · ');
  const CTRL_BTN = MAP_CTRL_BTN;

  return (
    <div ref={wrapperRef} className="relative w-full h-full">
      <div
        ref={containerRef}
        className="w-full h-full"
        style={{ backgroundColor: theme === 'dark' ? 'rgb(24, 31, 38)' : 'rgb(240, 242, 245)' }}
      />

      {mapError && (
        <div className="absolute inset-0 z-[600] flex items-center justify-center pointer-events-none text-[10pt] text-tertiary">
          Map unavailable — WebGL is off
        </div>
      )}

      {showGrid && (
        <MGRSGridLabels
          map={mapInstance}
          grid={grid}
          theme={gridTheme}
          coordDisplay={coordDisplay}
          topOffset={controlsTopOffset}
        />
      )}

      {!mapError && (() => {
        const gt = gridTheme;
        return (
          <div className="absolute inset-0 z-[650] pointer-events-none flex items-center justify-center" aria-hidden>
            <svg width="40" height="40" viewBox="0 0 40 40" fill="none">
              <g stroke={gt.labelBg} strokeWidth="4" strokeLinecap="round">
                <path d="M20 4v10M20 26v10M4 20h10M26 20h10" />
                <circle cx="20" cy="20" r="1.5" />
              </g>
              <g stroke={gt.labelColor} strokeWidth="1.75" strokeLinecap="round">
                <path d="M20 4v10M20 26v10M4 20h10M26 20h10" />
              </g>
              <circle cx="20" cy="20" r="1.5" fill={gt.labelColor} />
            </svg>
          </div>
        );
      })()}

      <PaneSurface
        isOpen={showReadout}
        onClose={() => setShowReadout(false)}
        title="Coordinates"
        width={340}
        desktopZIndex={1100}
      >
        <div className="flex flex-col gap-2 p-3">
          {([
            { label: 'MGRS', value: mgrsReadout && mgrsReadout !== '---' ? mgrsReadout : '', key: 'mgrs' as const },
            { label: 'UTM', value: utmText, key: 'utm' as const },
            { label: 'Lat / Lng', value: latLngText, key: 'latlng' as const },
            { label: 'Address', value: addressLoading ? '' : address, key: 'address' as const, loading: addressLoading },
          ]).map(row => (
            <div key={row.key} className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-themewhite2/60 dark:bg-themewhite3/60">
              <div className="flex-1 min-w-0">
                <div className="text-[9pt] font-medium text-tertiary uppercase tracking-wide">{row.label}</div>
                <div className="text-[10pt] font-mono text-primary truncate" title={row.value || undefined}>
                  {row.loading ? 'Loading…' : (row.value || '—')}
                </div>
              </div>
              {row.value && (
                <button
                  type="button"
                  onClick={() => handleCopyField(row.value, row.label)}
                  className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center text-tertiary hover:text-primary active:scale-95 transition-all"
                  aria-label={`Copy ${row.label}`}
                  title={`Copy ${row.label}`}
                >
                  <Copy size={16} />
                </button>
              )}
            </div>
          ))}
        </div>
      </PaneSurface>

      <div
        ref={controlsLiftRef}
        className="absolute bottom-4 left-3 z-[1001] flex flex-col gap-1.5 pointer-events-auto pb-[max(0rem,var(--sab,0px))] transition-transform duration-300 ease-out"
        style={{ transform: SHEET_LIFT_TRANSFORM('--map-sheet-h') }}
      >
        {is3d && Math.abs(bearing) > 0.5 && (
          <button
            type="button"
            onClick={() => mapRef.current?.easeTo({ bearing: 0, duration: motion(500) })}
            className={CTRL_BTN}
            aria-label="Reset north"
            title="Reset north"
          >
            <Navigation2 size={16} style={{ transform: `rotate(${-bearing}deg)` }} />
          </button>
        )}
        {onToggleOverlays && (
          <button
            type="button"
            onClick={onToggleOverlays}
            className={`${CTRL_BTN} ${overlaysOpen ? MAP_CTRL_ARMED : ''}`}
            aria-label="Overlays"
            aria-pressed={overlaysOpen}
            title="Overlays"
          >
            <Layers size={16} />
          </button>
        )}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowBasemapPicker(v => !v)}
            className={`${CTRL_BTN} ${showBasemapPicker ? MAP_CTRL_ARMED : ''}`}
            aria-label="Map type"
            aria-expanded={showBasemapPicker}
            title="Map type"
          >
            {(() => {
              const Icon = BASEMAP_ICONS[basemapId] ?? MapIcon;
              return <Icon size={16} />;
            })()}
          </button>
          {showBasemapPicker && (
            <div className="absolute left-full top-0 ml-1.5 w-max flex items-center gap-1.5">
              {Object.values(TILE_SOURCES).map((src) => {
                const active = basemapId === src.id;
                const Icon = BASEMAP_ICONS[src.id] ?? MapIcon;
                return (
                  <button
                    key={src.id}
                    type="button"
                    onClick={() => {
                      setBasemapId(src.id);
                      setShowBasemapPicker(false);
                    }}
                    className={`${CTRL_BTN} ${active ? MAP_CTRL_ARMED : ''}`}
                    title={src.name}
                    aria-label={src.name}
                    aria-pressed={active}
                  >
                    <Icon size={16} />
                  </button>
                );
              })}
              <span aria-hidden className={MAP_CTRL_DIVIDER} />
              <button
                type="button"
                onClick={() => setViewMode(is3d ? 'flat' : '3d')}
                className={`${CTRL_BTN} ${is3d ? MAP_CTRL_ARMED : ''}`}
                aria-label="3D view"
                aria-pressed={is3d}
                title={is3d ? 'Flat view' : '3D view'}
              >
                <Box size={16} />
              </button>
            </div>
          )}
        </div>
        <button type="button" onClick={handleZoomIn} className={CTRL_BTN} aria-label="Zoom in">
          <Plus size={16} />
        </button>
        <button type="button" onClick={handleZoomOut} className={CTRL_BTN} aria-label="Zoom out">
          <Minus size={16} />
        </button>
      </div>

      <BottomIsland z="z-[1000]" barClassName="max-w-[calc(100%-7rem)]" glass>
          <button
            type="button"
            onClick={handleOpenReadout}
            style={{ height: THUMB }}
            className="min-w-0 flex items-center gap-1.5 px-2 rounded-full text-primary text-[10pt] font-mono active:scale-95 transition-all select-none"
            aria-label="Show coordinate detail"
          >
            <span className="truncate">{activeCoordText}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (!onOpenMyLocation) { handleRecenterGps(); return; }
              if (gpsPositionRef.current) setGpsSelected(true);
              onOpenMyLocation();
            }}
            style={{ width: THUMB, height: THUMB }}
            className={`shrink-0 rounded-full flex items-center justify-center active:scale-95 transition-all ${
              myLocationShared ? 'text-themegreen' : 'text-tertiary hover:text-primary'
            }`}
            aria-label="My location"
            title="My location"
          >
            <LocateFixed size={16} />
          </button>
      </BottomIsland>

      <div className="absolute right-3 z-[1000] flex items-center gap-1.5 top-[calc(var(--drawer-header-h,0px)+0.75rem)]">
        {showAttribution && (
          <span className="text-[9pt] text-secondary bg-themewhite2/80 dark:bg-themewhite3/80
            backdrop-blur-sm px-2 py-0.5 rounded-md animate-fadeIn">
            {attributionText}
          </span>
        )}
        <button
          type="button"
          onClick={toggleAttribution}
          className={CTRL_BTN}
          aria-label="Map attribution"
        >
          <Info size={16} />
        </button>
      </div>
    </div>
  );
});

export default MapView;
