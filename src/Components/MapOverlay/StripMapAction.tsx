import { useRef, useState } from 'react';
import { FileDown } from 'lucide-react';
import { ActionButton } from '@/Components/primitives/ActionButton';
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu';
import { useMapPrefsStore } from '../../stores/useMapPrefsStore';
import { computeLegs, type Pace } from '../../lib/stripMap/computeLegs';
import { generateStripMapPdf } from '../../lib/stripMap/generatePdf';
import { downloadPdfBytes } from '../../Utilities/downloadUtils';
import type { OverlayFeature } from '../../Types/MapOverlayTypes';

const PACE_OPTIONS: { pace: Pace; label: string }[] = [
  { pace: '100', label: '100 m/min' },
  { pace: '80', label: '80 m/min' },
  { pace: 'off', label: 'No pace' },
];

export function StripMapAction({ route, waypoints, overlayName, onError }: {
  route: OverlayFeature;
  waypoints: OverlayFeature[];
  overlayName: string;
  onError: (message: string) => void;
}) {
  const bearingReference = useMapPrefsStore(s => s.bearingReference);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const exportPdf = async (pace: Pace) => {
    setBusy(true);
    try {
      const bytes = await generateStripMapPdf(computeLegs({ overlayName, route, waypoints, bearingReference, pace }));
      const safeName = (route.label || 'route').replace(/[^\w-]+/g, '_');
      downloadPdfBytes(bytes, `strip-map-${safeName}.pdf`);
    } catch {
      onError('Could not export the strip map');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <span ref={anchorRef} className="block">
        <ActionButton icon={FileDown} label="Strip map" busy={busy} onClick={() => setOpen(true)} />
      </span>
      <AnchoredMenu
        isOpen={open}
        anchorRect={null}
        anchorRef={anchorRef}
        layout="list"
        header="Pace"
        items={PACE_OPTIONS.map(({ pace, label }) => ({
          key: pace,
          label,
          onAction: () => { void exportPdf(pace); },
        }))}
        onClose={() => setOpen(false)}
      />
    </>
  );
}
