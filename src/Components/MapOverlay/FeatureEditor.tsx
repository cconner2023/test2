import { useState, useMemo, useCallback, useEffect } from 'react';
import { Copy, Spline, Hexagon, Navigation } from 'lucide-react';
import { ToggleSwitch } from '../Settings/ToggleSwitch';
import { latLngToMgrs } from '../../lib/mgrsFormat';
import { latLngToUTM } from './utmProjection';
import type { OverlayFeature, WaypointType } from '../../Types/MapOverlayTypes';
import { TACTICAL_COLORS, WAYPOINT_LABELS, PIN_GLYPHS } from '../../Types/MapOverlayTypes';
import { WaypointIcon } from './WaypointIcon';
import { useMapPrefsStore } from '../../stores/useMapPrefsStore';
import { formatBearing } from '../../lib/declination';
import { copyText } from '../../Utilities/clipboardUtils';
import { useMedevacStore } from '../../stores/useMedevacStore';
import { buildMedevacFromPin } from '../../lib/medevacFromPin';
import { MedevacForm } from '../Medevac/MedevacForm';
import { Sheet } from '@/Components/primitives/Sheet';
import { Z } from '@/Components/primitives/BaseOverlay';
import { Siren, FileDown as FileDownStripMap } from 'lucide-react';
import { computeLegs, type Pace } from '../../lib/stripMap/computeLegs';
import { generateStripMapPdf } from '../../lib/stripMap/generatePdf';
import { downloadPdfBytes } from '../../Utilities/downloadUtils';
import { TextInput, TextArea } from '@/Components/primitives/FormInputs';

interface FeatureEditorProps {
  feature: OverlayFeature;
  onUpdate: (updated: OverlayFeature) => void;
  waypoints?: OverlayFeature[];
  onFocusLeg?: (bbox: [number, number, number, number]) => void;
  isEditMode?: boolean;
}

const WAYPOINT_SNAP_M = 15;

function computeMgrs(geometry: [number, number][], precision = 5): string {
  if (geometry.length === 0) return '';
  const [lat, lng] = geometry[0];
  return latLngToMgrs(lat, lng, precision) || 'Invalid';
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

function formatDistance(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`;
}

function nearestWaypointLabel(
  lat: number,
  lng: number,
  waypoints: OverlayFeature[],
  selfId: string,
): string | null {
  let best: { label: string; d: number } | null = null;
  for (const w of waypoints) {
    if (w.id === selfId || w.geometry.length === 0) continue;
    const [wLat, wLng] = w.geometry[0];
    const { distanceM } = legGeometry(lat, lng, wLat, wLng);
    if (distanceM <= WAYPOINT_SNAP_M && (!best || distanceM < best.d)) {
      best = { label: w.label || 'Waypoint', d: distanceM };
    }
  }
  return best ? best.label : null;
}

export function FeatureEditor({ feature, onUpdate, waypoints = [], onFocusLeg, isEditMode = false }: FeatureEditorProps) {
  const bearingReference = useMapPrefsStore(s => s.bearingReference);
  const medevacReq = useMedevacStore(s => s.req);
  const setMedevacReq = useMedevacStore(s => s.setReq);
  const [medevacOpen, setMedevacOpen] = useState(false);
  const [medevacBuildError, setMedevacBuildError] = useState<string | null>(null);

  const showMedevacAction = feature.type === 'waypoint'
    && feature.geometry.length > 0
    && (feature.waypoint_type === 'pz' || feature.waypoint_type === 'lz');

  const handleBuildMedevac = useCallback(() => {
    setMedevacBuildError(null);
    const result = buildMedevacFromPin(feature, { overlayId: feature.overlay_id, base: medevacReq });
    if (result.error) {
      setMedevacBuildError(result.error);
      return;
    }
    setMedevacReq(result.req);
    setMedevacOpen(true);
  }, [feature, medevacReq, setMedevacReq]);

  const handleMedevacChange = useCallback((next: typeof medevacReq) => {
    setMedevacReq(next);
  }, [setMedevacReq]);

  const [stripPace, setStripPace] = useState<Pace>('100');
  const [stripExporting, setStripExporting] = useState(false);

  const handleExportStripMap = useCallback(async () => {
    if (feature.type !== 'route' || feature.geometry.length < 2) return;
    setStripExporting(true);
    try {
      const data = computeLegs({
        overlayName: 'Overlay',
        route: feature,
        waypoints,
        bearingReference,
        pace: stripPace,
      });
      const bytes = await generateStripMapPdf(data);
      const safeName = (feature.label || 'route').replace(/[^\w\-]+/g, '_');
      downloadPdfBytes(bytes, `strip-map-${safeName}.pdf`);
    } finally {
      setStripExporting(false);
    }
  }, [feature, waypoints, bearingReference, stripPace]);

  const mgrs = useMemo(() => computeMgrs(feature.geometry), [feature.geometry]);

  const utm = useMemo(() => {
    if (feature.geometry.length === 0) return '';
    const [lat, lng] = feature.geometry[0];
    try {
      const u = latLngToUTM(lat, lng);
      const e = Math.round(u.easting).toString().padStart(7, '0');
      const n = Math.round(u.northing).toString().padStart(7, '0');
      return `${u.zone}${u.northern ? 'N' : 'S'} ${e} ${n}`;
    } catch { return ''; }
  }, [feature.geometry]);

  const [address, setAddress] = useState('');
  const [addressLoading, setAddressLoading] = useState(false);
  useEffect(() => {
    if (isEditMode || feature.geometry.length === 0) {
      setAddress('');
      setAddressLoading(false);
      return;
    }
    const [lat, lng] = feature.geometry[0];
    let cancelled = false;
    setAddress('');
    setAddressLoading(true);
    const t = setTimeout(() => {
      fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`, {
        headers: { 'Accept-Language': 'en' },
      })
        .then(r => r.ok ? r.json() : null)
        .then(d => { if (!cancelled) setAddress(d?.display_name ?? ''); })
        .catch(() => { if (!cancelled) setAddress(''); })
        .finally(() => { if (!cancelled) setAddressLoading(false); });
    }, 300);
    return () => { cancelled = true; clearTimeout(t); };
  }, [feature.id, feature.geometry, isEditMode]);

  const labelForPoint = useCallback((lat: number, lng: number): { label: string; isWaypoint: boolean } => {
    const wpt = nearestWaypointLabel(lat, lng, waypoints, feature.id);
    if (wpt) return { label: wpt, isWaypoint: true };
    return { label: computeMgrs([[lat, lng]], 4), isWaypoint: false };
  }, [waypoints, feature.id]);

  const legs = useMemo(() => {
    if (feature.type !== 'route' || feature.geometry.length < 2) return [];
    const out: {
      distanceM: number;
      bearing: number;
      start: [number, number];
      end: [number, number];
      endLabel: string;
      isWaypoint: boolean;
    }[] = [];
    for (let i = 0; i < feature.geometry.length - 1; i++) {
      const [lat1, lng1] = feature.geometry[i];
      const [lat2, lng2] = feature.geometry[i + 1];
      const { distanceM, bearing } = legGeometry(lat1, lng1, lat2, lng2);
      const { label, isWaypoint } = labelForPoint(lat2, lng2);
      out.push({ distanceM, bearing, start: [lat1, lng1], end: [lat2, lng2], endLabel: label, isWaypoint });
    }
    return out;
  }, [feature.geometry, feature.type, labelForPoint]);

  const totalDistanceM = useMemo(() => legs.reduce((sum, l) => sum + l.distanceM, 0), [legs]);

  const startLabel = useMemo(() => {
    if (feature.type !== 'route' || feature.geometry.length === 0) return null;
    const [lat, lng] = feature.geometry[0];
    return labelForPoint(lat, lng);
  }, [feature.geometry, feature.type, labelForPoint]);

  const endLabel = useMemo(() => {
    if (feature.type !== 'route' || feature.geometry.length < 2) return null;
    const [lat, lng] = feature.geometry[feature.geometry.length - 1];
    return labelForPoint(lat, lng);
  }, [feature.geometry, feature.type, labelForPoint]);

  const handleFocusLeg = useCallback((start: [number, number], end: [number, number]) => {
    if (!onFocusLeg) return;
    const west = Math.min(start[1], end[1]);
    const east = Math.max(start[1], end[1]);
    const south = Math.min(start[0], end[0]);
    const north = Math.max(start[0], end[0]);
    onFocusLeg([west, south, east, north]);
  }, [onFocusLeg]);

  const handleColorChange = useCallback((color: string) => {
    onUpdate({
      ...feature,
      style: { ...feature.style, color },
      updated_at: new Date().toISOString(),
    });
  }, [feature, onUpdate]);

  const handleTrackingToggle = useCallback(() => {
    const on = !feature.tracking;
    onUpdate({ ...feature, tracking: on || undefined, updated_at: new Date().toISOString() });
  }, [feature, onUpdate]);

  const handleWaypointTypeChange = useCallback((waypoint_type: WaypointType) => {
    onUpdate({ ...feature, waypoint_type, updated_at: new Date().toISOString() });
  }, [feature, onUpdate]);

  const handleNotesChange = useCallback((notes: string) => {
    onUpdate({ ...feature, notes, updated_at: new Date().toISOString() });
  }, [feature, onUpdate]);

  const handleLabelChange = useCallback((label: string) => {
    onUpdate({ ...feature, label, updated_at: new Date().toISOString() });
  }, [feature, onUpdate]);

  const handleCopyMgrs = useCallback(() => {
    if (!mgrs || mgrs === 'Invalid') return;
    void copyText(mgrs, 'MGRS copied');
  }, [mgrs]);

  const mapsDirUrl = useMemo(() => {
    if (feature.geometry.length === 0) return '';
    const [lat, lng] = feature.geometry[0];
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  }, [feature.geometry]);

  return (
    <div className="flex flex-col pb-[calc(env(safe-area-inset-bottom)+3rem)]">
      {isEditMode && (
        <div className="rounded-2xl overflow-hidden">
          <TextInput
            value={feature.label ?? ''}
            onChange={handleLabelChange}
            placeholder={
              feature.type === 'waypoint' ? 'Waypoint name'
                : feature.type === 'route' ? 'Route name'
                : 'Area name'
            }
          />
        </div>
      )}

      {!isEditMode && (
        <div className="px-3 py-3 border-b border-primary/6 flex gap-3">
          <div className="shrink-0 w-9 h-9 rounded-full bg-themewhite flex items-center justify-center">
            {feature.type === 'waypoint' ? (
              <WaypointIcon type={feature.waypoint_type ?? 'circle'} color={feature.style.color} size={22} />
            ) : feature.type === 'route' ? (
              <Spline size={18} color={feature.style.color} />
            ) : (
              <Hexagon size={18} color={feature.style.color} />
            )}
          </div>
          <div className="flex-1 min-w-0 flex flex-col gap-1">
            <button
              type="button"
              onClick={handleCopyMgrs}
              className="flex items-center gap-2 w-full text-[10pt] text-primary font-mono active:scale-95 transition-all"
            >
              <span className="flex-1 text-left truncate">{mgrs || 'N/A'}</span>
              <Copy size={12} className="text-tertiary shrink-0" />
            </button>
            <div className="text-[10pt] text-primary font-mono truncate">{utm || '—'}</div>
            <div className="text-[9pt] text-tertiary truncate">
              {addressLoading ? 'Locating…' : (address || 'No address')}
            </div>
            {mapsDirUrl && (
              <div className="mt-1 flex items-center gap-4">
                <a
                  href={mapsDirUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 text-[9pt] font-medium text-themeblue3 active:scale-95 transition-all"
                >
                  <Navigation size={12} /> Directions
                </a>
              </div>
            )}
          </div>
        </div>
      )}

      {isEditMode && feature.type === 'waypoint' && (
        <div className="px-3 py-2 border-b border-primary/6 flex items-center gap-1.5 flex-wrap">
          {PIN_GLYPHS.map(wt => {
            const active = (feature.waypoint_type ?? 'circle') === wt;
            return (
              <button
                key={wt}
                type="button"
                onClick={() => handleWaypointTypeChange(wt)}
                aria-label={WAYPOINT_LABELS[wt]}
                title={WAYPOINT_LABELS[wt]}
                className={`w-8 h-8 rounded-md flex items-center justify-center active:scale-95 transition-all ${active ? 'bg-primary/10 ring-1 ring-primary/30' : 'opacity-60 hover:opacity-100'}`}
              >
                <WaypointIcon type={wt} color={feature.style.color} size={22} />
              </button>
            );
          })}
        </div>
      )}

      {isEditMode && (
        <button
          type="button"
          onClick={handleTrackingToggle}
          className="w-full px-3 py-3 border-b border-primary/6 flex items-center gap-3 text-left active:scale-[0.99] transition-all"
          aria-pressed={!!feature.tracking}
        >
          <span className="flex-1 min-w-0 text-[10pt] font-medium text-primary truncate">Add to tracking board</span>
          <ToggleSwitch checked={!!feature.tracking} />
        </button>
      )}

      {isEditMode && showMedevacAction && (
        <div className="px-3 py-2 border-b border-primary/6 flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-themewhite flex items-center justify-center text-themeredred shrink-0">
            <Siren size={15} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[10pt] font-medium text-primary">9-line MEDEVAC</p>
            <p className="text-[9pt] text-tertiary">
              Pre-fills line 1 (pickup grid) from this pin.
            </p>
            {medevacBuildError && (
              <p className="text-[9pt] text-themeredred mt-0.5">{medevacBuildError}</p>
            )}
          </div>
          <button
            type="button"
            onClick={handleBuildMedevac}
            className="shrink-0 px-3 py-1.5 rounded-md text-[10pt] font-medium text-themewhite bg-themeredred active:scale-95 transition-all"
          >
            Build
          </button>
        </div>
      )}

      <Sheet
        isOpen={medevacOpen}
        onClose={() => setMedevacOpen(false)}
        title="9-line MEDEVAC"
        zIndex={Z.MODAL}
      >
        <div className="p-2">
          <MedevacForm value={medevacReq} onChange={handleMedevacChange} />
        </div>
      </Sheet>

      {isEditMode && (
        <div className="px-3 py-2 border-b border-primary/6 flex items-center gap-2">
          {TACTICAL_COLORS.map((tc) => {
            const active = feature.style.color === tc.hex;
            return (
              <button
                key={tc.hex}
                type="button"
                onClick={() => handleColorChange(tc.hex)}
                className={`w-6 h-6 rounded-full active:scale-95 transition-all ${active ? 'ring-2 ring-offset-1 ring-primary/40' : 'opacity-70 hover:opacity-100'}`}
                style={{ backgroundColor: tc.hex }}
                aria-label={tc.name}
              />
            );
          })}
        </div>
      )}

      {!isEditMode && feature.type === 'route' && legs.length > 0 && startLabel && endLabel && (
        <div className="px-3 py-2 border-b border-primary/6 flex flex-col gap-1.5">
          <div className={`text-[10pt] ${startLabel.isWaypoint ? 'text-themeblue2 font-medium' : 'font-mono text-primary'}`}>
            {startLabel.label}
          </div>
          <ul className="flex flex-col gap-1">
            {legs.map((leg, i) => (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => handleFocusLeg(leg.start, leg.end)}
                  className="w-full flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-left px-2 py-1 -mx-2 rounded-md hover:bg-themewhite3/40 active:scale-[0.99] transition-all"
                >
                  <span className="font-mono tabular-nums text-[10pt] text-primary">{formatDistance(leg.distanceM)}</span>
                  <span className="font-mono tabular-nums text-[10pt] text-primary">{formatBearing(leg.bearing, bearingReference, (leg.start[0] + leg.end[0]) / 2, (leg.start[1] + leg.end[1]) / 2)}</span>
                  <span className={`text-[10pt] ${leg.isWaypoint ? 'text-themeblue2 font-medium' : 'font-mono text-primary'}`}>
                    {leg.endLabel}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <div className="pt-1 border-t border-primary/6 flex items-center justify-between gap-2">
            <span className={`text-[10pt] truncate ${endLabel.isWaypoint ? 'text-themeblue2 font-medium' : 'font-mono text-primary'}`}>
              {endLabel.label}
            </span>
            <span className="text-[10pt] font-mono tabular-nums text-tertiary shrink-0">
              {formatDistance(totalDistanceM)}
            </span>
          </div>

          <div className="pt-2 mt-1 border-t border-primary/6 flex items-center gap-2">
            <span className="text-[9pt] font-medium text-tertiary uppercase tracking-widest shrink-0">Pace</span>
            <div className="flex rounded-md bg-themewhite p-0.5">
              {([
                { v: 'off' as const, label: 'Off' },
                { v: '100' as const, label: '100' },
                { v: '80' as const, label: '80' },
              ]).map(({ v, label }) => {
                const active = stripPace === v;
                return (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setStripPace(v)}
                    className={`px-2 py-1 rounded text-[10pt] font-medium transition-colors ${active ? 'bg-themeblue3 text-white' : 'text-tertiary hover:text-primary'}`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={handleExportStripMap}
              disabled={stripExporting}
              className="ml-auto flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10pt] font-medium text-themewhite bg-themeblue3 disabled:opacity-50 active:scale-95 transition-all"
              title="Export strip-map PDF"
            >
              <FileDownStripMap size={13} />
              {stripExporting ? 'Building…' : 'Strip map'}
            </button>
          </div>
        </div>
      )}

      {isEditMode ? (
        <TextArea
          bare
          value={feature.notes ?? ''}
          onChange={handleNotesChange}
          rows={3}
          placeholder="Notes"
          inputClassName="w-full px-3 py-2 bg-transparent text-[10pt] text-primary placeholder:text-tertiary resize-none focus:outline-none"
        />
      ) : feature.notes ? (
        <div className="px-3 py-2 text-[10pt] text-primary whitespace-pre-wrap">
          {feature.notes}
        </div>
      ) : null}
    </div>
  );
}
