import { useEffect, useState } from 'react';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { formatGridLabel, formatLLLabel, type GridCollection, type GridTheme } from './MGRSGridLayer';
import { mgrsSquareLabel } from '../../lib/mgrsFormat';
import { latLngToUTM } from './utmProjection';
import type { CoordDisplay } from '../../stores/useMapPrefsStore';
import { isLowPowerRenderer } from './renderTier';

interface MGRSGridLabelsProps {
  map: MapLibreMap | null;
  grid: GridCollection | null;
  theme: GridTheme;
  coordDisplay: CoordDisplay;
  topOffset?: number | string;
}

interface EdgeLabel {
  pos: number;
  text: string;
}

const EDGE = 8;

function cssPx(v: number | string, el: HTMLElement): number {
  if (typeof v === 'number') return v;
  const probe = document.createElement('div');
  probe.style.position = 'absolute';
  probe.style.top = v;
  probe.style.visibility = 'hidden';
  el.appendChild(probe);
  const px = probe.offsetTop;
  el.removeChild(probe);
  return px;
}

export function MGRSGridLabels({ map, grid, theme, coordDisplay, topOffset = 0 }: MGRSGridLabelsProps) {
  const [eastings, setEastings] = useState<EdgeLabel[]>([]);
  const [northings, setNorthings] = useState<EdgeLabel[]>([]);
  const [cornerLabel, setCornerLabel] = useState('');

  useEffect(() => {
    if (!map || !grid) { setEastings([]); setNorthings([]); return; }
    const container = map.getContainer();
    let topPx = cssPx(topOffset, container) + 10;

    const recompute = () => {
      const w = container.clientWidth, h = container.clientHeight;
      const center = map.getCenter();
      const rightX = w - 22;
      const xs: EdgeLabel[] = [];
      const ys: EdgeLabel[] = [];
      const interval = grid.interval;
      for (const f of grid.features) {
        const pts = f.geometry.coordinates.map(c => map.project(c));
        const { axis, value } = f.properties;
        const text = coordDisplay === 'latlng' ? formatLLLabel(value, interval) : formatGridLabel(value, interval);
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i], b = pts[i + 1];
          if (axis === 'x' && (a.y - topPx) * (b.y - topPx) <= 0 && a.y !== b.y) {
            const x = a.x + ((b.x - a.x) * (topPx - a.y)) / (b.y - a.y);
            if (x >= EDGE && x <= w - 70) { xs.push({ pos: x, text }); break; }
          }
          if (axis === 'y' && (a.x - rightX) * (b.x - rightX) <= 0 && a.x !== b.x) {
            const y = a.y + ((b.y - a.y) * (rightX - a.x)) / (b.x - a.x);
            if (y >= topPx + 24 && y <= h - EDGE) { ys.push({ pos: y, text }); break; }
          }
        }
      }
      const spaced = (list: EdgeLabel[], gap: number) => {
        const out: EdgeLabel[] = [];
        for (const l of [...list].sort((p, q) => p.pos - q.pos)) {
          if (!out.length || l.pos - out[out.length - 1].pos >= gap) out.push(l);
        }
        return out;
      };
      setEastings(spaced(xs, 28));
      setNorthings(spaced(ys, 20));
      if (coordDisplay === 'latlng') setCornerLabel(center.lat >= 0 ? 'N/E' : 'S/E');
      else if (coordDisplay === 'utm') { const u = latLngToUTM(center.lat, center.lng); setCornerLabel(`${u.zone}${u.northern ? 'N' : 'S'}`); }
      else setCornerLabel(mgrsSquareLabel(center.lat, center.lng));
    };

    const onResize = () => { topPx = cssPx(topOffset, container) + 10; recompute(); };
    recompute();
    const moveEvent = isLowPowerRenderer() ? 'moveend' : 'move';
    map.on(moveEvent, recompute);
    map.on('resize', onResize);
    return () => {
      map.off(moveEvent, recompute);
      map.off('resize', onResize);
    };
  }, [map, grid, coordDisplay, topOffset]);

  const labelStyle: React.CSSProperties = {
    background: theme.labelBg,
    color: theme.labelColor,
    font: '700 13px/1 ui-monospace, monospace',
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-[800]">
      <div className="absolute left-0 right-0" style={{ top: topOffset }}>
        {eastings.map((lbl, i) => (
          <span
            key={`e-${i}-${lbl.text}`}
            className="absolute px-1 py-px rounded-sm whitespace-nowrap"
            style={{ ...labelStyle, left: lbl.pos, transform: 'translateX(-50%)' }}
          >
            {lbl.text}
          </span>
        ))}
      </div>
      <div className="absolute top-0 bottom-0 right-0">
        {northings.map((lbl, i) => (
          <span
            key={`n-${i}-${lbl.text}`}
            className="absolute px-1 py-px rounded-sm whitespace-nowrap"
            style={{ ...labelStyle, top: lbl.pos, right: 2, transform: 'translateY(-50%)' }}
          >
            {lbl.text}
          </span>
        ))}
      </div>
      {cornerLabel && (
        <span
          className="absolute px-1.5 py-0.5 rounded-sm whitespace-nowrap"
          style={{ ...labelStyle, top: topOffset, right: 2 }}
        >
          {cornerLabel}
        </span>
      )}
    </div>
  );
}
