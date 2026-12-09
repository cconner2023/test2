import { useState, useCallback, useRef, useEffect, useMemo, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, MapPin, Route, Pentagon, Trash2, X, Ruler, Undo2, Plus, Check, Navigation, Layers, Pencil, Clock, MessageSquare, Share2, Copy, LocateFixed, RadioTower, Spline, Hexagon } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { AddFab } from '@/Components/primitives/AddFab';
import { ActionPill } from '@/Components/primitives/ActionPill';
import { ActionButton } from '@/Components/primitives/ActionButton';
import { FooterPill } from '@/Components/primitives/FooterPill';
import { FillBar } from '@/Components/primitives/FillBar';
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog';

function waypointGlyphIcon(type: WaypointType): LucideIcon {
  return ((props: { size?: number }) => (
    <WaypointIcon type={type} color="currentColor" size={props.size ?? 16} />
  )) as unknown as LucideIcon;
}
import { LoadingOverlay } from '@/Components/primitives/LoadingOverlay';
import { BaseDrawer } from '@/Components/primitives/BaseDrawer';
import { Sheet } from '@/Components/primitives/Sheet';
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill';
import { PaneCard, type PaneCardProps } from '@/Components/primitives/PaneCard';
import { DesktopRail } from '@/Components/primitives/DesktopRail';
import { ContentWrapper } from '@/Components/primitives/ContentWrapper';
import { useEscBackout } from '../../Hooks/useEscBackout';
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay';
import { FieldCell, FieldGrid } from '@/Components/primitives/FieldCell';
import { ListGroupLabel } from '@/Components/primitives/Section';
import { ListItemRow } from '@/Components/primitives/ListItemRow';
import { SearchInput } from '@/Components/primitives/SearchInput';
import { useGeolocation } from '../../Hooks/useGeolocation';
import { useIsMobile } from '../../Hooks/useIsMobile';
import { useAuth } from '../../Hooks/useAuth';
import { getOverlays } from '../../lib/mapOverlayService';
import { getLocalMapOverlay, getAllLocalMapOverlays } from '../../lib/offlineDb';
import { cachedTrackingSenders } from '../../Hooks/useTrackingBoardData';
import { useMapOverlayWrite } from '../../Hooks/useMapOverlayWrite';
import { useMapOverlaySync } from '../../Hooks/useMapOverlaySync';
import { useInvalidation } from '../../stores/useInvalidationStore';
import { loadCachedClinicUsers } from '../../lib/clinicUsersCache';
import {
  downloadTilesForOverlay,
  evictOverlayTiles,
  getAllTileMeta,
  computeOverlayBbox,
  type TileMetadata,
} from '../../lib/mapTileService';
import { getClinicDetails } from '../../lib/supervisorService';
import { listLocations } from '../../lib/adminService';
import type { OverlayFeature, DrawMode, WaypointType } from '../../Types/MapOverlayTypes';
import type { LocalMapOverlay, MapOverlay } from '../../Types/MapOverlayTypes';
import { DEFAULT_FEATURE_STYLE, WAYPOINT_LABELS, PIN_GLYPHS } from '../../Types/MapOverlayTypes';
import { WaypointIcon } from './WaypointIcon';
import MapView from './MapView';
import type { MapViewHandle, PresenceMarker } from './MapView';
import {
  presenceOverlayId,
  isPresenceOverlayId,
  presenceFeatureId,
  parsePresenceUserId,
  buildPresenceOverlayParams,
  buildPresenceFeature,
  PRESENCE_OVERLAY_NAME,
} from '../../lib/presenceOverlay';
import { useBetaFlag } from '../../lib/betaFeatures';
import { useCalendarStore } from '../../stores/useCalendarStore';
import { useMapPrefsStore } from '../../stores/useMapPrefsStore';
import { formatBearing } from '../../lib/declination';
import { MapSettingsBody } from './MapSettingsDrawer';
import { FeatureEditor } from './FeatureEditor';
import { MapOverlayTree } from './MapOverlayTree';
import { MapOverlayBreadcrumb } from './MapOverlayBreadcrumb';
import { cloneFeatureForOverlay } from '../../lib/cloneFeature';
import { useNavigationStore } from '../../stores/useNavigationStore';
import { resolveExact, resolveSearch, searchAddresses, type SearchResult } from './searchResolver';
import { SearchResults, SearchResultRow } from '@/Components/SearchResults';
import { SearchDropdownGroup } from '@/Components/primitives/SearchDropdown';
import type { SearchResultType } from '../../Types/CatTypes';
import { useMapSearchStore } from '../../stores/useMapSearchStore';
import { useShellSearchStore } from '../../stores/useShellSearchStore';
import {
  MapSearchModeBar,
  GridSearchField,
  LatLngSearchField,
  gridQueryOf,
  latLngQueryOf,
  EMPTY_GRID,
  EMPTY_LATLNG,
  type GridParts,
  type LatLngParts,
  type MapSearchMode,
} from './MapSearchField';
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu';
import { OverlayHeaderMenu } from '@/Components/primitives/OverlayHeaderMenu';
import { HeaderMenuPill } from '@/Components/primitives/HeaderMenuPill';
import { MAP_SHEET_VH, MAP_SHEET_BODY_PX, SHEET_LIFT_TRANSFORM } from '@/Components/primitives/mapSheet';
import { useRestingBottom, remeasureRestingBottoms } from '../../Hooks/useRestingBottom';
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu';
import { useShareToChat } from '../Messages/ChatSendPicker';
import { parseGPX, serializeGPX } from '../../lib/gpx';
import { parseKML, serializeKML } from '../../lib/kml';
import { registerAllImportedBasemaps, importMBTiles, deleteImportedBasemap, type MBTilesImportProgress } from '../../lib/mapImporters/mbtiles';
import { importGeoPdf, type GeoPdfImportProgress } from '../../lib/mapImporters/geopdf';
import { TILE_SOURCES } from '../../lib/mapTileService';
import { GeoPdfImportForm } from './GeoPdfImportForm';
import { latLngToUTM } from './utmProjection';
import { latLngToMgrs, mgrsSquareLabel } from '../../lib/mgrsFormat';
import { copyText } from '../../Utilities/clipboardUtils';
import { downloadBlob } from '../../Utilities/downloadUtils';
import { toDateKey } from '../../Utilities/dates';

function ReadoutGrid({ rows, cols = 1 }: { rows: { label: string; value: string }[]; cols?: 1 | 2 }) {
  return (
    <FieldGrid cols={cols}>
      {rows.map(row => (
        <FieldCell key={row.label} bare label={row.label}>
          <div className="text-[10pt] font-mono text-primary truncate" title={row.value}>{row.value}</div>
        </FieldCell>
      ))}
    </FieldGrid>
  );
}

function featureNavTarget(feature: OverlayFeature): { point: [number, number]; via: string } | null {
  if (feature.geometry.length === 0) return null;
  if (feature.type === 'waypoint') {
    return { point: feature.geometry[0], via: WAYPOINT_LABELS[feature.waypoint_type ?? 'circle'] };
  }
  if (feature.type === 'route') return { point: feature.geometry[0], via: 'Route start' };
  let lat = 0;
  let lng = 0;
  for (const [a, b] of feature.geometry) { lat += a; lng += b; }
  const n = feature.geometry.length;
  return { point: [lat / n, lng / n], via: 'Area centre' };
}

function featureNavLabel(feature: OverlayFeature): string {
  return feature.label
    || (feature.type === 'waypoint' ? 'Waypoint' : feature.type === 'route' ? 'Route' : 'Area');
}

function FeatureNavIcon({ feature }: { feature: OverlayFeature }) {
  if (feature.type === 'waypoint') {
    return <WaypointIcon type={feature.waypoint_type ?? 'circle'} color={feature.style.color} size={20} />;
  }
  if (feature.type === 'route') return <Spline size={16} color={feature.style.color} />;
  return <Hexagon size={16} color={feature.style.color} />;
}

function formatMetres(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`;
}

function VertexSearch({ features, from, onAdd }: {
  features: OverlayFeature[];
  from: [number, number] | null;
  onAdd: (lat: number, lng: number) => void;
}) {
  const bearingReference = useMapPrefsStore(s => s.bearingReference);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const matches = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return [];
    const out: { feature: OverlayFeature; point: [number, number]; via: string; grid: string }[] = [];
    for (const feature of features) {
      const target = featureNavTarget(feature);
      if (!target) continue;
      const grid = latLngToMgrs(target.point[0], target.point[1], 5) || '';
      const hay = `${featureNavLabel(feature)} ${target.via} ${grid} ${feature.notes ?? ''}`.toLowerCase();
      if (!hay.includes(q)) continue;
      out.push({ feature, point: target.point, via: target.via, grid: grid || '—' });
      if (out.length === 8) break;
    }
    return out;
  }, [features, value]);

  const add = useCallback((lat: number, lng: number) => {
    setValue('');
    setError(null);
    onAdd(lat, lng);
  }, [onAdd]);

  const submit = useCallback(async () => {
    const q = value.trim();
    if (!q || busy) return;
    if (matches.length > 0) {
      add(matches[0].point[0], matches[0].point[1]);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await resolveSearch(q);
      if (!r) {
        setError('No feature, coordinate or address matched');
        return;
      }
      add(r.lat, r.lng);
    } catch {
      setError('Lookup failed');
    } finally {
      setBusy(false);
    }
  }, [value, busy, matches, add]);

  return (
    <div>
      <div className="px-3 py-2 border-b border-primary/6">
        <SearchInput
          value={value}
          onChange={(v) => { setValue(v); setError(null); }}
          onSubmit={submit}
          placeholder="Feature, MGRS, UTM, lat/lng, address"
        />
      </div>
      {busy && <ErrorDisplay type="sync" strip message="Looking up…" />}
      {error && <ErrorDisplay type="error" strip message={error} />}
      {matches.map(({ feature, point, via, grid }) => {
        const leg = from ? haversine(from[0], from[1], point[0], point[1]) : null;
        return (
          <ListItemRow
            key={feature.id}
            className="px-3 py-2 border-b border-primary/6 active:scale-[0.99] transition-all"
            onClick={() => add(point[0], point[1])}
            left={(
              <span className="shrink-0 w-7 h-7 rounded-full bg-themewhite flex items-center justify-center">
                <FeatureNavIcon feature={feature} />
              </span>
            )}
            center={(
              <>
                <p className="text-[10pt] font-medium text-primary truncate">{featureNavLabel(feature)}</p>
                <p className="text-[9pt] text-tertiary truncate">{via} · {grid}</p>
              </>
            )}
            right={leg ? (
              <span className="shrink-0 text-right text-[9pt] font-mono tabular-nums text-tertiary leading-tight">
                {formatMetres(leg.distanceM)}
                <br />
                {formatBearing(leg.bearing, bearingReference, point[0], point[1])}
              </span>
            ) : undefined}
          />
        );
      })}
    </div>
  );
}

function TempRouteBody({ points, closed = false, features = [], onRemoveVertex, onAddVertex }: {
  points: [number, number][];
  closed?: boolean;
  features?: OverlayFeature[];
  onRemoveVertex?: (index: number) => void;
  onAddVertex?: (lat: number, lng: number) => void;
}) {
  const bearingReference = useMapPrefsStore(s => s.bearingReference);
  if (points.length === 0) return null;
  const search = onAddVertex && !closed
    ? <VertexSearch features={features} from={points[points.length - 1]} onAdd={onAddVertex} />
    : null;
  if (points.length < 2) {
    return (
      <div>
        {search}
        <ErrorDisplay type="info" strip message="Tap the map to set the next end point." />
      </div>
    );
  }
  let totalM = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const [aLat, aLng] = points[i];
    const [bLat, bLng] = points[i + 1];
    totalM += haversine(aLat, aLng, bLat, bLng).distanceM;
  }
  const [sLat, sLng] = points[0];
  const [eLat, eLng] = points[points.length - 1];
  const { bearing } = haversine(sLat, sLng, eLat, eLng);
  const metrics: Array<{ label: string; value: string }> = [
    { label: 'Shape', value: closed ? 'Closed (area)' : 'Open (route)' },
    { label: 'Distance', value: formatMetres(totalM) },
    { label: 'Bearing', value: formatBearing(bearing, bearingReference, (sLat + eLat) / 2, (sLng + eLng) / 2) },
    { label: 'Legs', value: String(closed ? points.length : points.length - 1) },
  ];
  const ends: Array<{ label: string; value: string }> = [
    { label: 'Start', value: latLngToMgrs(sLat, sLng, 5) || '—' },
    { label: 'End', value: latLngToMgrs(eLat, eLng, 5) || '—' },
  ];
  const canRemove = points.length > 2;
  return (
    <div>
      {search}
      <ReadoutGrid cols={2} rows={metrics} />
      <ReadoutGrid rows={ends} />
      <ListGroupLabel>Vertices</ListGroupLabel>
      {points.map(([lat, lng], idx) => {
        const isEnd = idx === points.length - 1;
        const role = idx === 0 ? 'Start' : isEnd ? 'End' : `Via ${idx}`;
        const coord = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
        const legLabel = idx > 0 ? (() => {
          const [pLat, pLng] = points[idx - 1];
          const leg = haversine(pLat, pLng, lat, lng);
          return `${formatMetres(leg.distanceM)} · ${formatBearing(leg.bearing, bearingReference, (pLat + lat) / 2, (pLng + lng) / 2)}`;
        })() : null;
        return (
          <div key={idx}>
            {legLabel && (
              <div className="px-3 py-1 text-[9pt] font-mono text-tertiary border-b border-primary/6">
                ↓ {legLabel}
              </div>
            )}
            <ListItemRow
              as="div"
              className="px-3 py-1 border-b border-primary/6 last:border-b-0"
              left={<span className="w-12 shrink-0 text-[9pt] font-medium text-tertiary">{role}</span>}
              center={<div className="text-[10pt] font-mono text-primary truncate" title={coord}>{coord}</div>}
              right={onRemoveVertex && canRemove ? (
                <ActionButton
                  icon={X}
                  iconSize={14}
                  variant="danger"
                  label={`Remove ${role}`}
                  onClick={() => onRemoveVertex(idx)}
                />
              ) : undefined}
            />
          </div>
        );
      })}
    </div>
  );
}

function TempPointBody({ lat, lng }: { lat: number; lng: number }) {
  const mgrs = latLngToMgrs(lat, lng, 5) || '—';
  let utm = '—';
  try {
    const u = latLngToUTM(lat, lng);
    const e = Math.round(u.easting).toString().padStart(7, '0');
    const n = Math.round(u.northing).toString().padStart(7, '0');
    utm = `${u.zone}${u.northern ? 'N' : 'S'} ${e} ${n}`;
  } catch {  }
  return (
    <ReadoutGrid
      rows={[
        { label: 'MGRS', value: mgrs },
        { label: 'UTM', value: utm },
        { label: 'Lat / Lng', value: `${lat.toFixed(6)}, ${lng.toFixed(6)}` },
      ]}
    />
  );
}

function presenceAgeLabel(iso: string): string {
  const min = (Date.now() - new Date(iso).getTime()) / 60_000;
  if (min < 1) return 'just now';
  if (min < 60) return `${Math.round(min)}m ago`;
  if (min < 1440) return `${Math.round(min / 60)}h ago`;
  return `${Math.round(min / 1440)}d ago`;
}

function LocationRows({ rows, note }: { rows: { label: string; value: string }[]; note: ReactNode }) {
  return (
    <div>
      <ReadoutGrid rows={rows} />
      <p className="px-3 py-2 text-[9pt] text-tertiary">{note}</p>
    </div>
  );
}

function LocationBody({ fix, shared, label, marker }: {
  fix: { lat: number; lng: number; accuracy: number } | null;
  shared: boolean;
  label: string;
  marker?: { lat: number; lng: number; updatedAt: string } | null;
}) {
  if (marker) {
    return (
      <LocationRows
        rows={[
          { label: 'MGRS', value: latLngToMgrs(marker.lat, marker.lng, 5) || '—' },
          { label: 'Lat / Lng', value: `${marker.lat.toFixed(6)}, ${marker.lng.toFixed(6)}` },
          { label: 'Shared', value: presenceAgeLabel(marker.updatedAt) },
        ]}
        note={<>Dropped by <span className="text-primary">{label}</span>. Only they can move or retract it.</>}
      />
    );
  }
  if (!fix) {
    return (
      <p className="px-4 py-4 text-[10pt] text-tertiary">
        No GPS fix yet. Allow location access, then use the locate action to start a fix.
      </p>
    );
  }
  return (
    <LocationRows
      rows={[
        { label: 'MGRS', value: latLngToMgrs(fix.lat, fix.lng, 5) || '—' },
        { label: 'Lat / Lng', value: `${fix.lat.toFixed(6)}, ${fix.lng.toFixed(6)}` },
        { label: 'Accuracy', value: `±${Math.round(fix.accuracy)} m` },
      ]}
      note={shared
        ? <>Shared with your clinic as <span className="text-primary">{label}</span> on Personnel.</>
        : 'Not shared. Adding drops a marker your clinic can see until you move or remove it.'}
    />
  );
}


const IMPORT_PHASE_LABELS: Record<string, string> = {
  parsing: 'Reading file',
  streaming: 'Writing tiles',
  done: 'Finishing',
};

function ImportProgressBar({ progress }: { progress: { name: string; done: number; total: number; phase: string } }) {
  const pct = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;
  return (
    <div className="rounded-2xl bg-themewhite2 px-3.5 py-2.5 surface-shadow">
      <div className="flex items-center gap-2">
        <p className="flex-1 min-w-0 text-[10pt] font-medium text-primary truncate">{progress.name}</p>
        <span className="shrink-0 text-[9pt] uppercase tracking-wide text-tertiary">
          {IMPORT_PHASE_LABELS[progress.phase] ?? progress.phase}
        </span>
      </div>
      <FillBar
        className="mt-1.5"
        percent={pct}
        threshold={0}
        value={progress.total > 0
          ? `${progress.done.toLocaleString()} / ${progress.total.toLocaleString()} tiles`
          : 'Starting…'}
      />
    </div>
  );
}

interface MapOverlayPanelProps {
  isVisible: boolean;
  onClose: () => void;
  initialOverlayId?: string | null;
  initialFeatureId?: string | null;
}

const UI_TIMING = { FEEDBACK_DURATION: 4000 } as const;
const SNAP_PX = 22;

function haversine(lat1: number, lng1: number, lat2: number, lng2: number): { distanceM: number; bearing: number } {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const φ1 = toRad(lat1);
  const φ2 = toRad(lat2);
  const Δφ = toRad(lat2 - lat1);
  const Δλ = toRad(lng2 - lng1);

  const a = Math.sin(Δφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distanceM = R * c;

  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  const bearing = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;

  return { distanceM, bearing };
}

function closestSegmentInsertIndex(geometry: [number, number][], point: [number, number]): number {
  if (geometry.length < 2) return geometry.length;
  let bestIdx = 1;
  let bestDist = Infinity;
  const [px, py] = point;
  for (let i = 0; i < geometry.length - 1; i++) {
    const [ax, ay] = geometry[i];
    const [bx, by] = geometry[i + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let t = lenSq === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    const cx = ax + t * dx;
    const cy = ay + t * dy;
    const distSq = (px - cx) ** 2 + (py - cy) ** 2;
    if (distSq < bestDist) {
      bestDist = distSq;
      bestIdx = i + 1;
    }
  }
  return bestIdx;
}

export function MapOverlayPanel({ isVisible, onClose, initialOverlayId, initialFeatureId }: MapOverlayPanelProps) {
  const isMobile = useIsMobile();
  const { user, profile, clinicId, supervisingClinicId } = useAuth();
  const activeClinicId = supervisingClinicId ?? clinicId;
  const bearingReference = useMapPrefsStore(s => s.bearingReference);
  const basemapId = useMapPrefsStore(s => s.basemapId);

  useMapOverlaySync();
  const {
    writeOverlay,
    upsertFeature,
    removeFeature,
    writeOverlayMetadata,
    deleteOverlay: vaultDeleteOverlay,
  } = useMapOverlayWrite();
  const overlayGen = useInvalidation('mapOverlays');

  const { share: shareFeatureToChat, picker: shareToChatPicker } = useShareToChat({ zIndex: 1300 });

  const [showPopover, setShowPopover] = useState(false);
  const [showMobileTree, setShowMobileTree] = useState(false);
  const [showMyLocation, setShowMyLocation] = useState(false);
  const [locationSubjectUserId, setLocationSubjectUserId] = useState<string | null>(null);
  const [pinPickerPage, setPinPickerPage] = useState<number | null>(null);
  const [visibleOverlayIds, setVisibleOverlayIds] = useState<Set<string>>(new Set());
  const [overlayId, setOverlayId] = useState<string | null>(null);
  const [overlayName, setOverlayName] = useState('');
  const [features, setFeatures] = useState<OverlayFeature[]>([]);
  const [drawMode, setDrawMode] = useState<DrawMode>('pan');
  const [selectedFeatureId, setSelectedFeatureId] = useState<string | null>(null);
  const [isFeatureEditMode, setIsFeatureEditMode] = useState(false);
  useEffect(() => {
    setIsFeatureEditMode(false);
  }, [selectedFeatureId]);
  const [tempPoint, setTempPoint] = useState<{ lat: number; lng: number } | null>(null);
  const [tempRoute, setTempRoute] = useState<{
    points: [number, number][];
    anchorFeatureId: string | null;
    history: [number, number][][];
    closed: boolean;
  } | null>(null);
  const [showGrid, setShowGrid] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchMode, setSearchMode] = useState<MapSearchMode>('free');
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [gridParts, setGridParts] = useState<GridParts>(EMPTY_GRID);
  const [latLngParts, setLatLngParts] = useState<LatLngParts>(EMPTY_LATLNG);
  const [addressQuery, setAddressQuery] = useState('');
  const [addressHits, setAddressHits] = useState<SearchResult[]>([]);
  const [addressPending, setAddressPending] = useState(false);
  const pushRecent = useMapSearchStore(s => s.pushRecent);
  const recentSearches = useMapSearchStore(s => s.recentSearches);
  const clearRecents = useMapSearchStore(s => s.clearRecents);

  const [measurePoints, setMeasurePoints] = useState<[number, number][]>([]);
  const [measureResult, setMeasureResult] = useState<{ distanceM: number; bearing: number } | null>(null);

  const [pinType, setPinType] = useState<WaypointType>('circle');

  const [initialCenter, setInitialCenter] = useState<[number, number] | null>(null);

  const [overlays, setOverlays] = useState<LocalMapOverlay[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadedClinicId, setLoadedClinicId] = useState<string | null>(null);
  const listPending = loading || (!!activeClinicId && loadedClinicId !== activeClinicId);

  const [saveError, setSaveError] = useState<string | null>(null);
  const [savingOverlay, setSavingOverlay] = useState(false);
  const [mapCenter, setMapCenter] = useState<[number, number]>([0, 0]);
  const [mapZoom, setMapZoom] = useState(4);

  const inProgressGeometry = useRef<[number, number][]>([]);
  const inProgressFeatureId = useRef<string | null>(null);

  const resetInProgressDrawing = useCallback(() => {
    inProgressGeometry.current = [];
    inProgressFeatureId.current = null;
  }, []);

  const skipDirtyRef = useRef(true);
  const [isDirty, setIsDirty] = useState(false);
  const [confirmDiscardClose, setConfirmDiscardClose] = useState(false);

  const lastSavedFeaturesRef = useRef<OverlayFeature[]>([]);
  const lastSavedMetadataRef = useRef<{ name: string; center: [number, number]; zoom: number } | null>(null);
  const overlayCreatedRef = useRef<Set<string>>(new Set());
  const overlayReadyRef = useRef<Promise<unknown>>(Promise.resolve());
  const [confirmDeleteOverlayId, setConfirmDeleteOverlayId] = useState<string | null>(null);
  const [confirmDeleteFeature, setConfirmDeleteFeature] = useState<{ overlayId: string; featureId: string } | null>(null);

  const mapRef = useRef<MapViewHandle>(null);
  const gpxKmlInputRef = useRef<HTMLInputElement>(null);
  const mbtilesInputRef = useRef<HTMLInputElement>(null);
  const hasAutoNavigated = useRef(false);
  const [searchPending, setSearchPending] = useState(false);
  const searchPendingRef = useRef(false);

  const [tileMetaMap, setTileMetaMap] = useState<Map<string, TileMetadata>>(new Map());
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<{ done: number; total: number } | null>(null);

  const { position, startWatching, stopWatching } = useGeolocation();

  const gpsPosition = position
    ? { lat: position.lat, lng: position.lng, accuracy: position.accuracy }
    : null;

  const allEvents = useCalendarStore(s => s.events);

  const linkedOverlayIds = useMemo(() => {
    const ids = new Set<string>();
    for (const e of allEvents) {
      if (activeClinicId && e.clinic_id !== activeClinicId) continue;
      const id = e.structured_location?.overlay_id;
      if (id) ids.add(id);
    }
    return ids;
  }, [allEvents, activeClinicId]);

  const openCalendarEvent = useNavigationStore(s => s.openCalendarEvent);

  const handleJumpToLinkedEvent = useCallback((targetOverlayId: string) => {
    const next = allEvents
      .filter(e => e.structured_location?.overlay_id === targetOverlayId)
      .sort((a, b) => a.start_time.localeCompare(b.start_time))[0];
    if (!next) return;
    openCalendarEvent(next.id);
  }, [allEvents, openCalendarEvent]);

  const presenceBeta = useBetaFlag('teamPresence');
  const [userLabels, setUserLabels] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    loadCachedClinicUsers().then(users => {
      setUserLabels(new Map(users.map(u => [
        u.id,
        [u.rank, u.lastName].filter(Boolean).join(' ') || u.firstName || u.id.slice(0, 8),
      ])));
    });
  }, []);

  const presenceOverlay = activeClinicId
    ? overlays.find(o => o.id === presenceOverlayId(activeClinicId)) ?? null
    : null;

  const seededPresenceIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!presenceOverlay || seededPresenceIdRef.current === presenceOverlay.id) return;
    seededPresenceIdRef.current = presenceOverlay.id;
    setVisibleOverlayIds(prev => new Set([...prev, presenceOverlay.id]));
  }, [presenceOverlay]);

  const presenceVisible = presenceOverlay != null && visibleOverlayIds.has(presenceOverlay.id);

  const presenceMarkers: PresenceMarker[] = (presenceBeta && presenceVisible ? (presenceOverlay?.features ?? []) : [])
    .map(f => {
      const uid = parsePresenceUserId(f.id);
      const point = f.geometry[0];
      if (!uid || !point) return null;
      return {
        userId: uid,
        lat: point[0],
        lng: point[1],
        timestamp: f.updated_at,
        label: userLabels.get(uid) || f.label || f.mgrs || uid.slice(0, 8),
      };
    })
    .filter((m) => m !== null);

  const myLocationShared = user != null
    && (presenceOverlay?.features ?? []).some(f => f.id === presenceFeatureId(user.id));

  const myPresenceLabel = user
    ? (userLabels.get(user.id)
      || [profile?.rank, profile?.lastName].filter(Boolean).join(' ')
      || profile?.firstName
      || user.id.slice(0, 8))
    : '';

  const subjectMarker = useMemo(() => {
    if (!locationSubjectUserId || locationSubjectUserId === user?.id) return null;
    const feature = (presenceOverlay?.features ?? []).find(f => f.id === presenceFeatureId(locationSubjectUserId));
    const point = feature?.geometry[0];
    if (!feature || !point) return null;
    return {
      lat: point[0],
      lng: point[1],
      updatedAt: feature.updated_at,
      label: userLabels.get(locationSubjectUserId) || feature.label || locationSubjectUserId.slice(0, 8),
    };
  }, [locationSubjectUserId, user, presenceOverlay, userLabels]);

  const handleAddOrUpdateMyLocation = useCallback(async () => {
    if (!user || !activeClinicId || !position) return;
    const cid = activeClinicId;
    const pid = presenceOverlayId(cid);
    const label = myPresenceLabel;
    if (!(await getLocalMapOverlay(pid))) {
      await writeOverlay(buildPresenceOverlayParams(cid, [position.lat, position.lng], Math.max(mapZoom, 13)));
    }
    const feature = buildPresenceFeature({
      clinicId: cid, userId: user.id, label, lat: position.lat, lng: position.lng, now: new Date().toISOString(),
    });
    await upsertFeature({ overlayId: pid, clinicId: cid, feature });
    const updated = await getLocalMapOverlay(pid);
    if (updated) {
      setOverlays(prev => prev.some(o => o.id === pid) ? prev.map(o => o.id === pid ? updated : o) : [...prev, updated]);
    }
  }, [user, activeClinicId, position, myPresenceLabel, mapZoom, writeOverlay, upsertFeature]);

  const handleFocusPersonnel = useCallback(() => {
    const bbox = computeOverlayBbox(presenceOverlay?.features ?? []);
    if (bbox) mapRef.current?.fitBounds(bbox);
  }, [presenceOverlay]);

  const handleRemoveMyLocation = useCallback(async () => {
    if (!user || !activeClinicId) return;
    const cid = activeClinicId;
    const pid = presenceOverlayId(cid);
    await removeFeature({ overlayId: pid, clinicId: cid, featureId: presenceFeatureId(user.id) });
    const updated = await getLocalMapOverlay(pid);
    setOverlays(prev => prev.map(o => o.id === pid ? (updated ?? o) : o));
  }, [user, activeClinicId, removeFeature]);

  const handleCenterOnMe = useCallback(() => {
    if (!position) return;
    mapRef.current?.flyTo(position.lat, position.lng, Math.max(mapZoom, 15));
  }, [position, mapZoom]);

  const pendingLocateRef = useRef(false);

  const handleOpenMyLocation = useCallback(() => {
    setTempPoint(null);
    setTempRoute(null);
    setShowMobileTree(false);
    setSelectedFeatureId(null);
    setLocationSubjectUserId(null);
    setShowMyLocation(true);
    if (position) {
      pendingLocateRef.current = false;
      mapRef.current?.flyTo(position.lat, position.lng, Math.max(mapZoom, 15));
    } else {
      pendingLocateRef.current = true;
      startWatching();
    }
  }, [position, mapZoom, startWatching]);

  useEffect(() => {
    if (!pendingLocateRef.current || !position) return;
    pendingLocateRef.current = false;
    mapRef.current?.flyTo(position.lat, position.lng, Math.max(mapZoom, 15));
  }, [position, mapZoom]);

  const canShareLocation = !!user && !!activeClinicId && presenceBeta;

  const handleCloseLocation = useCallback(() => {
    setShowMyLocation(false);
    setLocationSubjectUserId(null);
  }, []);

  useEffect(() => {
    if (locationSubjectUserId && locationSubjectUserId !== user?.id && !subjectMarker) handleCloseLocation();
  }, [locationSubjectUserId, user, subjectMarker, handleCloseLocation]);

  const locationMenuItems: ContextMenuItem[] = useMemo(() => {
    if (subjectMarker) {
      return [{
        key: 'center',
        label: `Center on ${subjectMarker.label}`,
        icon: LocateFixed,
        onAction: () => mapRef.current?.flyTo(subjectMarker.lat, subjectMarker.lng, Math.max(mapZoom, 15)),
      }];
    }
    const items: ContextMenuItem[] = [
      position
        ? { key: 'center', label: 'Center on my location', icon: LocateFixed, onAction: handleCenterOnMe }
        : { key: 'fix', label: 'Get my location', icon: LocateFixed, onAction: startWatching },
    ];
    if (canShareLocation && position) {
      items.push({
        key: 'share',
        label: myLocationShared ? 'Update my location' : 'Add to Personnel',
        icon: myLocationShared ? RadioTower : MapPin,
        variant: myLocationShared ? 'success' : undefined,
        onAction: handleAddOrUpdateMyLocation,
      });
    }
    if (canShareLocation && myLocationShared) {
      items.push({
        key: 'remove',
        label: 'Remove from Personnel',
        icon: Trash2,
        destructive: true,
        onAction: handleRemoveMyLocation,
      });
    }
    return items;
  }, [subjectMarker, mapZoom, position, handleCenterOnMe, startWatching, canShareLocation, myLocationShared, handleAddOrUpdateMyLocation, handleRemoveMyLocation]);

  const locationHeaderMenu = <OverlayHeaderMenu items={locationMenuItems} align="left" />;
  const locationTitle = subjectMarker ? subjectMarker.label : 'My location';

  const [importedReloadKey, setImportedReloadKey] = useState(0);
  useEffect(() => {
    if (!isVisible) return;
    registerAllImportedBasemaps();
  }, [isVisible, importedReloadKey]);

  const [mbtilesProgress, setMbtilesProgress] = useState<{ name: string; done: number; total: number; phase: string } | null>(null);
  const setBasemapId = useMapPrefsStore(s => s.setBasemapId);

  const handleImportMBTiles = useCallback(async (file: File) => {
    setMbtilesProgress({ name: file.name, done: 0, total: 0, phase: 'parsing' });
    const ctrl = importMBTiles(file, (p: MBTilesImportProgress) => {
      setMbtilesProgress(prev => prev ? { ...prev, done: p.done, total: p.total, phase: p.phase } : prev);
    });
    const meta = await ctrl.promise;
    setMbtilesProgress(null);
    if (meta) {
      setImportedReloadKey(k => k + 1);
      setBasemapId(meta.sourceId);
    } else {
      setSaveError(`Could not import ${file.name}`);
    }
  }, [setBasemapId]);

  const handleDeleteImportedBasemap = useCallback(async (sourceId: string) => {
    if (basemapId === sourceId) setBasemapId('osm');
    await deleteImportedBasemap(sourceId);
    delete TILE_SOURCES[sourceId];
    setImportedReloadKey(k => k + 1);
  }, [basemapId, setBasemapId]);

  const [geoPdfFormOpen, setGeoPdfFormOpen] = useState(false);
  const [geoPdfProgress, setGeoPdfProgress] = useState<{ name: string; done: number; total: number; phase: string } | null>(null);

  const handleOpenGeoPdfForm = useCallback(() => setGeoPdfFormOpen(true), []);

  const handleGeoPdfSubmit = useCallback(async (file: File, bounds: [number, number, number, number]) => {
    setGeoPdfProgress({ name: file.name, done: 0, total: 0, phase: 'parsing' });
    const ctrl = importGeoPdf(file, { bounds }, (p: GeoPdfImportProgress) => {
      setGeoPdfProgress(prev => prev ? { ...prev, done: p.done, total: p.total, phase: p.phase } : prev);
    });
    const meta = await ctrl.promise;
    setGeoPdfProgress(null);
    if (meta) {
      setImportedReloadKey(k => k + 1);
      setBasemapId(meta.sourceId);
      if (meta.bounds) setTimeout(() => mapRef.current?.fitBounds(meta.bounds!), 320);
    } else {
      setSaveError(`Could not import ${file.name}`);
    }
  }, [setBasemapId]);

  const importProgress = mbtilesProgress ?? geoPdfProgress;
  const importedBasemaps = Object.values(TILE_SOURCES).filter(src => src.imported);
  const [confirmDeleteBasemapId, setConfirmDeleteBasemapId] = useState<string | null>(null);
  const confirmDeleteBasemapName = confirmDeleteBasemapId
    ? TILE_SOURCES[confirmDeleteBasemapId]?.name ?? null
    : null;
  const handleConfirmDeleteBasemap = useCallback(() => {
    const id = confirmDeleteBasemapId;
    setConfirmDeleteBasemapId(null);
    if (id) handleDeleteImportedBasemap(id);
  }, [confirmDeleteBasemapId, handleDeleteImportedBasemap]);

  const [viewedReceived, setViewedReceived] = useState<{ feature: OverlayFeature; overlayName: string; overlayId: string } | null>(null);
  const ownSelected = features.find(f => f.id === selectedFeatureId) ?? null;
  const selectedFeature = ownSelected
    ?? (viewedReceived && viewedReceived.feature.id === selectedFeatureId ? viewedReceived.feature : null);
  const selectedIsViewOnly = !!selectedFeature && !ownSelected;
  const selectedOverlayName = selectedIsViewOnly ? viewedReceived!.overlayName : (overlayName.trim() || 'Overlay');
  const selectedOverlayId = selectedFeature ? (selectedIsViewOnly ? viewedReceived!.overlayId : overlayId) : null;

  useEffect(() => {
    if (selectedFeature || tempPoint || tempRoute) handleCloseLocation();
  }, [selectedFeature, tempPoint, tempRoute, handleCloseLocation]);
  useEffect(() => {
    if (selectedFeature || tempPoint || tempRoute || geoPdfFormOpen || showMyLocation) setShowPopover(false);
  }, [selectedFeature, tempPoint, tempRoute, geoPdfFormOpen, showMyLocation]);

  const persistFeature = useCallback((feature: OverlayFeature) => {
    if (!user || !activeClinicId || !overlayId) return;
    const oid = overlayId;
    const cid = activeClinicId;
    void (async () => {
      await overlayReadyRef.current;
      await upsertFeature({ overlayId: oid, clinicId: cid, feature });
      setOverlays(prev => prev.map(o => o.id === oid
        ? { ...o, features: o.features.some(f => f.id === feature.id)
            ? o.features.map(f => f.id === feature.id ? feature : f)
            : [...o.features, feature] }
        : o));
    })();
  }, [user, activeClinicId, overlayId, upsertFeature]);

  const commitNewFeature = useCallback((feature: OverlayFeature) => {
    skipDirtyRef.current = true;
    setFeatures(prev => [...prev, feature]);
    lastSavedFeaturesRef.current = [...lastSavedFeaturesRef.current, feature];
    persistFeature(feature);
    return feature;
  }, [persistFeature]);

  const hasPendingChanges = useCallback((nextFeatures: OverlayFeature[]) => {
    const prev = lastSavedFeaturesRef.current;
    if (prev.length !== nextFeatures.length) return true;
    const prevById = new Map(prev.map(f => [f.id, f]));
    for (const f of nextFeatures) {
      const old = prevById.get(f.id);
      if (!old || JSON.stringify(old) !== JSON.stringify(f)) return true;
    }
    return false;
  }, []);

  useEffect(() => {
    if (!isVisible) {
      hasAutoNavigated.current = false;
      setShowPopover(false);
      return;
    }
    if (!activeClinicId) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([getOverlays(activeClinicId), getAllTileMeta()]).then(([result, meta]) => {
      if (cancelled) return;
      const loaded: LocalMapOverlay[] = result.ok ? result.data : [];
      if (result.ok) setOverlays(loaded);
      setTileMetaMap(meta);
      setLoading(false);
      setLoadedClinicId(activeClinicId);
      if (!hasAutoNavigated.current) {
        hasAutoNavigated.current = true;
        if (initialOverlayId) {
          const target = loaded.find(o => o.id === initialOverlayId);
          if (target) {
            const feat = initialFeatureId ? target.features.find(f => f.id === initialFeatureId) : null;
            handleOpenOverlay(target as MapOverlay, feat ? { focus: feat } : undefined);
          } else {
            handleNewOverlay({ recenter: true });
          }
        } else {
          const openable = loaded.filter(o => !isPresenceOverlayId(o.id));
          if (openable.length > 0) {
            const latest = openable.reduce((best, o) =>
              new Date(o.updated_at) > new Date(best.updated_at) ? o : best
            );
            handleOpenOverlay(latest as MapOverlay);
          } else {
            handleNewOverlay({ recenter: true });
          }
        }
      }
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVisible, activeClinicId, overlayGen]);

  const [receivedOverlays, setReceivedOverlays] = useState<LocalMapOverlay[]>([]);
  useEffect(() => {
    if (!isVisible || !activeClinicId) return;
    const senders = cachedTrackingSenders(activeClinicId);
    if (senders.size === 0) { setReceivedOverlays([]); return; }
    let cancelled = false;
    getAllLocalMapOverlays().then(all => {
      if (cancelled) return;
      setReceivedOverlays(all
        .filter(o => senders.has(o.clinic_id) && (o.target_clinic_ids?.includes(activeClinicId) ?? false))
        .map(o => ({ ...o, name: `${o.name || 'Untitled'} · ${senders.get(o.clinic_id)}`, features: o.features.filter(f => f.tracking) }))
        .filter(o => o.features.length > 0));
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [isVisible, activeClinicId, overlayGen]);
  const receivedIds = useMemo(() => new Set(receivedOverlays.map(o => o.id)), [receivedOverlays]);
  const seededReceivedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const fresh = receivedOverlays.map(o => o.id).filter(id => !seededReceivedRef.current.has(id));
    if (fresh.length === 0) return;
    for (const id of fresh) seededReceivedRef.current.add(id);
    setVisibleOverlayIds(prev => new Set([...prev, ...fresh]));
  }, [receivedOverlays]);

  const focusReceived = useCallback((overlay: LocalMapOverlay) => {
    setVisibleOverlayIds(prev => prev.has(overlay.id) ? prev : new Set([...prev, overlay.id]));
    const bbox = computeOverlayBbox(overlay.features);
    if (bbox) mapRef.current?.fitBounds(bbox);
  }, []);

  const userOverlays = useMemo(() => overlays.filter(o => !isPresenceOverlayId(o.id)), [overlays]);

  const personnelOverlay = useMemo(() => (
    presenceBeta && presenceOverlay && presenceOverlay.features.length > 0
      ? { ...presenceOverlay, name: PRESENCE_OVERLAY_NAME }
      : null
  ), [presenceBeta, presenceOverlay]);

  const treeOverlays = useMemo(
    () => [...userOverlays, ...receivedOverlays, ...(personnelOverlay ? [personnelOverlay] : [])],
    [userOverlays, receivedOverlays, personnelOverlay],
  );

  const readOnlyOverlayIds = useMemo(
    () => new Set([...receivedIds, ...(personnelOverlay ? [personnelOverlay.id] : [])]),
    [receivedIds, personnelOverlay],
  );

  const findAnyFeature = useCallback((featureId: string) => {
    for (const o of treeOverlays) {
      const feature = o.features.find(f => f.id === featureId);
      if (feature) return { feature, overlayId: o.id };
    }
    return null;
  }, [treeOverlays]);

  useEffect(() => {
    if (!saveError) return;
    const t = setTimeout(() => setSaveError(null), UI_TIMING.FEEDBACK_DURATION);
    return () => clearTimeout(t);
  }, [saveError]);

  useEffect(() => {
    if (!activeClinicId || initialCenter) return;
    let cancelled = false;
    (async () => {
      const details = await getClinicDetails(activeClinicId);
      if (cancelled) return;

      if (details.location_id) {
        const locs = await listLocations();
        if (cancelled) return;
        const loc = locs.find(l => l.id === details.location_id);
        if (loc?.lat != null && loc?.lon != null) {
          setInitialCenter([loc.lat, loc.lon]);
          return;
        }
        if (loc?.display_name) {
          const result = await resolveSearch(loc.display_name);
          if (cancelled || !result) return;
          setInitialCenter([result.lat, result.lng]);
          return;
        }
      }

      if (details.location) {
        const result = await resolveSearch(details.location);
        if (cancelled || !result) return;
        setInitialCenter([result.lat, result.lng]);
      }
    })();
    return () => { cancelled = true; };
  }, [activeClinicId, initialCenter]);

  const handleImportFile = useCallback(async (file: File) => {
    const lowerName = file.name.toLowerCase();
    const ext = lowerName.endsWith('.gpx') ? 'gpx' : lowerName.endsWith('.kml') ? 'kml' : null;
    if (!ext) {
      setSaveError('Unsupported file — use .gpx or .kml');
      return;
    }
    let text: string;
    try { text = await file.text(); }
    catch { setSaveError('Could not read file'); return; }

    const newId = crypto.randomUUID();
    try {
      const parsed = ext === 'gpx' ? parseGPX(text, newId) : parseKML(text, newId);
      const importName = parsed.suggestedName ?? file.name.replace(/\.[^/.]+$/, '');
      const stamped = parsed.features.map(f => ({ ...f, overlay_id: newId }));
      setOverlayId(newId);
      setOverlayName(importName);
      setFeatures(stamped);
      setDrawMode('pan');
      setSelectedFeatureId(null);
      setSearchQuery('');
      lastSavedFeaturesRef.current = [];
      lastSavedMetadataRef.current = null;
      resetInProgressDrawing();
      setShowPopover(false);
      setVisibleOverlayIds(prev => new Set([...prev, newId]));
      startWatching();
      skipDirtyRef.current = false;
      const bbox = computeOverlayBbox(stamped);
      if (bbox) setTimeout(() => mapRef.current?.fitBounds(bbox), 400);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Parse failed');
    }
  }, [startWatching]);

  const handleExportOverlay = useCallback((overlay: Pick<MapOverlay, 'name' | 'features'>, format: 'gpx' | 'kml') => {
    const text = format === 'gpx'
      ? serializeGPX(overlay.features, overlay.name || 'Overlay')
      : serializeKML(overlay.features, overlay.name || 'Overlay');
    const blob = new Blob([text], { type: format === 'gpx' ? 'application/gpx+xml' : 'application/vnd.google-earth.kml+xml' });
    downloadBlob(blob, `${(overlay.name || 'overlay').replace(/[^\w\-]+/g, '_')}.${format}`);
  }, []);

  const handleNewOverlay = useCallback((opts?: { recenter?: boolean }) => {
    const id = crypto.randomUUID();
    const center = initialCenter ?? mapCenter;
    const name = toDateKey(new Date());
    setOverlayId(id);
    setOverlayName(name);
    setFeatures([]);
    setDrawMode('pan');
    setSelectedFeatureId(null);
    setSearchQuery('');
    setTempRoute(null);
    overlayCreatedRef.current.add(id);
    lastSavedFeaturesRef.current = [];
    lastSavedMetadataRef.current = { name, center, zoom: mapZoom };
    resetInProgressDrawing();
    setShowPopover(false);
    setVisibleOverlayIds(prev => new Set([...prev, id]));
    startWatching();
    if (opts?.recenter && initialCenter) {
      setTimeout(() => mapRef.current?.flyTo(initialCenter[0], initialCenter[1], 12), 400);
    }
    skipDirtyRef.current = true;
    setIsDirty(false);
    if (user && activeClinicId) {
      overlayReadyRef.current = writeOverlay({ overlayId: id, clinicId: activeClinicId, name, center, zoom: mapZoom, features: [] })
        .then(saved => {
          if (saved) setOverlays(prev => prev.some(o => o.id === saved.id) ? prev : [...prev, saved]);
        });
    } else {
      overlayReadyRef.current = Promise.resolve();
    }
  }, [startWatching, initialCenter, mapCenter, mapZoom, user, activeClinicId, writeOverlay, resetInProgressDrawing]);

  const focusFeature = useCallback((feature: OverlayFeature, delay = 0) => {
    if (feature.geometry.length === 0) return;
    if (feature.type === 'waypoint' || feature.type === 'route') {
      const [lat, lng] = feature.geometry[0];
      const targetZoom = Math.max(mapZoom, 15);
      setTimeout(() => mapRef.current?.flyTo(lat, lng, targetZoom), delay);
    } else {
      const bbox = computeOverlayBbox([feature]);
      if (bbox) setTimeout(() => mapRef.current?.fitBounds(bbox), delay);
    }
  }, [mapZoom]);

  const handleOpenOverlay = useCallback((overlay: MapOverlay, opts?: { focus?: OverlayFeature; select?: OverlayFeature }) => {
    setOverlayId(overlay.id);
    setOverlayName(overlay.name);
    setFeatures(overlay.features);
    setDrawMode('pan');
    setSelectedFeatureId(null);
    setSearchQuery('');
    setTempRoute(null);
    skipDirtyRef.current = true;
    overlayReadyRef.current = Promise.resolve();
    overlayCreatedRef.current.add(overlay.id);
    lastSavedFeaturesRef.current = overlay.features;
    lastSavedMetadataRef.current = { name: overlay.name, center: overlay.center, zoom: overlay.zoom };
    setMapCenter(overlay.center);
    setMapZoom(overlay.zoom);
    resetInProgressDrawing();
    setShowPopover(false);
    setVisibleOverlayIds(prev => new Set([...prev, overlay.id]));
    startWatching();
    if (opts?.select) {
      setSelectedFeatureId(opts.select.id);
    } else if (opts?.focus) {
      setSelectedFeatureId(opts.focus.id);
      focusFeature(opts.focus, 400);
    } else if (overlay.features.length > 0) {
      const bbox = computeOverlayBbox(overlay.features);
      if (bbox) setTimeout(() => mapRef.current?.fitBounds(bbox), 400);
    } else if (initialCenter) {
      setTimeout(() => mapRef.current?.flyTo(initialCenter[0], initialCenter[1], 12), 400);
    }
  }, [startWatching, initialCenter, focusFeature]);

  const handleToggleVisible = useCallback((overlayId: string) => {
    setVisibleOverlayIds(prev => {
      const next = new Set(prev);
      if (next.has(overlayId)) next.delete(overlayId);
      else next.add(overlayId);
      return next;
    });
  }, []);

  const handleDeleteOverlay = useCallback((id: string) => {
    setConfirmDeleteOverlayId(id);
  }, []);

  const handleConfirmDeleteOverlay = useCallback(async () => {
    const id = confirmDeleteOverlayId;
    if (!id || !user) return;
    setConfirmDeleteOverlayId(null);
    await vaultDeleteOverlay(id);
    setOverlays(prev => prev.filter(o => o.id !== id));
    evictOverlayTiles(id).then(() => {
      setTileMetaMap(prev => {
        const next = new Map(prev);
        next.delete(id);
        return next;
      });
    });
  }, [confirmDeleteOverlayId, user, vaultDeleteOverlay]);

  const handleDownloadTiles = useCallback(async (overlay: MapOverlay) => {
    if (downloadingId) return;
    setDownloadingId(overlay.id);
    setDownloadProgress({ done: 0, total: 0 });
    try {
      const meta = await downloadTilesForOverlay(
        overlay.id,
        overlay.features,
        (done, total) => setDownloadProgress({ done, total }),
        basemapId,
      );
      if (meta) {
        setTileMetaMap(prev => new Map(prev).set(overlay.id, meta));
      }
    } finally {
      setDownloadingId(null);
      setDownloadProgress(null);
    }
  }, [downloadingId, basemapId]);

  const handleEvictTiles = useCallback(async (id: string) => {
    await evictOverlayTiles(id);
    setTileMetaMap(prev => {
      const next = new Map(prev);
      next.delete(id);
      return next;
    });
  }, []);

  const performClose = useCallback(() => {
    stopWatching();
    setDrawMode('pan');
    setSelectedFeatureId(null);
    setMeasurePoints([]);
    setMeasureResult(null);
    resetInProgressDrawing();
    onClose();
  }, [stopWatching, onClose, resetInProgressDrawing]);

  const dropPinAt = useCallback((lat: number, lng: number) => {
    if (!overlayId) return;
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const wptIndex = features.filter(f => f.type === 'waypoint').length + 1;
    const feature: OverlayFeature = {
      id,
      overlay_id: overlayId,
      type: 'waypoint',
      geometry: [[lat, lng]],
      label: `Point ${wptIndex}`,
      waypoint_type: pinType,
      style: { ...DEFAULT_FEATURE_STYLE },
      created_at: now,
      updated_at: now,
    };
    commitNewFeature(feature);
    setSelectedFeatureId(id);
    setPinPickerPage(null);
  }, [overlayId, pinType, features, commitNewFeature]);

  const commitTempRouteChange = useCallback((next: [number, number][]) => {
    setTempRoute(prev => prev ? ({
      ...prev,
      points: next,
      history: [...prev.history, prev.points].slice(-50),
    }) : null);
  }, []);

  const handleMapClick = useCallback((lat: number, lng: number) => {
    if (!overlayId) return;
    const now = new Date().toISOString();

    if (tempRoute) {
      if (tempRoute.points.length >= 3) {
        const [sLat, sLng] = tempRoute.points[0];
        const px = mapRef.current?.containerDistancePx(lat, lng, sLat, sLng) ?? Infinity;
        if (px < SNAP_PX) {
          const id = crypto.randomUUID();
          const closingPoints = [...tempRoute.points];
          const areaIndex = features.filter(f => f.type === 'area').length + 1;
          const feature: OverlayFeature = {
            id,
            overlay_id: overlayId,
            type: 'area',
            geometry: closingPoints,
            label: `Area ${areaIndex}`,
            style: { ...DEFAULT_FEATURE_STYLE },
            created_at: now,
            updated_at: now,
          };
          commitNewFeature(feature);
          setTempRoute(null);
          setSelectedFeatureId(id);
          return;
        }
      }
      commitTempRouteChange([...tempRoute.points, [lat, lng]]);
      return;
    }

    if (drawMode === 'measure') {
      if (measurePoints.length < 2) {
        const next = [...measurePoints, [lat, lng] as [number, number]];
        setMeasurePoints(next);
        if (next.length === 2) {
          setMeasureResult(haversine(next[0][0], next[0][1], next[1][0], next[1][1]));
        }
      } else {
        setMeasurePoints([[lat, lng]]);
        setMeasureResult(null);
      }
      return;
    }

    if (drawMode === 'pin') {
      dropPinAt(lat, lng);
      setDrawMode('pan');
      setTempPoint(null);
      return;
    }

    if (drawMode === 'route' || drawMode === 'area') {
      let bestPx = SNAP_PX;
      let snapped: [number, number] | null = null;
      for (const w of features) {
        if (w.type !== 'waypoint' || w.geometry.length === 0) continue;
        const [wLat, wLng] = w.geometry[0];
        const px = mapRef.current?.containerDistancePx(lat, lng, wLat, wLng) ?? Infinity;
        if (px < bestPx) {
          bestPx = px;
          snapped = [wLat, wLng];
        }
      }
      if (snapped) {
        lat = snapped[0];
        lng = snapped[1];
      }
    }

    if (drawMode === 'route') {
      inProgressGeometry.current = [...inProgressGeometry.current, [lat, lng]];

      if (inProgressGeometry.current.length === 1) {
        const id = crypto.randomUUID();
        inProgressFeatureId.current = id;
        const routeIndex = features.filter(f => f.type === 'route').length + 1;
        const feature: OverlayFeature = {
          id,
          overlay_id: overlayId,
          type: 'route',
          geometry: [...inProgressGeometry.current],
          label: `Route ${routeIndex}`,
          style: { ...DEFAULT_FEATURE_STYLE },
          created_at: now,
          updated_at: now,
        };
        setFeatures(prev => [...prev, feature]);
        setSelectedFeatureId(id);
      } else {
        const ipId = inProgressFeatureId.current;
        if (ipId) {
          setFeatures(prev => prev.map(f =>
            f.id === ipId ? { ...f, geometry: [...inProgressGeometry.current], updated_at: now } : f
          ));
        }
      }
      return;
    }

    if (drawMode === 'area') {
      inProgressGeometry.current = [...inProgressGeometry.current, [lat, lng]];

      if (inProgressGeometry.current.length === 1) {
        const id = crypto.randomUUID();
        inProgressFeatureId.current = id;
        const areaIndex = features.filter(f => f.type === 'area').length + 1;
        const feature: OverlayFeature = {
          id,
          overlay_id: overlayId,
          type: 'area',
          geometry: [...inProgressGeometry.current],
          label: `Area ${areaIndex}`,
          style: { ...DEFAULT_FEATURE_STYLE },
          created_at: now,
          updated_at: now,
        };
        setFeatures(prev => [...prev, feature]);
        setSelectedFeatureId(id);
      } else {
        const ipId = inProgressFeatureId.current;
        if (ipId) {
          setFeatures(prev => prev.map(f =>
            f.id === ipId ? { ...f, geometry: [...inProgressGeometry.current], updated_at: now } : f
          ));
        }
      }
      return;
    }

    if (drawMode === 'pan') {
      if (!isMobile) {
        setSelectedFeatureId(null);
        setTempPoint({ lat, lng });
      }
    }
  }, [drawMode, overlayId, measurePoints, features, pinType, isMobile, dropPinAt, tempRoute, commitTempRouteChange, commitNewFeature]);

  const handleGpsSelect = useCallback(() => {
    setSelectedFeatureId(null);
    setTempPoint(null);
  }, []);

  const handleMapLongPress = useCallback((lat: number, lng: number) => {
    if (!overlayId) return;
    if (drawMode === 'route' || drawMode === 'area' || drawMode === 'measure') return;
    setSelectedFeatureId(null);
    setTempPoint({ lat, lng });
  }, [overlayId, drawMode]);

  const handlePromoteTempPoint = useCallback(() => {
    if (!tempPoint) return;
    dropPinAt(tempPoint.lat, tempPoint.lng);
    setTempPoint(null);
  }, [tempPoint, dropPinAt]);

  const handleCloseTempPoint = useCallback(() => setTempPoint(null), []);

  const handleStartNavigation = useCallback((lat: number, lng: number, anchorFeatureId: string | null) => {
    if (!overlayId) return;
    setTempRoute({ points: [[lat, lng]], anchorFeatureId, history: [], closed: false });
    setTempPoint(null);
    setSelectedFeatureId(null);
    setDrawMode('pan');
    setPinPickerPage(null);
  }, [overlayId]);

  const handleCloseTempRoute = useCallback(() => setTempRoute(null), []);

  const handleTempRouteChange = useCallback((points: [number, number][]) => {
    commitTempRouteChange(points);
  }, [commitTempRouteChange]);

  const handleAddTempRouteVertex = useCallback((lat: number, lng: number) => {
    setTempRoute(prev => {
      if (!prev) return prev;
      return { ...prev, points: [...prev.points, [lat, lng] as [number, number]], history: [...prev.history, prev.points].slice(-50) };
    });
    mapRef.current?.flyTo(lat, lng);
  }, []);

  const handleRemoveTempRouteVertex = useCallback((index: number) => {
    setTempRoute(prev => {
      if (!prev || prev.points.length <= 2) return prev;
      const next = prev.points.filter((_, i) => i !== index);
      return { ...prev, points: next, history: [...prev.history, prev.points].slice(-50) };
    });
  }, []);

  const handleUndoTempRoute = useCallback(() => {
    setTempRoute(prev => {
      if (!prev || prev.history.length === 0) return prev;
      const last = prev.history[prev.history.length - 1];
      return { ...prev, points: last, history: prev.history.slice(0, -1) };
    });
  }, []);

  const handleSaveTempRouteAsFeature = useCallback(() => {
    if (!overlayId || !tempRoute || tempRoute.points.length < 2) return;
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const routeIndex = features.filter(f => f.type === 'route').length + 1;
    const feature: OverlayFeature = {
      id,
      overlay_id: overlayId,
      type: 'route',
      geometry: [...tempRoute.points],
      label: `Route ${routeIndex}`,
      style: { ...DEFAULT_FEATURE_STYLE },
      created_at: now,
      updated_at: now,
    };
    commitNewFeature(feature);
    setTempRoute(null);
    setSelectedFeatureId(id);
  }, [overlayId, tempRoute, features, commitNewFeature]);

  const handleSaveTempRouteAsArea = useCallback(() => {
    if (!overlayId || !tempRoute || tempRoute.points.length < 3) return;
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const areaIndex = features.filter(f => f.type === 'area').length + 1;
    const feature: OverlayFeature = {
      id,
      overlay_id: overlayId,
      type: 'area',
      geometry: [...tempRoute.points],
      label: `Area ${areaIndex}`,
      style: { ...DEFAULT_FEATURE_STYLE },
      created_at: now,
      updated_at: now,
    };
    commitNewFeature(feature);
    setTempRoute(null);
    setSelectedFeatureId(id);
  }, [overlayId, tempRoute, features, commitNewFeature]);

  const finishRoute = useCallback(() => {
    const ipId = inProgressFeatureId.current;
    const minPoints = drawMode === 'area' ? 3 : 2;
    if (ipId && inProgressGeometry.current.length >= minPoints) {
      const finished = features.find(f => f.id === ipId);
      if (finished) {
        lastSavedFeaturesRef.current = lastSavedFeaturesRef.current.some(f => f.id === ipId)
          ? lastSavedFeaturesRef.current.map(f => f.id === ipId ? finished : f)
          : [...lastSavedFeaturesRef.current, finished];
        persistFeature(finished);
        setIsDirty(hasPendingChanges(features));
      }
      setSelectedFeatureId(ipId);
    } else if (ipId) {
      const cleaned = features.filter(f => f.id !== ipId);
      skipDirtyRef.current = true;
      setFeatures(cleaned);
      setIsDirty(hasPendingChanges(cleaned));
    }
    resetInProgressDrawing();
  }, [drawMode, features, persistFeature, hasPendingChanges, resetInProgressDrawing]);

  const handleSaveClick = useCallback(async () => {
    if (!overlayId || !user || !activeClinicId) return;
    setSavingOverlay(true);
    try {
    let name = overlayName.trim();
    if (!name) {
      name = toDateKey(new Date());
      setOverlayName(name);
    }

    if (!overlayCreatedRef.current.has(overlayId)) {
      const saved = await writeOverlay({
        overlayId,
        clinicId: activeClinicId,
        name,
        center: mapCenter,
        zoom: mapZoom,
        features,
      });
      if (saved) {
        overlayCreatedRef.current.add(overlayId);
        lastSavedFeaturesRef.current = features;
        lastSavedMetadataRef.current = { name, center: mapCenter, zoom: mapZoom };
        setOverlays(prev => {
          const idx = prev.findIndex(o => o.id === saved.id);
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = saved;
            return next;
          }
          return [...prev, saved];
        });
        setIsDirty(false);
      } else {
        setSaveError('Failed to save overlay');
      }
      return;
    }

    const prevFeatures = lastSavedFeaturesRef.current;
    const prevById = new Map(prevFeatures.map(f => [f.id, f]));
    const nextById = new Map(features.map(f => [f.id, f]));
    const toUpsert: OverlayFeature[] = [];
    for (const f of features) {
      const old = prevById.get(f.id);
      if (!old || JSON.stringify(old) !== JSON.stringify(f)) toUpsert.push(f);
    }
    const toRemove: string[] = [];
    for (const f of prevFeatures) {
      if (!nextById.has(f.id)) toRemove.push(f.id);
    }

    for (const f of toUpsert) {
      await upsertFeature({ overlayId, clinicId: activeClinicId, feature: f });
    }
    for (const id of toRemove) {
      await removeFeature({ overlayId, clinicId: activeClinicId, featureId: id });
    }

    const meta = lastSavedMetadataRef.current;
    const metaChanged = !meta
      || meta.name !== name
      || meta.center[0] !== mapCenter[0]
      || meta.center[1] !== mapCenter[1]
      || meta.zoom !== mapZoom;
    if (metaChanged) {
      await writeOverlayMetadata({
        overlayId,
        clinicId: activeClinicId,
        name,
        center: mapCenter,
        zoom: mapZoom,
      });
    }

    lastSavedFeaturesRef.current = features;
    lastSavedMetadataRef.current = { name, center: mapCenter, zoom: mapZoom };
    setOverlays(prev => prev.map(o => o.id === overlayId
      ? { ...o, name, center: mapCenter, zoom: mapZoom, features, updated_at: new Date().toISOString() }
      : o));
    setIsDirty(false);
    } finally {
      setSavingOverlay(false);
    }
  }, [overlayId, user, activeClinicId, overlayName, mapCenter, mapZoom, features, writeOverlay, upsertFeature, removeFeature, writeOverlayMetadata]);

  useEffect(() => {
    if (skipDirtyRef.current) {
      skipDirtyRef.current = false;
      return;
    }
    setIsDirty(true);
  }, [features]);

  const handleCancelDraft = useCallback(() => {
    skipDirtyRef.current = true;
    setFeatures(lastSavedFeaturesRef.current);
    setSelectedFeatureId(null);
    setIsDirty(false);
  }, []);

  const handleRenameOverlay = useCallback(async (overlay: LocalMapOverlay, name: string) => {
    if (!user || !activeClinicId) return;
    const clinicId = overlay.clinic_id ?? activeClinicId;
    await writeOverlayMetadata({ overlayId: overlay.id, clinicId, name });
    const now = new Date().toISOString();
    setOverlays(prev => prev.map(o => o.id === overlay.id ? { ...o, name, updated_at: now } : o));
    if (overlay.id === overlayId) {
      setOverlayName(name);
      if (lastSavedMetadataRef.current) {
        lastSavedMetadataRef.current = { ...lastSavedMetadataRef.current, name };
      }
    }
  }, [user, activeClinicId, overlayId, writeOverlayMetadata]);

  const handleSelectFeature = useCallback((feature: OverlayFeature, sourceOverlayId: string, opts?: { focus?: boolean }) => {
    if (drawMode === 'route' || drawMode === 'area') return;
    const focus = opts?.focus ?? true;
    if (isPresenceOverlayId(sourceOverlayId)) {
      const point = feature.geometry[0];
      if (focus && point) mapRef.current?.flyTo(point[0], point[1], Math.max(mapZoom, 15));
      const uid = parsePresenceUserId(feature.id);
      handleCloseTempPoint();
      handleCloseTempRoute();
      setLocationSubjectUserId(uid && uid !== user?.id ? uid : null);
      setShowMyLocation(true);
      return;
    }
    if (receivedIds.has(sourceOverlayId)) {
      const src = receivedOverlays.find(o => o.id === sourceOverlayId);
      setTempPoint(null);
      setViewedReceived({ feature, overlayName: src?.name || 'Overlay', overlayId: sourceOverlayId });
      setSelectedFeatureId(feature.id);
      if (focus) focusFeature(feature);
      return;
    }
    const switching = sourceOverlayId !== overlayId;
    setTempPoint(null);
    setSelectedFeatureId(feature.id);
    if (switching) {
      const target = overlays.find(o => o.id === sourceOverlayId);
      if (target) handleOpenOverlay(target as MapOverlay, focus ? { focus: feature } : { select: feature });
    } else if (focus) {
      focusFeature(feature);
    }
  }, [drawMode, overlayId, overlays, mapZoom, user, handleCloseTempPoint, handleCloseTempRoute, handleOpenOverlay, focusFeature, receivedIds, receivedOverlays]);

  const handlePresenceClick = useCallback((userId: string) => {
    handleCloseTempPoint();
    handleCloseTempRoute();
    setSelectedFeatureId(null);
    setLocationSubjectUserId(userId !== user?.id ? userId : null);
    setShowMyLocation(true);
    if (userId === user?.id && position) {
      mapRef.current?.flyTo(position.lat, position.lng, Math.max(mapZoom, 15));
    }
  }, [user, position, mapZoom, handleCloseTempPoint, handleCloseTempRoute]);

  const handleUpdateSelectedFeature = useCallback((updated: OverlayFeature) => {
    setFeatures(prev => prev.map(f => f.id === updated.id ? updated : f));
  }, []);

  const handleFeatureClick = useCallback((featureId: string) => {
    const own = features.find(f => f.id === featureId) ?? null;
    const hit = own ? { feature: own, overlayId: overlayId ?? '' } : findAnyFeature(featureId);
    if (tempRoute) {
      if (hit && hit.feature.geometry.length > 0) {
        const [lat, lng] = hit.feature.geometry[0];
        handleMapClick(lat, lng);
        return;
      }
    }
    if (drawMode !== 'pan' && drawMode !== 'drag') {
      if (drawMode === 'route' || drawMode === 'area' || drawMode === 'measure') {
        if (hit && hit.feature.geometry.length > 0) {
          const [lat, lng] = hit.feature.geometry[0];
          handleMapClick(lat, lng);
        }
      }
      return;
    }
    if (selectedFeatureId === featureId) {
      setTempPoint(null);
      setSelectedFeatureId(null);
      return;
    }
    if (own || !hit) {
      setTempPoint(null);
      setSelectedFeatureId(featureId);
      if (own) focusFeature(own);
      return;
    }
    handleSelectFeature(hit.feature, hit.overlayId, { focus: false });
  }, [drawMode, features, overlayId, handleMapClick, tempRoute, selectedFeatureId, focusFeature, findAnyFeature, handleSelectFeature]);

  const handleFeatureGeometryChange = useCallback((featureId: string, geometry: [number, number][]) => {
    setFeatures(prev => prev.map(f => f.id === featureId
      ? { ...f, geometry, updated_at: new Date().toISOString() }
      : f
    ));
  }, []);

  const handleFeatureVertexInsert = useCallback((featureId: string, latlng: [number, number]) => {
    setFeatures(prev => prev.map(f => {
      if (f.id !== featureId || f.type !== 'route' || f.geometry.length < 2) return f;
      const insertAt = closestSegmentInsertIndex(f.geometry, latlng);
      const next = [...f.geometry.slice(0, insertAt), latlng, ...f.geometry.slice(insertAt)];
      return { ...f, geometry: next, updated_at: new Date().toISOString() };
    }));
  }, []);

  const handleModeChange = useCallback((mode: DrawMode) => {
    if ((drawMode === 'route' || drawMode === 'area') && inProgressFeatureId.current) {
      finishRoute();
    }
    const next = mode === drawMode ? 'pan' : mode;
    setDrawMode(next);
    setMeasurePoints([]);
    setMeasureResult(null);
    if (next !== 'pan') setTempPoint(null);
    if (next !== 'pan') setTempRoute(null);
  }, [drawMode, finishRoute]);

  const handleToggleFeatureEditMode = useCallback(() => {
    setIsFeatureEditMode(prev => {
      const next = !prev;
      if (next) {
        if (drawMode !== 'drag') handleModeChange('drag');
      } else if (drawMode === 'drag') {
        handleModeChange('drag');
      }
      return next;
    });
  }, [drawMode, handleModeChange]);

  const handleSaveAndExitEdit = useCallback(() => {
    handleSaveClick();
    setIsFeatureEditMode(false);
    if (drawMode === 'drag') handleModeChange('drag');
  }, [handleSaveClick, drawMode, handleModeChange]);

  const handleCloseFeatureEditor = useCallback(() => {
    setSelectedFeatureId(null);
    setIsFeatureEditMode(false);
    if (drawMode === 'drag') handleModeChange('drag');
    setShowMobileTree(false);
  }, [drawMode, handleModeChange]);

  const handleFeatureBreadcrumbUp = useCallback(() => {
    setSelectedFeatureId(null);
    setIsFeatureEditMode(false);
    if (drawMode === 'drag') handleModeChange('drag');
    if (isMobile) setShowMobileTree(true);
  }, [drawMode, handleModeChange, isMobile]);

  useEscBackout(!isMobile && !!(showPopover || selectedFeature || tempPoint || tempRoute || geoPdfFormOpen || showMyLocation), () => {
    if (showPopover) { setShowPopover(false); return; }
    if (geoPdfFormOpen) { setGeoPdfFormOpen(false); return; }
    if (selectedFeature) { handleCloseFeatureEditor(); return; }
    if (tempPoint) { handleCloseTempPoint(); return; }
    if (tempRoute) { handleCloseTempRoute(); return; }
    if (showMyLocation) { handleCloseLocation(); return; }
  });

  const handleDeleteSelected = useCallback(() => {
    if (!selectedFeatureId || !overlayId) return;
    setConfirmDeleteFeature({ overlayId, featureId: selectedFeatureId });
  }, [selectedFeatureId, overlayId]);

  const handleForwardSelected = useCallback(() => {
    if (!selectedFeature || !overlayId) return;
    shareFeatureToChat({
      type: 'shared_ref',
      refKind: 'map-overlay',
      refId: overlayId,
      featureId: selectedFeature.id,
      label: selectedFeature.label
        || (selectedFeature.type === 'waypoint' ? 'Waypoint'
          : selectedFeature.type === 'route' ? 'Route'
          : 'Area'),
      subLabel: overlayName || 'Overlay',
    });
  }, [selectedFeature, overlayId, overlayName, shareFeatureToChat]);

  const handleNavigateSelected = useCallback(() => {
    if (!selectedFeature || selectedFeature.type !== 'waypoint' || selectedFeature.geometry.length === 0) return;
    const [lat, lng] = selectedFeature.geometry[0];
    handleStartNavigation(lat, lng, selectedFeature.id);
  }, [selectedFeature, handleStartNavigation]);

  const handleShareLocationSelected = useCallback(() => {
    if (!selectedFeature || selectedFeature.geometry.length === 0) return;
    const [lat, lng] = selectedFeature.geometry[0];
    const url = `https://www.google.com/maps?q=${lat},${lng}`;
    if (navigator.share) { navigator.share({ title: 'Location', url }).catch(() => {}); return; }
    void copyText(url, 'Location link copied');
  }, [selectedFeature]);

  const handleDeleteFeatureFromTree = useCallback((overlayId: string, featureId: string) => {
    setConfirmDeleteFeature({ overlayId, featureId });
  }, []);

  const [copyFeatureTarget, setCopyFeatureTarget] = useState<{ sourceOverlayId: string; featureId: string } | null>(null);

  const handleCopyFeatureToOverlay = useCallback((sourceOverlayId: string, featureId: string) => {
    setCopyFeatureTarget({ sourceOverlayId, featureId });
  }, []);

  const resolveCopySourceFeature = useCallback(
    (src: { sourceOverlayId: string; featureId: string }): OverlayFeature | null => {
      if (src.sourceOverlayId === overlayId) {
        const live = features.find(f => f.id === src.featureId);
        if (live) return live;
      }
      const ov = overlays.find(o => o.id === src.sourceOverlayId);
      return ov?.features.find(f => f.id === src.featureId) ?? null;
    },
    [overlayId, features, overlays],
  );

  const performCopyFeature = useCallback(async (target: 'new' | string) => {
    const src = copyFeatureTarget;
    setCopyFeatureTarget(null);
    if (!src || !activeClinicId) return;
    const source = resolveCopySourceFeature(src);
    if (!source) return;

    if (target === 'new') {
      const newOverlayId = crypto.randomUUID();
      const clone = cloneFeatureForOverlay(source, newOverlayId);
      const center: [number, number] = source.geometry[0] ?? mapCenter;
      await writeOverlay({
        overlayId: newOverlayId,
        clinicId: activeClinicId,
        name: source.label?.trim() || 'New overlay',
        center,
        zoom: Math.max(mapZoom, 13),
        features: [clone],
      });
      return;
    }

    const clone = cloneFeatureForOverlay(source, target);
    await upsertFeature({ overlayId: target, clinicId: activeClinicId, feature: clone });
    if (target === overlayId) {
      skipDirtyRef.current = true;
      setFeatures(prev => [...prev, clone]);
      lastSavedFeaturesRef.current = [...lastSavedFeaturesRef.current, clone];
    }
  }, [copyFeatureTarget, activeClinicId, resolveCopySourceFeature, overlayId, mapCenter, mapZoom, writeOverlay, upsertFeature]);

  const handleConfirmDeleteFeature = useCallback(async () => {
    const target = confirmDeleteFeature;
    setConfirmDeleteFeature(null);
    if (!target || !activeClinicId) return;
    const { overlayId: targetOverlayId, featureId: targetId } = target;

    const isOpenOverlay = targetOverlayId === overlayId;

    const wasSaved = isOpenOverlay
      ? lastSavedFeaturesRef.current.some(f => f.id === targetId) && overlayCreatedRef.current.has(targetOverlayId)
      : true;
    if (wasSaved) {
      await removeFeature({ overlayId: targetOverlayId, clinicId: activeClinicId, featureId: targetId });
    }

    if (isOpenOverlay) {
      lastSavedFeaturesRef.current = lastSavedFeaturesRef.current.filter(f => f.id !== targetId);
      skipDirtyRef.current = true;
      setFeatures(prev => prev.filter(f => f.id !== targetId));
      setSelectedFeatureId(prev => (prev === targetId ? null : prev));
    }
  }, [confirmDeleteFeature, overlayId, activeClinicId, removeFeature]);

  const handleUndoVertex = useCallback(() => {
    const ipId = inProgressFeatureId.current;
    if (!ipId || inProgressGeometry.current.length === 0) return;
    inProgressGeometry.current = inProgressGeometry.current.slice(0, -1);
    if (inProgressGeometry.current.length === 0) {
      setFeatures(prev => prev.filter(f => f.id !== ipId));
      resetInProgressDrawing();
      setSelectedFeatureId(null);
    } else {
      const now = new Date().toISOString();
      setFeatures(prev => prev.map(f =>
        f.id === ipId ? { ...f, geometry: [...inProgressGeometry.current], updated_at: now } : f
      ));
    }
  }, [resetInProgressDrawing]);

  const runPlaceSearch = useCallback(async (query: string, preset?: SearchResult | null) => {
    const q = query.trim();
    if (!q || searchPendingRef.current) return;
    searchPendingRef.current = true;
    setSearchPending(true);
    const floor = new Promise(r => setTimeout(r, 600));
    try {
      const [result] = await Promise.all([preset ? Promise.resolve(preset) : resolveSearch(q), floor]);
      if (result) {
        const lowConfidence = result.importance != null && result.importance < 0.7;
        if (lowConfidence) {
          mapRef.current?.flyTo(result.lat, result.lng, 13);
          setTempPoint({ lat: result.lat, lng: result.lng });
        } else {
          mapRef.current?.flyTo(result.lat, result.lng, result.zoom);
        }
        pushRecent({ query: q, label: result.label, lat: result.lat, lng: result.lng });
        await new Promise(r => setTimeout(r, 800));
      }
    } finally {
      searchPendingRef.current = false;
      setSearchPending(false);
    }
  }, [pushRecent]);

  const runAddressLookup = useCallback(async (query: string) => {
    const q = query.trim();
    if (!q) return;
    setAddressQuery(q);
    setAddressPending(true);
    setSearchOpen(true);
    try {
      setAddressHits(await searchAddresses(q));
    } finally {
      setAddressPending(false);
    }
  }, []);

  const handleSearchChange = useCallback((value: string) => {
    setSearchQuery(value);
    if (value.trim() !== addressQuery) {
      setAddressQuery('');
      setAddressHits([]);
    }
  }, [addressQuery]);

  const handleSearchSubmit = useCallback(() => {
    if (searchMode === 'address') {
      void runAddressLookup(searchQuery);
      return;
    }
    const exact = resolveExact(searchQuery);
    if (exact) {
      setSearchQuery('');
      setSearchOpen(false);
      void runPlaceSearch(searchQuery, exact);
      return;
    }
    void runAddressLookup(searchQuery);
  }, [searchQuery, searchMode, runPlaceSearch, runAddressLookup]);

  const handleRecentSelect = useCallback((lat: number, lng: number) => {
    mapRef.current?.flyTo(lat, lng, 15);
    setTempPoint({ lat, lng });
    setSearchQuery('');
    setSearchOpen(false);
  }, []);

  const modeQuery = searchMode === 'grid'
    ? gridQueryOf(gridParts)
    : searchMode === 'latlng'
      ? latLngQueryOf(latLngParts)
      : '';
  const modeExact = useMemo(() => (modeQuery ? resolveExact(modeQuery) : null), [modeQuery]);

  const handleSearchModeChange = useCallback((next: MapSearchMode) => {
    setSearchMode(next);
    setSearchOpen(true);
    setAddressQuery('');
    setAddressHits([]);
    if (next !== 'address') setSearchQuery('');
    if (next === 'grid') {
      const [gzd = '', sq = ''] = (mgrsSquareLabel(mapCenter[0], mapCenter[1]) || '').split(' ');
      setGridParts({ gzd, sq, east: '', north: '' });
    } else {
      setGridParts(EMPTY_GRID);
    }
    if (next !== 'latlng') setLatLngParts(EMPTY_LATLNG);
    if (next === 'free' || next === 'address') {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [mapCenter]);

  const resetSearchMode = useCallback(() => {
    setSearchMode('free');
    setSearchQuery('');
    setGridParts(EMPTY_GRID);
    setLatLngParts(EMPTY_LATLNG);
    setAddressQuery('');
    setAddressHits([]);
  }, []);

  const exitSearchMode = useCallback(() => {
    resetSearchMode();
    requestAnimationFrame(() => searchInputRef.current?.focus());
  }, [resetSearchMode]);

  const handleModeSubmit = useCallback(() => {
    if (!modeExact) return;
    const query = modeQuery;
    resetSearchMode();
    setSearchOpen(false);
    void runPlaceSearch(query, modeExact);
  }, [modeExact, modeQuery, resetSearchMode, runPlaceSearch]);

  const pinResults = useMemo(() => {
    const out: { feature: OverlayFeature; overlayId: string; overlayName: string }[] = [];
    for (const overlay of treeOverlays) {
      if (isPresenceOverlayId(overlay.id)) continue;
      for (const feature of overlay.features) {
        if (feature.type !== 'waypoint' || feature.geometry.length === 0) continue;
        out.push({ feature, overlayId: overlay.id, overlayName: overlay.name || 'Overlay' });
        if (out.length >= 12) return out;
      }
    }
    return out;
  }, [treeOverlays]);

  const handlePinSelect = useCallback((feature: OverlayFeature, sourceOverlayId: string) => {
    setSearchOpen(false);
    handleSelectFeature(feature, sourceOverlayId);
  }, [handleSelectFeature]);

  const searchResults = useMemo<SearchResultType[]>(() => {
    const raw = searchQuery.trim();
    if (!raw) return [];
    const q = raw.toLowerCase();
    const out: SearchResultType[] = [];
    const exact = searchMode === 'free' ? resolveExact(raw) : null;
    if (exact) {
      out.push({
        type: 'map-place',
        id: `place:exact:${exact.label}`,
        icon: '📍',
        text: exact.label,
        data: { mapPlace: { query: raw, lat: exact.lat, lng: exact.lng, label: exact.label }, subtitle: 'Go to on map' },
      });
    }
    for (const overlay of searchMode === 'free' ? treeOverlays : []) {
      if (out.length >= 30) break;
      if (overlay.name?.toLowerCase().includes(q) || overlay.description?.toLowerCase().includes(q)) {
        out.push({
          type: 'map-overlay',
          id: overlay.id,
          icon: '🗺️',
          text: overlay.name || '(untitled overlay)',
          data: { overlayId: overlay.id, overlayName: overlay.name },
        });
      }
      for (const feature of overlay.features) {
        if (out.length >= 30) break;
        if (!feature.label?.toLowerCase().includes(q) && !feature.notes?.toLowerCase().includes(q)) continue;
        out.push({
          type: 'map-feature',
          id: `${overlay.id}:${feature.id}`,
          icon: feature.type === 'route' ? '➰' : feature.type === 'area' ? '⬛' : '📍',
          text: feature.label || `(${feature.type})`,
          data: { overlayId: overlay.id, overlayName: overlay.name, featureId: feature.id, featureSubtitle: overlay.name },
        });
      }
    }
    if (!exact) {
      for (const r of recentSearches) {
        if (!r.label.toLowerCase().includes(q) && !r.query.toLowerCase().includes(q)) continue;
        out.push({
          type: 'map-place',
          id: `place:recent:${r.ts}`,
          icon: '🕘',
          text: r.label,
          data: { mapPlace: { query: r.query, lat: r.lat, lng: r.lng, label: r.label }, subtitle: 'Recent map search' },
        });
      }
      const looked = addressQuery === raw;
      if (looked) {
        for (const a of addressHits) {
          out.push({
            type: 'map-place',
            id: `place:addr:${a.lat},${a.lng}`,
            icon: '📍',
            text: a.label,
            data: { mapPlace: { query: raw, lat: a.lat, lng: a.lng, label: a.label }, subtitle: a.detail ?? 'Address' },
          });
        }
      } else if (raw.length >= 3) {
        out.push({
          type: 'map-place',
          id: `place:lookup:${q}`,
          icon: '🔎',
          text: raw,
          data: { mapPlace: { query: raw }, subtitle: 'Search addresses — press Enter' },
        });
      }
    }
    return out;
  }, [searchMode, searchQuery, treeOverlays, recentSearches, addressQuery, addressHits]);

  const searchBlankState = useMemo(() => {
    if (!modeExact && recentSearches.length === 0 && pinResults.length === 0) return undefined;
    return (
      <>
        {modeExact && (
          <SearchDropdownGroup title={searchMode === 'grid' ? 'Grid coordinate' : 'Latitude / longitude'}>
            <SearchResultRow
              icon={MapPin}
              tint="bg-themeyellow/15 text-themeyellow"
              text={modeExact.label}
              subtitle="Go to on map"
              onClick={handleModeSubmit}
            />
          </SearchDropdownGroup>
        )}
        {recentSearches.length > 0 && (
          <SearchDropdownGroup
            title="Recent"
            trailing={(
              <button
                type="button"
                onClick={clearRecents}
                className="text-[9pt] text-tertiary hover:text-primary"
                title="Clear recent searches"
              >
                Clear
              </button>
            )}
          >
            {recentSearches.map((entry) => (
              <SearchResultRow
                key={`${entry.ts}-${entry.label}`}
                icon={Clock}
                text={entry.label}
                subtitle={entry.query !== entry.label ? entry.query : undefined}
                onClick={() => handleRecentSelect(entry.lat, entry.lng)}
              />
            ))}
          </SearchDropdownGroup>
        )}
        {pinResults.length > 0 && (
          <SearchDropdownGroup title="Pins">
            {pinResults.map((pin) => (
              <SearchResultRow
                key={`${pin.overlayId}:${pin.feature.id}`}
                icon={waypointGlyphIcon(pin.feature.waypoint_type ?? 'circle')}
                tint="bg-themeyellow/15 text-themeyellow"
                text={pin.feature.label || WAYPOINT_LABELS[pin.feature.waypoint_type ?? 'circle']}
                subtitle={pin.overlayName}
                onClick={() => handlePinSelect(pin.feature, pin.overlayId)}
              />
            ))}
          </SearchDropdownGroup>
        )}
      </>
    );
  }, [searchMode, modeExact, handleModeSubmit, recentSearches, clearRecents, handleRecentSelect, pinResults, handlePinSelect]);

  const handleSearchResultClick = useCallback((result: SearchResultType): boolean => {
    if (result.type === 'map-place') {
      const place = result.data?.mapPlace;
      if (!place) return false;
      if (place.lat != null && place.lng != null) {
        setSearchQuery('');
        setSearchOpen(false);
        mapRef.current?.flyTo(place.lat, place.lng, 15);
        setTempPoint({ lat: place.lat, lng: place.lng });
        pushRecent({ query: place.query, label: place.label ?? place.query, lat: place.lat, lng: place.lng });
        return false;
      }
      void runAddressLookup(place.query);
      return true;
    }
    setSearchQuery('');
    setSearchOpen(false);
    const overlay = treeOverlays.find(o => o.id === result.data?.overlayId);
    if (!overlay) return false;
    if (result.type === 'map-feature') {
      const feature = overlay.features.find(f => f.id === result.data?.featureId);
      if (feature) handleSelectFeature(feature, overlay.id);
      return false;
    }
    if (isPresenceOverlayId(overlay.id)) handleFocusPersonnel();
    else if (receivedIds.has(overlay.id)) focusReceived(overlay);
    else handleOpenOverlay(overlay as MapOverlay);
    return false;
  }, [treeOverlays, pushRecent, runAddressLookup, handleSelectFeature, handleFocusPersonnel, receivedIds, focusReceived, handleOpenOverlay]);

  const searchFieldNode = useMemo(() => (
    searchMode === 'grid'
      ? <GridSearchField parts={gridParts} onChange={setGridParts} onSubmit={handleModeSubmit} />
      : searchMode === 'latlng'
        ? <LatLngSearchField parts={latLngParts} onChange={setLatLngParts} onSubmit={handleModeSubmit} />
        : undefined
  ), [searchMode, gridParts, latLngParts, handleModeSubmit]);
  const searchModeBar = useMemo(
    () => <MapSearchModeBar mode={searchMode} onChange={handleSearchModeChange} />,
    [searchMode, handleSearchModeChange],
  );
  const searchPlaceholder = searchMode === 'address' ? 'Street, city, place…' : 'Address, grid, lat/lng…';
  const submitSearch = searchMode === 'grid' || searchMode === 'latlng' ? handleModeSubmit : handleSearchSubmit;

  const registerShellSearch = useShellSearchStore(s => s.register);
  const clearShellSearch = useShellSearchStore(s => s.clear);
  useEffect(() => {
    if (!isMobile || !isVisible) return;
    registerShellSearch({
      id: 'map',
      value: searchQuery,
      onChange: handleSearchChange,
      onSubmit: submitSearch,
      placeholder: searchPlaceholder,
      fieldNode: searchFieldNode,
      onClear: searchMode === 'free' ? undefined : exitSearchMode,
      results: searchResults,
      isSearching: addressPending,
      blankState: searchBlankState,
      footer: searchModeBar,
      onResultClick: handleSearchResultClick,
      onClose: resetSearchMode,
    });
  }, [
    isMobile, isVisible, searchQuery, searchMode, searchPlaceholder, searchFieldNode, searchModeBar,
    searchResults, searchBlankState, addressPending, submitSearch, handleSearchChange,
    exitSearchMode, resetSearchMode, handleSearchResultClick, registerShellSearch,
  ]);
  useEffect(() => {
    if (!isMobile || !isVisible) return;
    return () => clearShellSearch('map');
  }, [isMobile, isVisible, clearShellSearch]);

  const mapPlaceRequest = useNavigationStore(s => s.mapPlaceRequest);
  const clearMapPlaceRequest = useNavigationStore(s => s.clearMapPlaceRequest);
  useEffect(() => {
    if (!isVisible || !mapPlaceRequest || loading || !loadedClinicId || !hasAutoNavigated.current) return;
    const req = mapPlaceRequest;
    const preset = req.lat != null && req.lng != null
      ? { lat: req.lat, lng: req.lng, label: req.label ?? req.query, zoom: 15 }
      : null;
    const t = window.setTimeout(() => {
      clearMapPlaceRequest();
      if (preset) {
        mapRef.current?.flyTo(preset.lat, preset.lng, preset.zoom);
        setTempPoint({ lat: preset.lat, lng: preset.lng });
        pushRecent({ query: req.query, label: preset.label, lat: preset.lat, lng: preset.lng });
      } else {
        void runPlaceSearch(req.query);
      }
    }, 700);
    return () => window.clearTimeout(t);
  }, [isVisible, mapPlaceRequest, loading, loadedClinicId, clearMapPlaceRequest, runPlaceSearch, pushRecent]);

  const handleMoveEnd = useCallback((center: [number, number], zoom: number) => {
    setMapCenter(center);
    setMapZoom(zoom);
  }, []);

  const isDrawInProgress = (drawMode === 'route' || drawMode === 'area') && inProgressFeatureId.current !== null;

  const visibleReadOnlyFeatures = useMemo(
    () => [...userOverlays, ...receivedOverlays]
      .filter(o => visibleOverlayIds.has(o.id) && o.id !== overlayId)
      .flatMap(o => o.features),
    [userOverlays, receivedOverlays, visibleOverlayIds, overlayId],
  );

  const activeOverlayHidden = overlayId != null && !visibleOverlayIds.has(overlayId);
  const renderedFeatures = activeOverlayHidden ? [] : features;

  const mobileTreeStep = showMobileTree && !selectedFeature;

  const headerTitle = overlayName.trim() ? `Map · ${overlayName.trim()}` : 'Map';

  const mapRootRef = useRef<HTMLDivElement>(null);
  const sheetHeightsRef = useRef<Record<string, number>>({});
  const sheetLift = useMemo(() => {
    const make = (key: string) => (px: number) => {
      sheetHeightsRef.current[key] = px;
      remeasureRestingBottoms();
      const h = Math.max(0, ...Object.values(sheetHeightsRef.current));
      mapRootRef.current?.style.setProperty('--map-sheet-h', `${h}px`);
    };
    return { tree: make('tree'), location: make('location'), tempPoint: make('tempPoint'), tempRoute: make('tempRoute') };
  }, []);
  const fabLiftRef = useRestingBottom<HTMLDivElement>();
  const measureLiftRef = useRestingBottom<HTMLDivElement>();

  const requestClose = useCallback(() => {
    if (isDirty) {
      setConfirmDiscardClose(true);
      return;
    }
    onClose();
  }, [isDirty, onClose]);

  const drawModeActive = drawMode === 'pin' || drawMode === 'route' || drawMode === 'area' || drawMode === 'measure';
  const drawModeIcon = drawMode === 'pin' ? MapPin
    : drawMode === 'route' ? Route
    : drawMode === 'area' ? Pentagon
    : drawMode === 'measure' ? Ruler
    : Plus;
  const drawModeLabel = drawMode === 'pin' ? 'Exit pin mode'
    : drawMode === 'route' ? 'Exit route mode'
    : drawMode === 'area' ? 'Exit area mode'
    : drawMode === 'measure' ? 'Exit measure mode'
    : 'Add to map';

  const addMenuItems: ContextMenuItem[] = [
    { key: 'new-overlay', label: 'New overlay', icon: Layers, onAction: () => handleNewOverlay() },
    { key: 'new-feature', label: 'New feature', icon: Plus, submenu: [
      {
        key: 'pin',
        label: 'Drop pin',
        icon: waypointGlyphIcon(pinType),
        onAction: () => {
          const idx = Math.max(0, PIN_GLYPHS.indexOf(pinType));
          setPinPickerPage(Math.floor(idx / 3));
          handleModeChange('pin');
        },
      },
      { key: 'route', label: 'Route', icon: Route, onAction: () => handleModeChange('route') },
      { key: 'area', label: 'Area', icon: Pentagon, onAction: () => handleModeChange('area') },
      { key: 'measure', label: 'Measure', icon: Ruler, onAction: () => handleModeChange('measure') },
    ] },
  ];

  const importMenu: ContextMenuItem = { key: 'import', label: 'Import', submenu: [
    { key: 'import-gpx', label: 'GPX/KML', onAction: () => gpxKmlInputRef.current?.click() },
    { key: 'import-geopdf', label: 'Geo-PDF', onAction: () => handleOpenGeoPdfForm() },
    { key: 'import-mbtiles', label: 'MBTiles', onAction: () => mbtilesInputRef.current?.click() },
  ] };

  const headerMenuItems: ContextMenuItem[] = [
    isMobile
      ? {
          key: 'overlays',
          label: 'Overlays & settings',
          onAction: () => {
            if (selectedFeature) { handleFeatureBreadcrumbUp(); return; }
            setShowMobileTree(true);
          },
        }
      : { key: 'settings', label: 'Settings', onAction: () => setShowPopover(prev => !prev) },
    importMenu,
  ];

  const featureMenuItems: ContextMenuItem[] = !selectedFeature ? [] : [
    ...(selectedIsViewOnly ? [] : [{ key: 'edit', label: 'Edit', icon: Pencil, onAction: handleToggleFeatureEditMode }]),
    ...(selectedFeature.type === 'waypoint' && selectedFeature.geometry.length > 0
      ? [{ key: 'navigate', label: 'Navigate', icon: Navigation, onAction: handleNavigateSelected }]
      : []),
    ...(selectedIsViewOnly ? [] : [{ key: 'forward', label: 'Share to chat', icon: MessageSquare, onAction: handleForwardSelected }]),
    ...(selectedFeature.geometry.length > 0
      ? [{ key: 'share', label: 'Share location', icon: Share2, onAction: handleShareLocationSelected }]
      : []),
    ...(overlayId && !selectedIsViewOnly
      ? [{ key: 'copy-to-overlay', label: 'Copy to overlay…', icon: Copy, onAction: () => handleCopyFeatureToOverlay(overlayId, selectedFeature.id) }]
      : []),
    ...(selectedIsViewOnly ? [] : [{ key: 'delete', label: 'Delete', icon: Trash2, destructive: true as const, onAction: handleDeleteSelected }]),
  ];

  const featureFooter = selectedFeature && !isFeatureEditMode && selectedFeature.geometry.length > 0 ? (
    <FooterPill>
      <ActionButton
        icon={Navigation}
        label="Directions"
        href={`https://www.google.com/maps/dir/?api=1&destination=${selectedFeature.geometry[0][0]},${selectedFeature.geometry[0][1]}`}
        external
      />
    </FooterPill>
  ) : undefined;

  const drawerHeader = isMobile
      ? {
          title: '',
          rightContentFill: true,
          rightContent: (
            <div className="flex items-center w-full gap-2">
              <div className="invisible" aria-hidden>
                <HeaderPill>
                  <PillButton icon={Plus} onClick={() => {}} label="" />
                </HeaderPill>
              </div>
              <span className="flex-1 min-w-0 truncate text-center text-sm font-semibold text-primary">
                {overlayName.trim() || 'Map'}
              </span>
              <HeaderPill>
                <HeaderMenuPill items={headerMenuItems} />
              </HeaderPill>
            </div>
          ),
          hideDefaultClose: true,
        }
      : {
          title: headerTitle,
          search: {
            value: searchQuery,
            onChange: handleSearchChange,
            onSubmit: submitSearch,
            placeholder: searchPlaceholder,
            open: searchOpen,
            onOpenChange: setSearchOpen,
            inputRef: searchInputRef,
            fieldNode: searchFieldNode,
            onClear: searchMode === 'free' ? undefined : exitSearchMode,
            dropdown: (
              <SearchResults
                results={searchResults}
                searchTerm={searchQuery}
                onResultClick={handleSearchResultClick}
                isSearching={addressPending}
                blankState={searchBlankState}
                footer={searchModeBar}
              />
            ),
          },
          rightContent: (
            <HeaderPill>
              {drawModeActive ? (
                <PillButton icon={drawModeIcon} onClick={() => handleModeChange('pan')} label={drawModeLabel} accent="info" />
              ) : (
                <HeaderMenuPill icon={Plus} label="Add to map" items={addMenuItems} />
              )}
              <HeaderMenuPill items={headerMenuItems} />
              <PillButton icon={X} onClick={requestClose} label="Close" />
            </HeaderPill>
          ),
          hideDefaultClose: true,
        };

  const desktopCardOpen = !isMobile && !!(showPopover || geoPdfFormOpen || selectedFeature || tempPoint || tempRoute || showMyLocation);
  const desktopCard: Omit<PaneCardProps, 'isOpen'> = showPopover ? {
    title: 'Map settings',
    onClose: () => setShowPopover(false),
    children: (
      <MapSettingsBody
        showGrid={showGrid}
        onToggleGrid={() => setShowGrid(prev => !prev)}
        importedBasemaps={importedBasemaps}
        onDeleteImportedBasemap={setConfirmDeleteBasemapId}
      />
    ),
  } : geoPdfFormOpen ? {
    title: 'Import geo-PDF',
    onClose: () => setGeoPdfFormOpen(false),
    children: (
      <div className="px-4 py-4 pb-8">
        <GeoPdfImportForm onClose={() => setGeoPdfFormOpen(false)} onSubmit={handleGeoPdfSubmit} />
      </div>
    ),
  } : selectedFeature ? {
    ariaLabel: isFeatureEditMode ? 'Edit feature' : undefined,
    title: isFeatureEditMode ? '' : (
      selectedFeature.label
      || (selectedFeature.type === 'waypoint' ? 'Waypoint'
        : selectedFeature.type === 'route' ? 'Route'
        : 'Area')
    ),
    eyebrow: isFeatureEditMode ? undefined : (
      <MapOverlayBreadcrumb
        label={selectedOverlayName}
        onNavigate={handleFeatureBreadcrumbUp}
      />
    ),
    onBack: isFeatureEditMode ? handleToggleFeatureEditMode : undefined,
    onClose: handleCloseFeatureEditor,
    loading: savingOverlay,
    leading: isFeatureEditMode ? undefined : (
      <OverlayHeaderMenu items={featureMenuItems} align="left" />
    ),
    actions: isFeatureEditMode ? (
      <PillButton icon={Check} iconSize={18} onClick={handleSaveAndExitEdit} label="Save" accent="success" />
    ) : undefined,
    footer: featureFooter ? (
      <div className="flex items-center justify-between gap-2 pr-2 py-1">{featureFooter}</div>
    ) : undefined,
    children: (
      <FeatureEditor
        key={selectedFeature.id}
        feature={selectedFeature}
        onUpdate={selectedIsViewOnly ? () => {} : handleUpdateSelectedFeature}
        waypoints={features.filter(f => f.type === 'waypoint')}
        onFocusLeg={(bbox) => mapRef.current?.fitBounds(bbox)}
        isEditMode={isFeatureEditMode && !selectedIsViewOnly}
      />
    ),
  } : tempPoint ? {
    title: 'Temp point',
    onClose: handleCloseTempPoint,
    actions: (
      <>
        <PillButton icon={Check} iconSize={18} onClick={handlePromoteTempPoint} label="Save as waypoint" />
        <PillButton
          icon={Navigation}
          iconSize={18}
          onClick={() => handleStartNavigation(tempPoint.lat, tempPoint.lng, null)}
          label="Navigate from here"
        />
      </>
    ),
    children: <TempPointBody lat={tempPoint.lat} lng={tempPoint.lng} />,
  } : tempRoute ? {
    title: 'Temp route',
    onClose: handleCloseTempRoute,
    actions: (
      <>
        {tempRoute.history.length > 0 && (
          <PillButton
            icon={Undo2}
            iconSize={18}
            onClick={handleUndoTempRoute}
            label="Undo"
          />
        )}
        {tempRoute.points.length >= 2 && (
          <PillButton
            icon={Route}
            iconSize={18}
            onClick={handleSaveTempRouteAsFeature}
            label="Save as route"
          />
        )}
        {tempRoute.points.length >= 3 && (
          <PillButton
            icon={Pentagon}
            iconSize={18}
            onClick={handleSaveTempRouteAsArea}
            label="Save as area"
          />
        )}
      </>
    ),
    children: <TempRouteBody points={tempRoute.points} closed={tempRoute.closed} features={features} onRemoveVertex={handleRemoveTempRouteVertex} onAddVertex={handleAddTempRouteVertex} />,
  } : {
    title: locationTitle,
    leading: locationHeaderMenu,
    onClose: handleCloseLocation,
    children: (
      <LocationBody
        fix={position}
        shared={myLocationShared}
        label={subjectMarker ? subjectMarker.label : myPresenceLabel}
        marker={subjectMarker}
      />
    ),
  };

  return (
    <BaseDrawer
      isVisible={isVisible}
      onClose={requestClose}
      mobilePanel
      searchScope="map"
      fullHeight="95dvh"
      header={drawerHeader}
      glassHeader={isMobile}
      scrollDisabled={isMobile}
    >
      <ContentWrapper slideDirection="">
          <div className="flex h-full relative">
          {!isMobile && (
            <DesktopRail>
              <MapOverlayTree
                overlays={treeOverlays}
                loading={listPending}
                readOnlyOverlayIds={readOnlyOverlayIds}
                activeOverlayId={overlayId}
                visibleOverlayIds={visibleOverlayIds}
                selectedFeatureId={selectedFeatureId}
                selectedOverlayId={selectedOverlayId}
                onMakeActive={(o) => isPresenceOverlayId(o.id) ? handleFocusPersonnel() : receivedIds.has(o.id) ? focusReceived(o) : handleOpenOverlay(o as MapOverlay)}
                onToggleVisible={handleToggleVisible}
                onRenameOverlay={handleRenameOverlay}
                onDeleteOverlay={handleDeleteOverlay}
                onSelectFeature={handleSelectFeature}
                onNewOverlay={handleNewOverlay}
                tileMeta={tileMetaMap}
                downloadingId={downloadingId}
                downloadProgress={downloadProgress}
                onDownloadTiles={(o) => handleDownloadTiles(o as MapOverlay)}
                onEvictTiles={handleEvictTiles}
                onExportOverlay={handleExportOverlay}
                linkedOverlayIds={linkedOverlayIds}
                onJumpToLinkedEvent={handleJumpToLinkedEvent}
                onDeleteFeature={handleDeleteFeatureFromTree}
                onCopyFeatureToOverlay={handleCopyFeatureToOverlay}
              />
            </DesktopRail>
          )}
          <div ref={mapRootRef} className="flex flex-col flex-1 min-w-0 relative">
            {(saveError || importProgress) && (
              <div className={`px-4 pt-2 flex flex-col gap-2 ${isMobile ? 'absolute left-0 right-0 z-[1002] top-[calc(var(--drawer-header-h,4rem)+0.5rem)]' : ''}`}>
                {saveError && <ErrorDisplay type="error" message={saveError} />}
                {importProgress && <ImportProgressBar progress={importProgress} />}
              </div>
            )}

            <div className="flex-1 min-h-0 relative">
              <MapView
                ref={mapRef}
                features={renderedFeatures}
                drawMode={drawMode}
                selectedFeatureId={selectedFeatureId}
                selectedAnchor={
                  selectedFeature && selectedFeature.geometry.length > 0
                    ? { lat: selectedFeature.geometry[0][0], lng: selectedFeature.geometry[0][1] }
                    : null
                }
                onMapClick={handleMapClick}
                onLongPress={handleMapLongPress}
                onFeatureClick={handleFeatureClick}
                onFeatureGeometryChange={handleFeatureGeometryChange}
                onFeatureVertexInsert={handleFeatureVertexInsert}
                onMoveEnd={handleMoveEnd}
                gpsPosition={gpsPosition}
                gpsLabel={myPresenceLabel}
                onGpsSelect={handleGpsSelect}
                showGrid={showGrid}
                controlsTopOffset={isMobile ? 'calc(var(--drawer-header-h, 4rem) + 0.5rem)' : 0}
                measurePoints={measurePoints}
                measureResult={measureResult}
                center={initialCenter ?? undefined}
                overlayId={overlayId ?? undefined}
                tilesCached={overlayId ? tileMetaMap.has(overlayId) : false}
                presenceMarkers={presenceMarkers}
                onPresenceClick={handlePresenceClick}
                selectedPresenceUserId={showMyLocation ? (locationSubjectUserId ?? user?.id ?? null) : null}
                myLocationShared={myLocationShared}
                onOpenMyLocation={handleOpenMyLocation}
                readOnlyFeatures={visibleReadOnlyFeatures}
                tempPoint={tempPoint}
                tempRoute={tempRoute}
                onTempRouteChange={handleTempRouteChange}
              />

              {isMobile && (
                <Sheet
                  isOpen={geoPdfFormOpen}
                  onClose={() => setGeoPdfFormOpen(false)}
                  title="Import geo-PDF"
                  maxHeight={85}
                  backdrop="block"
                  zIndex={1200}
                >
                  <div className="px-4 py-3 pb-8">
                    <GeoPdfImportForm onClose={() => setGeoPdfFormOpen(false)} onSubmit={handleGeoPdfSubmit} />
                  </div>
                </Sheet>
              )}

              {isMobile && (
                <Sheet
                  isOpen={showMobileTree || !!selectedFeature}
                  onClose={handleCloseFeatureEditor}
                  loading={savingOverlay}
                  maxHeight={MAP_SHEET_VH}
                  maxBodyHeight={MAP_SHEET_BODY_PX}
                  onHeightChange={sheetLift.tree}
                  backdrop="none"
                  zIndex={1200}
                  title={
                    mobileTreeStep
                      ? 'Overlays & settings'
                      : isFeatureEditMode
                        ? ''
                        : (selectedFeature?.label
                          || (selectedFeature?.type === 'waypoint' ? 'Waypoint'
                            : selectedFeature?.type === 'route' ? 'Route'
                            : 'Area'))
                  }
                  titleNode={
                    !mobileTreeStep && selectedFeature && !isFeatureEditMode ? (
                      <div className="min-w-0">
                        <MapOverlayBreadcrumb
                          label={selectedOverlayName}
                          onNavigate={handleFeatureBreadcrumbUp}
                          className="mb-0.5"
                        />
                        <span className="block truncate text-[13pt] font-semibold text-primary">
                          {selectedFeature.label
                            || (selectedFeature.type === 'waypoint' ? 'Waypoint'
                              : selectedFeature.type === 'route' ? 'Route'
                              : 'Area')}
                        </span>
                      </div>
                    ) : undefined
                  }
                  leftContent={
                    mobileTreeStep ? undefined
                    : isFeatureEditMode ? (
                      <button
                        type="button"
                        onClick={handleToggleFeatureEditMode}
                        aria-label="Back"
                        className="w-9 h-9 rounded-full flex items-center justify-center text-tertiary active:scale-95 transition-all"
                      >
                        <ChevronLeft size={20} />
                      </button>
                    ) : selectedFeature ? (
                      <OverlayHeaderMenu items={featureMenuItems} align="left" />
                    ) : undefined
                  }
                  footer={
                    !mobileTreeStep && featureFooter
                      ? <div className="flex items-center">{featureFooter}</div>
                      : undefined
                  }
                  actions={
                    !mobileTreeStep && isFeatureEditMode ? (
                      <PillButton
                        icon={Check}
                        iconSize={18}
                        onClick={handleSaveAndExitEdit}
                        label="Save"
                        accent="success"
                      />
                    ) : undefined
                  }
                >
                  {mobileTreeStep ? (
                    <div className="flex flex-col">
                      <section className="shrink-0">
                        <p className="px-4 pt-3 pb-1 text-[9pt] tracking-widest uppercase text-tertiary">Settings</p>
                        <MapSettingsBody
                          showGrid={showGrid}
                          onToggleGrid={() => setShowGrid(prev => !prev)}
                          importedBasemaps={importedBasemaps}
                          onDeleteImportedBasemap={setConfirmDeleteBasemapId}
                        />
                      </section>
                      <section>
                        <p className="px-4 pt-3 pb-1 text-[9pt] tracking-widest uppercase text-tertiary">Overlays</p>
                        <MapOverlayTree
                          overlays={treeOverlays}
                          loading={listPending}
                          readOnlyOverlayIds={readOnlyOverlayIds}
                          activeOverlayId={overlayId}
                          visibleOverlayIds={visibleOverlayIds}
                          selectedFeatureId={selectedFeatureId}
                          selectedOverlayId={selectedOverlayId}
                          onMakeActive={(o) => {
                            if (isPresenceOverlayId(o.id)) handleFocusPersonnel();
                            else if (receivedIds.has(o.id)) focusReceived(o);
                            else handleOpenOverlay(o as MapOverlay);
                            setShowMobileTree(false);
                          }}
                          onToggleVisible={handleToggleVisible}
                          onRenameOverlay={handleRenameOverlay}
                          onDeleteOverlay={handleDeleteOverlay}
                          onSelectFeature={(feature, ovId) => {
                            handleSelectFeature(feature, ovId);
                            if (isPresenceOverlayId(ovId)) setShowMobileTree(false);
                          }}
                          onNewOverlay={() => { handleNewOverlay(); setShowMobileTree(false); }}
                          tileMeta={tileMetaMap}
                          downloadingId={downloadingId}
                          downloadProgress={downloadProgress}
                          onDownloadTiles={(o) => handleDownloadTiles(o as MapOverlay)}
                          onEvictTiles={handleEvictTiles}
                          onExportOverlay={handleExportOverlay}
                          linkedOverlayIds={linkedOverlayIds}
                          onJumpToLinkedEvent={(id) => { handleJumpToLinkedEvent(id); setShowMobileTree(false); }}
                          onDeleteFeature={(ov, fid) => { handleDeleteFeatureFromTree(ov, fid); setShowMobileTree(false); }}
                          onCopyFeatureToOverlay={(ov, fid) => { handleCopyFeatureToOverlay(ov, fid); setShowMobileTree(false); }}
                        />
                      </section>
                    </div>
                  ) : selectedFeature ? (
                    <FeatureEditor
                      feature={selectedFeature}
                      onUpdate={selectedIsViewOnly ? () => {} : handleUpdateSelectedFeature}
                      waypoints={features.filter(f => f.type === 'waypoint')}
                      onFocusLeg={(bbox) => mapRef.current?.fitBounds(bbox)}
                      isEditMode={isFeatureEditMode && !selectedIsViewOnly}
                    />
                  ) : null}
                </Sheet>
              )}

              {isMobile && (
                <Sheet
                  isOpen={showMyLocation && !selectedFeature && !tempPoint && !tempRoute}
                  onClose={handleCloseLocation}
                  maxHeight={MAP_SHEET_VH}
                  maxBodyHeight={MAP_SHEET_BODY_PX}
                  onHeightChange={sheetLift.location}
                  backdrop="none"
                  zIndex={1200}
                  title={locationTitle}
                  leftContent={locationHeaderMenu}
                >
                  <LocationBody
                    fix={position}
                    shared={myLocationShared}
                    label={subjectMarker ? subjectMarker.label : myPresenceLabel}
                    marker={subjectMarker}
                  />
                </Sheet>
              )}

              {isMobile && (
                <Sheet
                  isOpen={!!tempPoint && !selectedFeature}
                  onClose={handleCloseTempPoint}
                  maxHeight={MAP_SHEET_VH}
                  maxBodyHeight={MAP_SHEET_BODY_PX}
                  onHeightChange={sheetLift.tempPoint}
                  backdrop="none"
                  zIndex={1200}
                  title="Temp point"
                  actions={(
                    <>
                      <PillButton icon={Check} iconSize={18} onClick={handlePromoteTempPoint} label="Save as waypoint" />
                      <PillButton
                        icon={Navigation}
                        iconSize={18}
                        onClick={() => tempPoint && handleStartNavigation(tempPoint.lat, tempPoint.lng, null)}
                        label="Navigate from here"
                      />
                    </>
                  )}
                >
                  {tempPoint && (
                    <TempPointBody lat={tempPoint.lat} lng={tempPoint.lng} />
                  )}
                </Sheet>
              )}

              {isMobile && (
                <Sheet
                  isOpen={!!tempRoute && !tempPoint && !selectedFeature}
                  onClose={handleCloseTempRoute}
                  maxHeight={MAP_SHEET_VH}
                  maxBodyHeight={MAP_SHEET_BODY_PX}
                  onHeightChange={sheetLift.tempRoute}
                  backdrop="none"
                  zIndex={1200}
                  title="Temp route"
                  actions={(
                    <>
                      {tempRoute && tempRoute.history.length > 0 && (
                        <PillButton
                          icon={Undo2}
                          iconSize={18}
                          onClick={handleUndoTempRoute}
                          label="Undo"
                        />
                      )}
                      {tempRoute && tempRoute.points.length >= 2 && (
                        <PillButton
                          icon={Route}
                          iconSize={18}
                          onClick={handleSaveTempRouteAsFeature}
                          label="Save as route"
                        />
                      )}
                      {tempRoute && tempRoute.points.length >= 3 && (
                        <PillButton
                          icon={Pentagon}
                          iconSize={18}
                          onClick={handleSaveTempRouteAsArea}
                          label="Save as area"
                        />
                      )}
                    </>
                  )}
                >
                  {tempRoute && <TempRouteBody points={tempRoute.points} closed={tempRoute.closed} features={features} onRemoveVertex={handleRemoveTempRouteVertex} onAddVertex={handleAddTempRouteVertex} />}
                </Sheet>
              )}

              <div
                ref={fabLiftRef}
                className="absolute bottom-4 right-4 z-[1002] flex flex-col items-end gap-1.5 pb-[max(0rem,var(--sab,0px))] pointer-events-none transition-transform duration-300 ease-out"
                style={{ transform: SHEET_LIFT_TRANSFORM('--map-sheet-h') }}
              >
                {isDrawInProgress && (
                  <button
                    onClick={handleUndoVertex}
                    className="w-11 h-11 rounded-[14px] flex items-center justify-center bg-themewhite border border-tertiary/20 text-tertiary hover:text-primary shadow-lg active:scale-95 transition-all pointer-events-auto"
                    title="Undo last vertex"
                  >
                    <Undo2 size={18} />
                  </button>
                )}

                {pinPickerPage !== null && (() => {
                  const pageCount = Math.ceil(PIN_GLYPHS.length / 3);
                  const page = Math.max(0, Math.min(pinPickerPage, pageCount - 1));
                  const glyphs = PIN_GLYPHS.slice(page * 3, page * 3 + 3);
                  return (
                    <ActionPill className="pointer-events-auto">
                      <button
                        onClick={() => setPinPickerPage(Math.max(0, page - 1))}
                        disabled={page === 0}
                        className="w-9 h-9 rounded-full flex items-center justify-center text-tertiary hover:text-primary disabled:opacity-30 active:scale-95 transition-all"
                        aria-label="Previous icons"
                      >
                        <ChevronLeft size={14} />
                      </button>
                      {glyphs.map((wt) => {
                        const active = pinType === wt;
                        return (
                          <button
                            key={wt}
                            onClick={() => {
                              setPinType(wt);
                              handleModeChange('pin');
                              setPinPickerPage(null);
                            }}
                            className={`w-9 h-9 rounded-full flex items-center justify-center transition-all active:scale-95 ${
                              active ? 'bg-themeblue3 text-white' : 'bg-themeblue2/8 text-primary'
                            }`}
                            title={WAYPOINT_LABELS[wt]}
                            aria-label={WAYPOINT_LABELS[wt]}
                          >
                            <WaypointIcon type={wt} color="currentColor" size={16} />
                          </button>
                        );
                      })}
                      <button
                        onClick={() => setPinPickerPage(Math.min(pageCount - 1, page + 1))}
                        disabled={page >= pageCount - 1}
                        className="w-9 h-9 rounded-full flex items-center justify-center text-tertiary hover:text-primary disabled:opacity-30 active:scale-95 transition-all"
                        aria-label="Next icons"
                      >
                        <ChevronRight size={14} />
                      </button>
                    </ActionPill>
                  );
                })()}

                {isMobile && (
                  <AddFab
                    items={drawModeActive ? undefined : addMenuItems}
                    onClick={() => handleModeChange('pan')}
                    icon={drawModeIcon}
                    label={drawModeLabel}
                  />
                )}
              </div>

              {copyFeatureTarget && (() => {
                const targets = userOverlays.filter(o => o.id !== copyFeatureTarget.sourceOverlayId);
                const options: ContextMenuItem[] = [
                  { key: 'new-overlay', label: 'New overlay', icon: Plus, onAction: () => performCopyFeature('new') },
                  ...targets.map(o => ({
                    key: o.id,
                    label: o.name || 'Untitled overlay',
                    icon: Layers,
                    onAction: () => performCopyFeature(o.id),
                  })),
                ];
                return (
                  <AnchoredMenu
                    isOpen
                    anchorRect={null}
                    centered
                    header="Copy to overlay"
                    direction="down"
                    layout="list"
                    items={options}
                    onClose={() => setCopyFeatureTarget(null)}
                  />
                );
              })()}

              <input
                ref={gpxKmlInputRef}
                type="file"
                accept=".gpx,.kml,application/gpx+xml,application/vnd.google-earth.kml+xml"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) handleImportFile(file);
                }}
                className="hidden"
              />
              <input
                ref={mbtilesInputRef}
                type="file"
                accept=".mbtiles,application/octet-stream"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) handleImportMBTiles(file);
                }}
                className="hidden"
              />

              <LoadingOverlay visible={searchPending} zClassName="z-[1002]" />

              {drawMode === 'measure' && measureResult && measurePoints.length === 2 && (
                <div
                  ref={measureLiftRef}
                  style={{ transform: SHEET_LIFT_TRANSFORM('--map-sheet-h') }}
                  className="absolute bottom-3 left-3 z-[1000] flex items-center gap-3
                  bg-themewhite2/90 dark:bg-themewhite3/90 backdrop-blur-sm
                  px-3 py-2 rounded-lg shadow-sm transition-transform duration-300 ease-out">
                  <span className="text-[10pt] font-medium text-primary">
                    {measureResult.distanceM >= 1000
                      ? `${(measureResult.distanceM / 1000).toFixed(2)} km`
                      : `${Math.round(measureResult.distanceM)} m`}
                  </span>
                  <span className="text-[10pt] font-mono text-themeblue2">
                    {formatBearing(
                      measureResult.bearing,
                      bearingReference,
                      (measurePoints[0][0] + measurePoints[1][0]) / 2,
                      (measurePoints[0][1] + measurePoints[1][1]) / 2,
                    )}
                  </span>
                </div>
              )}
            </div>
          </div>

          <PaneCard
            {...desktopCard}
            isOpen={desktopCardOpen}
            side="left"
            inset={252}
            zIndex={1020}
            closeOnEsc={false}
          />

          </div>
      </ContentWrapper>
      <ConfirmDialog
        visible={!!confirmDeleteOverlayId}
        title="Delete overlay?"
        subtitle={(() => {
          const o = overlays.find(o => o.id === confirmDeleteOverlayId);
          const name = o?.name ? `“${o.name}” ` : '';
          return `${name}will be removed for every device in this clinic.`;
        })()}
        confirmLabel="Delete"
        variant="danger"
        onConfirm={handleConfirmDeleteOverlay}
        onCancel={() => setConfirmDeleteOverlayId(null)}
        zIndex={1300}
      />
      <ConfirmDialog
        visible={!!confirmDeleteFeature}
        title="Delete this feature?"
        subtitle="The overlay will re-sync to every device in this clinic."
        confirmLabel="Delete"
        variant="danger"
        onConfirm={handleConfirmDeleteFeature}
        onCancel={() => setConfirmDeleteFeature(null)}
        zIndex={1300}
      />
      <ConfirmDialog
        visible={!!confirmDeleteBasemapId}
        title="Delete this imported basemap?"
        subtitle={`${confirmDeleteBasemapName ?? 'This basemap'} and its stored tiles will be removed from this device. The map falls back to OpenStreetMap.`}
        confirmLabel="Delete"
        variant="danger"
        onConfirm={handleConfirmDeleteBasemap}
        onCancel={() => setConfirmDeleteBasemapId(null)}
        zIndex={1300}
      />
      <ConfirmDialog
        visible={confirmDiscardClose}
        title="Discard unsaved changes?"
        subtitle="Edits to this overlay haven't been saved. Closing now drops them."
        confirmLabel="Discard"
        variant="danger"
        onConfirm={() => {
          handleCancelDraft();
          setConfirmDiscardClose(false);
          performClose();
        }}
        onCancel={() => setConfirmDiscardClose(false)}
        zIndex={1300}
      />
      {shareToChatPicker}
    </BaseDrawer>
  );
}

export default MapOverlayPanel;
