import { memo, type ReactNode } from 'react'
import { useTC3Store } from '../../stores/useTC3Store'
import { SectionHeader } from '@/Components/primitives/Section'
import { DatePickerInput, PickerInput, TimePickerInput } from '@/Components/primitives/FormInputs'
import { Segmented } from '@/Components/primitives/Chip'
import type { TC3Marker, MedRoute } from '../../Types/TC3Types'
import { getRegionLabel } from '../../Utilities/bodyRegionMap'
import { hhmmToMilitary, militaryToHHMM, toDateKey } from '../../Utilities/dates'
import { O2_METHODS, isAirwayMarker, isO2Marker, markerDetail, markerLabel, stackOnAccess } from '../../Utilities/tc3MarkerCatalog'
import { TourniquetEditor, DressingEditor } from './TreatmentEditors'

/* ── Static data ─────────────────────────────────────────────────────────── */

const ROUTE_OPTIONS: { value: MedRoute; label: string }[] =
  (['IV', 'IM', 'IO', 'PO', 'IN', 'PR', 'topical'] as MedRoute[]).map(r => ({ value: r, label: r }))

const EYE_SIDES: ('R' | 'L' | 'both')[] = ['R', 'L', 'both']

const O2_METHOD_OPTIONS = O2_METHODS.map(m => ({ value: m, label: m }))

/* ── Rows ────────────────────────────────────────────────────────────────── */

function FieldRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between border-b border-primary/6 px-1 py-2">
      <span className="text-[9pt] font-semibold text-tertiary uppercase tracking-widest w-20 shrink-0">{label}</span>
      <div className="flex-1 min-w-0 flex justify-end">{children}</div>
    </div>
  )
}

const textCx = 'w-full text-right bg-transparent text-primary placeholder:text-tertiary focus:outline-none text-base md:text-[10pt]'

/* ── Component ───────────────────────────────────────────────────────────── */

/**
 * Detail for the ONE item a pin holds. What it holds (kind + code) is picked in
 * the diagram's context menu and changed from the editor's Back chevron — this
 * surface only edits that item's own fields, so there are no checklists here.
 *
 * A tourniquet or dressing pin nests INTO its canonical MARCH row (created by
 * the store on placement), which stays the single source of truth for type,
 * category and time.
 */
export const MarkerPopover = memo(function MarkerPopover({ marker }: { marker: TC3Marker }) {
  const updateMarker = useTC3Store((s) => s.updateMarker)
  const markers = useTC3Store((s) => s.card.markers)
  const tourniquets = useTC3Store((s) => s.card.march.massiveHemorrhage.tourniquets)
  const hemostatics = useTC3Store((s) => s.card.march.massiveHemorrhage.hemostatics)

  const isProduct = marker.kind === 'fluid' || marker.kind === 'blood'
  const isEyeShield = marker.kind === 'treatment' && marker.code === 'eyeShield'
  const isTQ = marker.kind === 'treatment' && marker.code === 'tourniquet'
  const isDressing = marker.kind === 'treatment' && marker.code === 'hemostatic'
  const linkedTQ = isTQ ? tourniquets.find(t => t.injuryId === marker.id) : undefined
  const linkedDressing = isDressing ? hemostatics.find(h => h.injuryId === marker.id) : undefined

  // A product hangs off the line it ran through; re-pointing it moves the pin onto
  // that line and re-routes the MARCH row with it.
  const accessOptions = markers
    .filter(m => m.kind === 'intervention')
    .map(m => ({
      value: m.id,
      label: [markerLabel(m), markerDetail(m), m.bodyRegion ? getRegionLabel(m.bodyRegion) : '']
        .filter(Boolean)
        .join(' · '),
    }))

  return (
    <div className="py-2 min-w-[200px]" onClick={(e) => e.stopPropagation()}>

      {/* ── ITEM DETAIL ── */}
      <div className="mx-3 mb-3 mt-1 space-y-3">

        {marker.kind === 'intervention' && (
          <FieldRow label="Gauge">
            <input
              type="text"
              value={marker.gauge}
              onChange={(e) => updateMarker(marker.id, { gauge: e.target.value })}
              placeholder="e.g. 18g"
              className={textCx}
            />
          </FieldRow>
        )}

        {isEyeShield && (
          <FieldRow label="Side">
            <Segmented
              options={EYE_SIDES}
              value={marker.side || 'R'}
              onChange={(v) => updateMarker(marker.id, { side: v })}
              layout="fixed"
            />
          </FieldRow>
        )}

        {marker.kind === 'med' && (
          <>
            <FieldRow label="Dose">
              <input
                type="text"
                value={marker.dose}
                onChange={(e) => updateMarker(marker.id, { dose: e.target.value })}
                placeholder="e.g. 50mg"
                className={textCx}
              />
            </FieldRow>
            <FieldRow label="Route">
              <PickerInput
                value={marker.route}
                onChange={(v) => updateMarker(marker.id, { route: v as MedRoute })}
                options={ROUTE_OPTIONS}
                placeholder="Route"
              />
            </FieldRow>
          </>
        )}

        {isProduct && (
          <>
            <FieldRow label="Volume">
              <input
                type="text"
                value={marker.volume}
                onChange={(e) => updateMarker(marker.id, { volume: e.target.value })}
                placeholder="e.g. 1 unit"
                className={textCx}
              />
            </FieldRow>
            <FieldRow label="Access">
              <PickerInput
                value={marker.accessId}
                onChange={(id) => {
                  const access = markers.find(m => m.id === id)
                  if (!access) return
                  updateMarker(marker.id, {
                    ...stackOnAccess(access, markers, marker.id),
                    accessId: id,
                    route: access.code as MedRoute,
                  })
                }}
                options={accessOptions}
                placeholder="IV / IO"
              />
            </FieldRow>
          </>
        )}

        {isAirwayMarker(marker) && (
          <FieldRow label="Type">
            <input
              type="text"
              value={marker.detail}
              onChange={(e) => updateMarker(marker.id, { detail: e.target.value })}
              placeholder="e.g. 28Fr NPA, i-gel #4"
              className={textCx}
            />
          </FieldRow>
        )}

        {isO2Marker(marker) && (
          <FieldRow label="Method">
            <PickerInput
              value={marker.detail}
              onChange={(v) => updateMarker(marker.id, { detail: v })}
              options={O2_METHOD_OPTIONS}
              placeholder="Delivery"
            />
          </FieldRow>
        )}

        {/* Tourniquet + dressing reuse the SAME editors as the MARCH section
            overlay (TreatmentEditors.tsx). Location is off — the pin already
            owns this region. */}
        {linkedTQ && (
          <div className="space-y-1">
            <div className="px-1"><SectionHeader>Tourniquet</SectionHeader></div>
            <TourniquetEditor id={linkedTQ.id} showLocation={false} />
          </div>
        )}

        {linkedDressing && (
          <div className="space-y-1">
            <div className="px-1"><SectionHeader>Dressing</SectionHeader></div>
            <DressingEditor id={linkedDressing.id} showLocation={false} />
          </div>
        )}
      </div>

      {/* ── DATE / TIME ── */}
      <div className="mx-3 mb-2 mt-1">
        <div className="px-1 pb-1.5">
          <SectionHeader>Date / Time</SectionHeader>
        </div>
        <div className="flex gap-2">
          <div className="flex-1">
            <DatePickerInput
              value={marker.dateTime.slice(0, 10)}
              onChange={(date) => {
                const time = marker.dateTime.slice(11, 16) || '00:00'
                updateMarker(marker.id, { dateTime: `${date}T${time}` })
              }}
              placeholder="Date"
            />
          </div>
          <div className="flex-1">
            <TimePickerInput
              value={marker.dateTime.slice(11, 16) ? hhmmToMilitary(marker.dateTime.slice(11, 16)) : ''}
              onChange={(mil) => {
                const date = marker.dateTime.slice(0, 10) || toDateKey(new Date())
                updateMarker(marker.id, { dateTime: `${date}T${militaryToHHMM(mil)}` })
              }}
              placeholder="Time"
            />
          </div>
        </div>
      </div>

      {/* ── DESCRIPTION ── */}
      {marker.description && (
        <div className="mx-4 mb-2">
          <p className="text-[9pt] text-tertiary italic">{marker.description}</p>
        </div>
      )}
    </div>
  )
})
