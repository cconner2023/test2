import { memo, useState, useCallback } from 'react'
import { Plus, Check, RotateCcw, User, ChevronRight } from 'lucide-react'
import { useTC3Store } from '../../stores/useTC3Store'
import { TC3EditorSurface } from './TC3EditorSurface'
import { TextInput, DatePickerInput, TimePickerInput } from '@/Components/primitives/FormInputs'
import { Chip, ChipBar } from '@/Components/primitives/Chip'
import { EmptyState } from '@/Components/primitives/EmptyState'
import type { EvacPriority, BloodType, TriageCategory } from '../../Types/TC3Types'
import { militaryToHHMM, hhmmToMilitary, toDateKey, toLocalISOString } from '../../Utilities/dates'
import { TRIAGE_CATEGORIES, EVAC_PRECEDENCES, triageDefaultEvac, triageCode, evacCode } from '../../Utilities/tc3Triage'

const TRIAGE_CHIP_COLOR: Record<string, string> = {
  Immediate: 'bg-themeredred',
  Delayed: 'bg-amber-500',
  Minor: 'bg-themegreen',
  Expectant: 'bg-themeblue3',
}

const EVAC_CHIP_COLOR: Record<string, string> = {
  Urgent: 'bg-themeredred',
  Priority: 'bg-amber-500',
  Routine: 'bg-themegreen',
  Convenience: 'bg-themeblue3',
}

const SEX_OPTIONS = [
  { value: 'M' as const, label: 'M' },
  { value: 'F' as const, label: 'F' },
]

const BLOOD_TYPE_OPTIONS: BloodType[] = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unk']

const EMPTY_CASUALTY = {
  battleRosterNo: '', lastName: '', firstName: '',
  unit: '', sex: 'M' as '' | 'M' | 'F', bloodType: 'A+' as BloodType, service: '', allergies: '',
  dateTimeOfInjury: '', dateTimeOfTreatment: '',
}

// Card presents once ANY user-entered field is set (sex/bloodType are excluded —
// they default to M / A+ and would otherwise force the card to always show). DTG
// auto-populates on open, so accepting a fresh card surfaces it even before a name
// is typed — the medic can fill the blanks later.
function hasData(c: typeof EMPTY_CASUALTY) {
  return !!(
    c.lastName || c.firstName || c.battleRosterNo ||
    c.unit || c.service || c.allergies ||
    c.dateTimeOfInjury || c.dateTimeOfTreatment
  )
}

function nowLocalISO() {
  return toLocalISOString(new Date())
}

function formatDT(iso: string) {
  if (!iso) return ''
  try {
    const d = new Date(iso)
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' }) + ' ' +
      d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })
  } catch { return iso }
}

export const CasualtyInfoForm = memo(function CasualtyInfoForm() {
  const casualty = useTC3Store((s) => s.card.casualty)
  const updateCasualty = useTC3Store((s) => s.updateCasualty)
  const evacuation = useTC3Store((s) => s.card.evacuation)
  const updateEvacuation = useTC3Store((s) => s.updateEvacuation)
  const triage = useTC3Store((s) => s.card.triage)
  const setTriage = useTC3Store((s) => s.setTriage)

  const [popoverVisible, setPopoverVisible] = useState(false)

  const [draft, setDraft] = useState({ ...EMPTY_CASUALTY })
  const [draftEvac, setDraftEvac] = useState<EvacPriority>('Urgent')
  const [draftTriage, setDraftTriage] = useState<TriageCategory>('Immediate')

  const openPopover = useCallback(() => {
    const { battleRosterNo, lastName, firstName, unit, sex, bloodType, service, allergies, dateTimeOfInjury, dateTimeOfTreatment } = casualty
    const now = nowLocalISO()
    setDraft({
      battleRosterNo, lastName, firstName, unit, sex, bloodType, service, allergies,
      dateTimeOfInjury: dateTimeOfInjury || now,
      dateTimeOfTreatment: dateTimeOfTreatment || now,
    })
    setDraftEvac(evacuation.priority)
    setDraftTriage(triage)
    setPopoverVisible(true)
  }, [casualty, evacuation.priority, triage])

  const handleAccept = useCallback(() => {
    updateCasualty(draft)
    setTriage(draftTriage)
    updateEvacuation({ priority: draftEvac })
  }, [draft, draftEvac, draftTriage, updateCasualty, updateEvacuation, setTriage])

  const handleReset = useCallback(() => {
    setDraft({ ...EMPTY_CASUALTY })
    setDraftEvac('Urgent')
    setDraftTriage('Immediate')
    updateCasualty(EMPTY_CASUALTY)
    setTriage('Immediate')
  }, [updateCasualty, setTriage])

  const pickTriage = useCallback((value: TriageCategory) => {
    setDraftTriage(value)
    if (value) setDraftEvac(triageDefaultEvac(value))
  }, [])

  const updateDraft = useCallback((fields: Partial<typeof draft>) => {
    setDraft(prev => ({ ...prev, ...fields }))
  }, [])

  const populated = hasData(casualty)

  return (
    <div>
      {/* ── Section header ── */}
      <div className="mb-2">
        <p className="text-[9pt] font-semibold text-primary uppercase tracking-wider">
          Casualty Information
        </p>
      </div>

      {/* ── Section card ── */}
      {populated ? (
        <button
          type="button"
          onClick={() => openPopover()}
          className="w-full rounded-2xl bg-themewhite2 overflow-hidden text-left active:scale-95 transition-all hover:bg-themeblue2/5"
        >
          <div className="flex items-center gap-3 px-4 py-3">
            {triage === 'Expectant' ? (
              <div className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 bg-themeblue3">
                <span className="text-[14pt] font-medium text-white">E</span>
              </div>
            ) : triage || evacuation.priority ? (
              <div className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 bg-tertiary/10">
                <span className="text-[14pt] font-medium text-tertiary">
                  {triageCode(triage) || evacCode(evacuation.priority)}
                </span>
              </div>
            ) : (
              <div className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 bg-tertiary/10">
                <User size={18} className="text-tertiary" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="flex-1 min-w-0 text-sm font-medium text-primary truncate">
                  {[casualty.lastName, casualty.firstName].filter(Boolean).join(', ') || '—'}
                </p>
                <ChevronRight size={16} className="text-tertiary shrink-0" />
              </div>
              <p className="text-[9pt] text-secondary truncate mt-0.5">
                {[
                  casualty.battleRosterNo?.toUpperCase(),
                  casualty.sex,
                  casualty.service,
                  casualty.unit,
                  casualty.allergies && `Allergies: ${casualty.allergies}`,
                  casualty.dateTimeOfInjury && `Inj ${formatDT(casualty.dateTimeOfInjury)}`,
                  casualty.dateTimeOfTreatment && `Tx ${formatDT(casualty.dateTimeOfTreatment)}`,
                ].filter(Boolean).join(' · ')}
              </p>
            </div>
          </div>
        </button>
      ) : (
        <EmptyState
          title="No casualty details"
          action={{
            icon: Plus,
            label: 'Add casualty details',
            onClick: () => openPopover(),
          }}
        />
      )}

      {/* ── Edit popover ── */}
      <TC3EditorSurface
        isOpen={popoverVisible}
        onClose={() => setPopoverVisible(false)}
        title="Casualty Info"
        preview={
          <div>
            <div className="px-4 py-3 border-b border-primary/6">
              <span className="text-[9pt] font-semibold text-tertiary uppercase tracking-widest">Triage</span>
              <ChipBar className="mt-1.5">
                {TRIAGE_CATEGORIES.map((opt) => (
                  <Chip
                    key={opt.value}
                    active={draftTriage === opt.value}
                    activeClass={TRIAGE_CHIP_COLOR[opt.value]}
                    title={`Triage: ${opt.label}`}
                    onClick={() => pickTriage(draftTriage === opt.value ? '' : opt.value)}
                  >
                    {opt.code}
                  </Chip>
                ))}
              </ChipBar>
            </div>

            <div className="px-4 py-3 border-b border-primary/6">
              <span className="text-[9pt] font-semibold text-tertiary uppercase tracking-widest">Evac</span>
              <ChipBar className="mt-1.5">
                {EVAC_PRECEDENCES.map((opt) => (
                  <Chip
                    key={opt.value}
                    active={draftEvac === opt.value}
                    activeClass={EVAC_CHIP_COLOR[opt.value]}
                    title={`Evac: ${opt.label}`}
                    onClick={() => setDraftEvac(draftEvac === opt.value ? '' : opt.value)}
                  >
                    {opt.code}
                  </Chip>
                ))}
              </ChipBar>
            </div>

            {/* Name */}
            <div className="flex items-stretch border-b border-primary/6">
              <div className="flex-1 min-w-0">
                <TextInput
                  value={draft.lastName}
                  onChange={(v) => updateDraft({ lastName: v })}
                  placeholder="Last name"
                />
              </div>
              <div className="flex-1 min-w-0 border-l border-primary/6">
                <TextInput
                  value={draft.firstName}
                  onChange={(v) => updateDraft({ firstName: v })}
                  placeholder="First name"
                />
              </div>
            </div>

            {/* Battle Roster */}
            <TextInput
              value={draft.battleRosterNo}
              onChange={(v) => updateDraft({ battleRosterNo: v })}
              placeholder="Battle roster no."
            />

            {/* Sex */}
            <div className="px-4 py-3 border-b border-primary/6">
              <span className="text-[9pt] font-semibold text-tertiary uppercase tracking-widest">Sex</span>
              <ChipBar className="mt-1.5">
                {SEX_OPTIONS.map((opt) => (
                  <Chip
                    key={opt.value}
                    active={draft.sex === opt.value}
                    title={`Sex: ${opt.label}`}
                    onClick={() => updateDraft({ sex: draft.sex === opt.value ? '' : opt.value })}
                  >
                    {opt.label}
                  </Chip>
                ))}
              </ChipBar>
            </div>

            {/* Blood Type */}
            <div className="px-4 py-3 border-b border-primary/6">
              <span className="text-[9pt] font-semibold text-tertiary uppercase tracking-widest">Blood Type</span>
              <ChipBar className="mt-1.5">
                {BLOOD_TYPE_OPTIONS.map((bt) => (
                  <Chip
                    key={bt}
                    active={draft.bloodType === bt}
                    title={`Blood type: ${bt}`}
                    onClick={() => updateDraft({ bloodType: draft.bloodType === bt ? '' : bt })}
                  >
                    {bt}
                  </Chip>
                ))}
              </ChipBar>
            </div>

            {/* Unit + Service */}
            <div className="flex items-stretch border-b border-primary/6">
              <div className="flex-1 min-w-0">
                <TextInput
                  value={draft.unit}
                  onChange={(v) => updateDraft({ unit: v })}
                  placeholder="Unit designation"
                />
              </div>
              <div className="flex-1 min-w-0 border-l border-primary/6">
                <TextInput
                  value={draft.service}
                  onChange={(v) => updateDraft({ service: v })}
                  placeholder="Branch"
                />
              </div>
            </div>

            {/* Allergies */}
            <TextInput
              value={draft.allergies}
              onChange={(v) => updateDraft({ allergies: v })}
              placeholder="Allergies (NKDA if none)"
            />

            {/* DTG Injury */}
            <div className="flex items-stretch border-b border-primary/6">
              <div className="flex-1 min-w-0">
                <DatePickerInput
                  value={draft.dateTimeOfInjury.slice(0, 10)}
                  onChange={(date) => {
                    const time = draft.dateTimeOfInjury.slice(11) || '08:00'
                    updateDraft({ dateTimeOfInjury: `${date}T${time}` })
                  }}
                  placeholder="Injury date"
                />
              </div>
              <div className="flex-1 min-w-0 border-l border-primary/6">
                <TimePickerInput
                  value={draft.dateTimeOfInjury.slice(11) ? hhmmToMilitary(draft.dateTimeOfInjury.slice(11)) : ''}
                  onChange={(mil) => {
                    const date = draft.dateTimeOfInjury.slice(0, 10) || toDateKey(new Date())
                    updateDraft({ dateTimeOfInjury: `${date}T${militaryToHHMM(mil)}` })
                  }}
                  placeholder="Injury time"
                />
              </div>
            </div>

            {/* DTG Treatment */}
            <div className="flex items-stretch">
              <div className="flex-1 min-w-0">
                <DatePickerInput
                  value={draft.dateTimeOfTreatment.slice(0, 10)}
                  onChange={(date) => {
                    const time = draft.dateTimeOfTreatment.slice(11) || '08:00'
                    updateDraft({ dateTimeOfTreatment: `${date}T${time}` })
                  }}
                  placeholder="Treatment date"
                />
              </div>
              <div className="flex-1 min-w-0 border-l border-primary/6">
                <TimePickerInput
                  value={draft.dateTimeOfTreatment.slice(11) ? hhmmToMilitary(draft.dateTimeOfTreatment.slice(11)) : ''}
                  onChange={(mil) => {
                    const date = draft.dateTimeOfTreatment.slice(0, 10) || toDateKey(new Date())
                    updateDraft({ dateTimeOfTreatment: `${date}T${militaryToHHMM(mil)}` })
                  }}
                  placeholder="Treatment time"
                />
              </div>
            </div>
          </div>
        }
        actions={[
          {
            key: 'reset',
            label: 'Reset',
            icon: RotateCcw,
            onAction: handleReset,
            variant: 'danger',
          },
        ]}
        saveAction={{ icon: Check, label: 'Accept', onAction: () => { handleAccept(); setPopoverVisible(false); } }}
      />
    </div>
  )
})
