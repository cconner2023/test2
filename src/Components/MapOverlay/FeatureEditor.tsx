import { useState, useMemo, useCallback, useEffect, useRef, type ReactNode } from 'react';
import { ChevronDown, Copy } from 'lucide-react';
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
import { PaneSurface } from '@/Components/primitives/PaneCard';
import { Z } from '@/Components/primitives/BaseOverlay';
import { TextInput, TextArea } from '@/Components/primitives/FormInputs';
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu';
import { INSET, INSET_L, useRowDensity } from '@/Components/primitives/rowDensity';
import { ListItemRow } from '@/Components/primitives/ListItemRow';

interface FeatureEditorProps {
  feature: OverlayFeature;
  onUpdate: (updated: OverlayFeature) => void;
  waypoints?: OverlayFeature[];
  onFocusLeg?: (bbox: [number, number, number, number]) => void;
  isEditMode?: boolean;
}

const WAYPOINT_SNAP_M = 15;

function NodePicker({ label, value, options, onChange }: {
  label: string;
  value: string;
  options: { value: string; label: string; node: ReactNode }[];
  onChange: (value: string) => void;
}) {
  const { trailingInset } = useRowDensity();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const current = options.find(o => o.value === value);
  return (
    <div className="border-b border-primary/6 last:border-b-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={current ? `${label}: ${current.label}` : label}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`w-full ${INSET_L} ${trailingInset} py-3 flex items-center gap-3 text-left text-base md:text-sm focus:outline-none ${current ? 'text-primary' : 'text-tertiary'}`}
      >
        <span className="flex-1 min-w-0 truncate">{current?.label ?? label}</span>
        {current && <span className="shrink-0 w-5 h-5 flex items-center justify-center">{current.node}</span>}
        <ChevronDown size={16} className="shrink-0 text-tertiary" />
      </button>
      <AnchoredMenu
        isOpen={open}
        anchorRect={null}
        anchorRef={triggerRef}
        layout="list"
        items={options.map(o => ({
          key: o.value,
          label: o.label,
          node: o.node,
          selected: o.value === value,
          onAction: () => onChange(o.value),
        }))}
        onClose={() => setOpen(false)}
      />
    </div>
  );
}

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

function RoutePointLabel({ label, isWaypoint }: { label: string; isWaypoint: boolean }) {
  return (
    <div className={`text-[10pt] truncate ${isWaypoint ? 'text-themeblue2 font-medium' : 'font-mono text-primary'}`} title={label}>
      {label}
    </div>
  );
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

  return (
    <div className="flex flex-col">
      {isEditMode && (
        <TextInput
          value={feature.label ?? ''}
          onChange={handleLabelChange}
          placeholder={
            feature.type === 'waypoint' ? 'Waypoint name'
              : feature.type === 'route' ? 'Route name'
              : 'Area name'
          }
        />
      )}

      {!isEditMode && (
        <div className={`${INSET} py-3 border-b border-primary/6 flex flex-col gap-1`}>
          <button
            type="button"
            onClick={handleCopyMgrs}
            className="flex items-center gap-2 max-w-full self-start text-[10pt] text-primary font-mono active:scale-95 transition-all"
          >
            <span className="text-left truncate">{mgrs || 'N/A'}</span>
            <Copy size={12} className="text-tertiary shrink-0" />
          </button>
          <div className="text-[10pt] text-primary font-mono truncate">{utm || '—'}</div>
          <div className="text-[9pt] text-tertiary truncate">
            {addressLoading ? 'Locating…' : (address || 'No address')}
          </div>
        </div>
      )}

      {isEditMode && feature.type === 'waypoint' && (
        <NodePicker
          label="Icon"
          value={feature.waypoint_type ?? 'circle'}
          options={(feature.waypoint_type && !PIN_GLYPHS.includes(feature.waypoint_type)
            ? [feature.waypoint_type, ...PIN_GLYPHS]
            : PIN_GLYPHS
          ).map(wt => ({
            value: wt,
            label: WAYPOINT_LABELS[wt],
            node: <WaypointIcon type={wt} color={feature.style.color} size={20} />,
          }))}
          onChange={(wt) => handleWaypointTypeChange(wt as WaypointType)}
        />
      )}

      {isEditMode && (
        <NodePicker
          label="Color"
          value={feature.style.color}
          options={TACTICAL_COLORS.map(tc => ({
            value: tc.hex,
            label: tc.name,
            node: <span className="block w-4 h-4 rounded-full" style={{ backgroundColor: tc.hex }} />,
          }))}
          onChange={handleColorChange}
        />
      )}

      {isEditMode && (
        <button
          type="button"
          onClick={handleTrackingToggle}
          className={`w-full ${INSET} py-3 border-b border-primary/6 flex items-center gap-3 text-left active:scale-[0.99] transition-all`}
          aria-pressed={!!feature.tracking}
        >
          <span className="flex-1 min-w-0 text-base md:text-sm text-primary truncate">Add to tracking board</span>
          <ToggleSwitch checked={!!feature.tracking} />
        </button>
      )}

      {isEditMode && showMedevacAction && (
        <div className={`${INSET} py-2 border-b border-primary/6 flex items-center gap-3`}>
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

      <PaneSurface
        isOpen={medevacOpen}
        onClose={() => setMedevacOpen(false)}
        title="9-line MEDEVAC"
        maxHeight={90}
        zIndex={Z.MODAL}
        desktopZIndex={Z.MODAL}
      >
        <MedevacForm value={medevacReq} onChange={handleMedevacChange} />
      </PaneSurface>

      {!isEditMode && legs.length > 0 && startLabel && (
        <>
          <ListItemRow
            as="div"
            className={`${INSET} py-2 border-b border-primary/6`}
            left={<span className="w-12 shrink-0 text-[9pt] font-medium text-tertiary">Start</span>}
            center={<RoutePointLabel label={startLabel.label} isWaypoint={startLabel.isWaypoint} />}
          />
          {legs.map((leg, i) => (
            <ListItemRow
              key={i}
              onClick={() => handleFocusLeg(leg.start, leg.end)}
              className={`${INSET} py-2 border-b border-primary/6 active:scale-[0.99] transition-all`}
              left={(
                <span className="w-12 shrink-0 text-[9pt] font-medium text-tertiary">
                  {i === legs.length - 1 ? 'End' : `Via ${i + 1}`}
                </span>
              )}
              center={<RoutePointLabel label={leg.endLabel} isWaypoint={leg.isWaypoint} />}
              right={(
                <span className="shrink-0 text-right text-[9pt] font-mono tabular-nums text-tertiary leading-tight">
                  {formatDistance(leg.distanceM)}
                  <br />
                  {formatBearing(leg.bearing, bearingReference, (leg.start[0] + leg.end[0]) / 2, (leg.start[1] + leg.end[1]) / 2)}
                </span>
              )}
            />
          ))}
          <ListItemRow
            as="div"
            className={`${INSET} py-2 border-b border-primary/6 last:border-b-0`}
            center={<span className="text-[9pt] font-medium text-tertiary">Total</span>}
            right={<span className="shrink-0 text-[10pt] font-mono tabular-nums text-primary">{formatDistance(totalDistanceM)}</span>}
          />
        </>
      )}

      {isEditMode ? (
        <TextArea
          value={feature.notes ?? ''}
          onChange={handleNotesChange}
          rows={3}
          placeholder="Notes"
        />
      ) : feature.notes ? (
        <div className={`${INSET} py-2 text-[10pt] text-primary whitespace-pre-wrap`}>
          {feature.notes}
        </div>
      ) : null}
    </div>
  );
}
