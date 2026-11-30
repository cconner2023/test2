import { Grid3X3, Tag, Compass, MapPin, Mountain, Layers, Trees, Waves, Building2, Route } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useMapPrefsStore, type MapLayerKey } from '../../stores/useMapPrefsStore';
import { SectionCard } from '@/Components/primitives/Section';
import { SettingsRow, SettingsToggleRow } from '../Settings/SettingsToggleRow';
import type { BearingReference } from '../../lib/declination';
import type { CoordDisplay } from '../../stores/useMapPrefsStore';

interface MapSettingsBodyProps {
  showGrid: boolean;
  onToggleGrid: () => void;
}

const BEARING_REFS: { value: BearingReference; label: string; sub: string; desc: string }[] = [
  { value: 'true', label: 'True', sub: 'T', desc: 'Geographic north' },
  { value: 'grid', label: 'Grid', sub: 'G', desc: 'UTM grid north' },
  { value: 'magnetic', label: 'Magnetic', sub: 'M', desc: 'Magnetic north (WMM)' },
];

const COORD_DISPLAYS: { value: CoordDisplay; label: string; sub: string }[] = [
  { value: 'mgrs', label: 'MGRS', sub: 'MGRS' },
  { value: 'utm', label: 'UTM', sub: 'UTM' },
  { value: 'latlng', label: 'Lat/Lng', sub: 'LL' },
];

const MAP_LAYERS: { key: MapLayerKey; icon: LucideIcon; label: string; subtitle: string }[] = [
  { key: 'hillshade', icon: Mountain, label: 'Elevation shading', subtitle: 'Hillshade relief' },
  { key: 'contours', icon: Layers, label: 'Contour lines', subtitle: 'Elevation contours' },
  { key: 'landcover', icon: Trees, label: 'Land cover', subtitle: 'Vegetation, parks, land use' },
  { key: 'water', icon: Waves, label: 'Water', subtitle: 'Lakes, rivers, streams' },
  { key: 'buildings', icon: Building2, label: 'Buildings', subtitle: 'Footprints at close zoom' },
  { key: 'roads', icon: Route, label: 'Roads and trails', subtitle: 'Roads, paths, rail, runways' },
];

function Segments<T extends string>({ options, value, onChange }: {
  options: { value: T; label: string; sub: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="shrink-0 flex items-center gap-1">
      {options.map(o => {
        const active = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            aria-pressed={active}
            aria-label={o.label}
            className={`min-w-7 h-7 px-1.5 rounded-md font-mono text-[10pt] font-semibold transition-colors
              ${active ? 'bg-themeblue3 text-white' : 'text-tertiary hover:text-primary'}`}
          >
            {o.sub}
          </button>
        );
      })}
    </div>
  );
}

export function MapSettingsBody({ showGrid, onToggleGrid }: MapSettingsBodyProps) {
  const bearingReference = useMapPrefsStore(s => s.bearingReference);
  const setBearingReference = useMapPrefsStore(s => s.setBearingReference);
  const coordDisplay = useMapPrefsStore(s => s.coordDisplay);
  const setCoordDisplay = useMapPrefsStore(s => s.setCoordDisplay);
  const labelMode = useMapPrefsStore(s => s.labelMode);
  const setLabelMode = useMapPrefsStore(s => s.setLabelMode);
  const hiddenLayers = useMapPrefsStore(s => s.hiddenLayers);
  const toggleLayer = useMapPrefsStore(s => s.toggleLayer);

  return (
    <div className="p-4">
      <SectionCard>
        <SettingsToggleRow
          icon={Grid3X3}
          label="MGRS grid"
          subtitle="Overlay coordinate grid"
          checked={showGrid}
          onChange={onToggleGrid}
        />
        <SettingsToggleRow
          icon={Tag}
          label="Always show labels"
          subtitle="Off: only the selected feature"
          checked={labelMode === 'always'}
          onChange={() => setLabelMode(labelMode === 'always' ? 'selected' : 'always')}
          divided
        />
        <SettingsRow
          icon={Compass}
          label="Bearing reference"
          subtitle={BEARING_REFS.find(b => b.value === bearingReference)?.desc}
          divided
          trailing={<Segments options={BEARING_REFS} value={bearingReference} onChange={setBearingReference} />}
        />
        <SettingsRow
          icon={MapPin}
          label="Coordinate display"
          subtitle="Readout pill format"
          divided
          trailing={<Segments options={COORD_DISPLAYS} value={coordDisplay} onChange={setCoordDisplay} />}
        />
      </SectionCard>
      <SectionCard className="mt-4">
        {MAP_LAYERS.map((l, i) => (
          <SettingsToggleRow
            key={l.key}
            icon={l.icon}
            label={l.label}
            subtitle={l.subtitle}
            checked={!hiddenLayers.includes(l.key)}
            onChange={() => toggleLayer(l.key)}
            divided={i > 0}
          />
        ))}
      </SectionCard>
    </div>
  );
}
