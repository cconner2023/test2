import { memo } from 'react'
import { useTC3Store } from '../../stores/useTC3Store'
import { DatePickerInput, PickerInput, TextInput, TimePickerInput } from '@/Components/primitives/FormInputs'
import { INSET } from '@/Components/primitives/rowDensity'
import type { TC3Marker, MedRoute } from '../../Types/TC3Types'
import { getRegionLabel } from '../../Utilities/bodyRegionMap'
import { hhmmToMilitary, militaryToHHMM, toDateKey } from '../../Utilities/dates'
import { O2_METHODS, isAirwayMarker, isO2Marker, markerDetail, markerLabel, stackOnAccess } from '../../Utilities/tc3MarkerCatalog'
import { TourniquetEditor, DressingEditor, FlushSegmented } from './TreatmentEditors'

const ROUTE_OPTIONS: { value: MedRoute; label: string }[] =
  (['IV', 'IM', 'IO', 'PO', 'IN', 'PR', 'topical'] as MedRoute[]).map(r => ({ value: r, label: r }))

const EYE_SIDES: ('R' | 'L' | 'both')[] = ['R', 'L', 'both']

const O2_METHOD_OPTIONS = O2_METHODS.map(m => ({ value: m, label: m }))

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

  const accessOptions = markers
    .filter(m => m.kind === 'intervention')
    .map(m => ({
      value: m.id,
      label: [markerLabel(m), markerDetail(m), m.bodyRegion ? getRegionLabel(m.bodyRegion) : '']
        .filter(Boolean)
        .join(' · '),
    }))

  return (
    <div onClick={(e) => e.stopPropagation()}>
      {marker.kind === 'intervention' && (
        <TextInput
          value={marker.gauge}
          onChange={(v) => updateMarker(marker.id, { gauge: v })}
          placeholder="Gauge (e.g. 18g)"
        />
      )}

      {isEyeShield && (
        <FlushSegmented
          options={EYE_SIDES}
          value={marker.side || 'R'}
          onChange={(v) => updateMarker(marker.id, { side: v })}
        />
      )}

      {marker.kind === 'med' && (
        <div className="flex items-stretch border-b border-primary/6">
          <div className="flex-1 min-w-0">
            <TextInput
              value={marker.dose}
              onChange={(v) => updateMarker(marker.id, { dose: v })}
              placeholder="Dose (e.g. 50mg)"
            />
          </div>
          <div className="flex-1 min-w-0 border-l border-primary/6">
            <PickerInput
              value={marker.route}
              onChange={(v) => updateMarker(marker.id, { route: v as MedRoute })}
              options={ROUTE_OPTIONS}
              placeholder="Route"
            />
          </div>
        </div>
      )}

      {isProduct && (
        <div className="flex items-stretch border-b border-primary/6">
          <div className="flex-1 min-w-0">
            <TextInput
              value={marker.volume}
              onChange={(v) => updateMarker(marker.id, { volume: v })}
              placeholder="Volume (e.g. 1 unit)"
            />
          </div>
          <div className="flex-1 min-w-0 border-l border-primary/6">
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
              placeholder="Access (IV / IO)"
            />
          </div>
        </div>
      )}

      {(isProduct || (marker.kind === 'med' && (marker.route === 'IV' || marker.route === 'IO'))) && (
        <TextInput
          value={marker.rate ?? ''}
          onChange={(v) => updateMarker(marker.id, { rate: v })}
          placeholder={marker.kind === 'med' ? 'Rate (e.g. 1 mg/kg/hr)' : 'Rate (e.g. 125 mL/hr)'}
        />
      )}

      {isAirwayMarker(marker) && (
        <TextInput
          value={marker.detail}
          onChange={(v) => updateMarker(marker.id, { detail: v })}
          placeholder="Type (e.g. 28Fr NPA, i-gel #4)"
        />
      )}

      {isO2Marker(marker) && (
        <PickerInput
          value={marker.detail}
          onChange={(v) => updateMarker(marker.id, { detail: v })}
          options={O2_METHOD_OPTIONS}
          placeholder="Delivery method"
        />
      )}

      {linkedTQ && <TourniquetEditor id={linkedTQ.id} />}

      {linkedDressing && <DressingEditor id={linkedDressing.id} />}

      <div className="flex items-stretch border-b border-primary/6">
        <div className="flex-1 min-w-0">
          <DatePickerInput
            value={marker.dateTime.slice(0, 10)}
            onChange={(date) => {
              const time = marker.dateTime.slice(11, 16) || '00:00'
              updateMarker(marker.id, { dateTime: `${date}T${time}` })
            }}
            placeholder="Date"
          />
        </div>
        <div className="flex-1 min-w-0 border-l border-primary/6">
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

      {marker.description && (
        <p className={`${INSET} py-3 text-[10pt] text-tertiary border-b border-primary/6`}>{marker.description}</p>
      )}
    </div>
  )
})
