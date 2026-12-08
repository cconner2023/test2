import { useEffect, useCallback, useState } from 'react'
import { MapPin, Check, ChevronRight, ChevronLeft, RefreshCw, X, Plus } from 'lucide-react'
import { latLngToMgrs } from '../../lib/mgrsFormat'
import { SectionCard } from '@/Components/primitives/Section'
import { TextInput, TextArea, CounterInput } from '@/Components/primitives/FormInputs'
import { PaneSurface } from '@/Components/primitives/PaneCard'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { useIsMobile } from '../../Hooks/useIsMobile'
import type {
  MedevacRequest,
  MedevacMode,
  MedevacPrecedence,
  MedevacEquipment,
  MedevacNationality,
} from '../../Types/MedevacTypes'
import {
  emptyMedevacRequest,
  MEDEVAC_PRECEDENCE_LABELS,
  MEDEVAC_EQUIPMENT_LABELS,
  MEDEVAC_SECURITY_LABELS,
  MEDEVAC_MARKING_LABELS,
  MEDEVAC_NATIONALITY_LABELS,
  MEDEVAC_NBC_LABELS,
  SMOKE_COLORS,
  medevacPatientTotal,
  medevacNationalityTotal,
} from '../../Types/MedevacTypes'
import { ActionPill } from '@/Components/primitives/ActionPill'

interface MedevacFormProps {
  value?: MedevacRequest | null
  onChange: (req: MedevacRequest) => void
  showModeToggle?: boolean
}

const SMOKE_COLOR_HEX: Record<typeof SMOKE_COLORS[number], string> = {
  Violet: '#7B2D8E',
  Green:  '#00A651',
  Yellow: '#FFD300',
  Red:    '#ED1C24',
  Orange: '#F7941D',
  White:  '#FFFFFF',
}

const LINE_TITLES_BASE = [
  '',
  'Pickup Site',
  'Radio',
  'Patients by Precedence',
  'Special Equipment',
  'Patients by Type',
  '',
  'Method of Marking',
  'Patient Nationality',
  '',
]

export function getLineTitle(line: number, mode: 'wartime' | 'peacetime'): string {
  if (line === 6) return mode === 'wartime' ? 'Security at Pickup' : 'Wound / Injury Info'
  if (line === 9) return mode === 'wartime' ? 'NBC Contamination' : 'Terrain Description'
  return LINE_TITLES_BASE[line]
}

function lineSummary(line: number, req: MedevacRequest): { text: string; blank: boolean } {
  switch (line) {
    case 1:
      if (!req.l1) return { text: '—', blank: true }
      return { text: req.l1 + (req.l1d ? ` · ${req.l1d}` : ''), blank: false }
    case 2: {
      const parts = [req.l2f, req.l2c, req.l2s].filter(Boolean)
      return parts.length === 0
        ? { text: '—', blank: true }
        : { text: parts.join(' / '), blank: false }
    }
    case 3: {
      const total = medevacPatientTotal(req)
      if (total === 0) return { text: '—', blank: true }
      const s = (['A','B','C','D','E'] as MedevacPrecedence[])
        .filter(p => (req.l3[p] ?? 0) > 0)
        .map(p => `${req.l3[p]}${p}`).join(', ')
      return { text: `${total} · ${s}`, blank: false }
    }
    case 4:
      if (req.l4.length === 1 && req.l4[0] === 'A') return { text: 'None', blank: true }
      return { text: req.l4.join(', '), blank: false }
    case 5:
      if (req.l5l === 0 && req.l5a === 0) return { text: '—', blank: true }
      return {
        text: [req.l5l > 0 && `${req.l5l}L`, req.l5a > 0 && `${req.l5a}A`].filter(Boolean).join(' / '),
        blank: false,
      }
    case 6:
      if (req.mode === 'peacetime') {
        const w = req.l6wounds ?? []
        if (w.length === 0) return { text: '—', blank: true }
        const first = w[0].text
        return { text: w.length > 1 ? `${first} +${w.length - 1}` : first, blank: false }
      }
      return req.l6 === 'N'
        ? { text: 'No Enemy', blank: true }
        : { text: MEDEVAC_SECURITY_LABELS[req.l6], blank: false }
    case 7: {
      const label = MEDEVAC_MARKING_LABELS[req.l7]
      const extra = req.l7 === 'C' && req.l7c ? ` · ${req.l7c}`
        : req.l7 === 'E' && req.l7o ? ` · ${req.l7o}` : ''
      const blank = req.l7 === 'C' && !req.l7c
      return { text: label + extra, blank }
    }
    case 8: {
      const l8total = medevacNationalityTotal(req)
      if (l8total === 0) return { text: '—', blank: true }
      const s = (['A','B','C','D','E'] as MedevacNationality[])
        .filter(n => (req.l8[n] ?? 0) > 0)
        .map(n => `${req.l8[n]}${n}`).join(', ')
      return { text: s, blank: false }
    }
    case 9:
      if (req.mode === 'peacetime') {
        return req.l9p ? { text: req.l9p, blank: false } : { text: '—', blank: true }
      }
      return req.l9 === 'N'
        ? { text: 'None', blank: true }
        : { text: MEDEVAC_NBC_LABELS[req.l9], blank: false }
    default:
      return { text: '—', blank: true }
  }
}

export function MedevacForm({ value, onChange, showModeToggle = true }: MedevacFormProps) {
  const isMobile = useIsMobile()
  const req = value ?? emptyMedevacRequest()
  const update = (patch: Partial<MedevacRequest>) => onChange({ ...req, ...patch })

  return <MedevacFormInner req={req} update={update} isMobile={isMobile} onChange={onChange} showModeToggle={showModeToggle} />
}

function MedevacFormInner({
  req,
  update,
  isMobile,
  onChange,
  showModeToggle,
}: {
  req: MedevacRequest
  update: (patch: Partial<MedevacRequest>) => void
  isMobile: boolean
  onChange: (req: MedevacRequest) => void
  showModeToggle: boolean
}) {
  const [activeLine, setActiveLine] = useState<number | null>(null)

  const l3total = medevacPatientTotal(req)
  useEffect(() => {
    const patch: Partial<MedevacRequest> = {}

    if (l3total > 0 && req.l5l + req.l5a !== l3total) {
      const newL = Math.min(req.l5l, l3total)
      patch.l5l = newL
      patch.l5a = l3total - newL
    }

    if (l3total > 0 && medevacNationalityTotal(req) !== l3total) {
      const nonA = (['B','C','D','E'] as MedevacNationality[])
        .reduce((s, n) => s + (req.l8[n] ?? 0), 0)
      patch.l8 = { ...req.l8, A: Math.max(0, l3total - nonA) }
    }

    if (Object.keys(patch).length > 0) onChange({ ...req, ...patch })
  }, [l3total]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleRowTap = useCallback((line: number) => {
    setActiveLine(line)
  }, [])

  const closeAll = useCallback(() => {
    setActiveLine(null)
  }, [])

  const clearLine = useCallback((line: number) => {
    switch (line) {
      case 1: update({ l1: '', l1d: undefined }); break
      case 2: update({ l2f: '', l2c: '', l2s: undefined }); break
      case 3: update({ l3: {} }); break
      case 4: update({ l4: ['A'] }); break
      case 5: update({ l5l: 0, l5a: 0 }); break
      case 6: update(req.mode === 'peacetime' ? { l6wounds: [] } : { l6: 'N' }); break
      case 7: update({ l7: 'C', l7c: undefined, l7o: undefined }); break
      case 8: update({ l8: {} }); break
      case 9: update(req.mode === 'peacetime' ? { l9p: undefined } : { l9: 'N' }); break
    }
  }, [update])

  const rowCx = `w-full flex items-center gap-3 text-left border-b border-primary/6 last:border-0 transition-all active:scale-[0.98] hover:bg-themeblue2/5 ${
    isMobile ? 'px-4 py-3.5' : 'px-3 py-3'
  }`

  return (
    <div className="space-y-3">

      {showModeToggle && (
        <div className="flex items-center justify-end px-4">
          <ActionPill>
            {(['wartime', 'peacetime'] as MedevacMode[]).map(m => {
              const isActive = req.mode === m
              return (
                <button
                  key={m}
                  type="button"
                  aria-label={m === 'wartime' ? 'Wartime' : 'Peacetime'}
                  title={m === 'wartime' ? 'Wartime' : 'Peacetime'}
                  onClick={() => update({ mode: m })}
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition-all active:scale-95 text-[10pt] font-bold ${
                    isActive ? 'bg-themeblue2 text-white' : 'bg-themeblue2/8 text-primary'
                  }`}
                >
                  {m === 'wartime' ? 'W' : 'P'}
                </button>
              )
            })}
          </ActionPill>
        </div>
      )}

      <SectionCard>
        {([1,2,3,4,5,6,7,8,9] as const).map(line => {
          const { text, blank } = lineSummary(line, req)
          return (
            <button
              key={line}
              type="button"
              onClick={() => handleRowTap(line)}
              className={rowCx}
            >
              <div className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 bg-tertiary/10">
                <span className="text-[10pt] font-bold text-tertiary">{line}</span>
              </div>
              <div className="flex-1 min-w-0">
                <p className={`${isMobile ? 'text-sm' : 'text-[10pt]'} font-medium text-secondary`}>
                  {getLineTitle(line, req.mode)}
                </p>
              </div>
              <p className={`${isMobile ? 'text-sm' : 'text-[10pt]'} text-right max-w-[45%] truncate ${
                blank ? 'text-tertiary' : 'text-primary font-medium'
              }`}>
                {text}
              </p>
              <ChevronRight size={14} className="text-tertiary shrink-0" />
            </button>
          )
        })}
      </SectionCard>

      <PaneSurface
        isOpen={activeLine !== null}
        onClose={closeAll}
        title={activeLine !== null ? `L${activeLine} — ${getLineTitle(activeLine, req.mode)}` : ''}
        rightContent={activeLine !== null && !lineSummary(activeLine, req).blank ? (
          <HeaderPill>
            <PillButton icon={RefreshCw} label="Clear line" variant="danger" onClick={() => clearLine(activeLine)} />
          </HeaderPill>
        ) : undefined}
        actions={activeLine !== null ? (
          <>
            {activeLine > 1 && (
              <PillButton icon={ChevronLeft} label="Previous line" onClick={() => setActiveLine(a => (a ?? 1) > 1 ? (a ?? 1) - 1 : a)} />
            )}
            {activeLine < 9 && (
              <PillButton icon={ChevronRight} label="Next line" onClick={() => setActiveLine(a => (a ?? 9) < 9 ? (a ?? 9) + 1 : a)} />
            )}
            {!lineSummary(activeLine, req).blank && (
              <PillButton icon={Check} label="Accept" accent="success" onClick={closeAll} />
            )}
          </>
        ) : undefined}
      >
        {activeLine !== null ? (
          <LineEditor
            line={activeLine}
            req={req}
            update={update}
            isMobile={isMobile}
          />
        ) : null}
      </PaneSurface>
    </div>
  )
}

function WoundListEditor({ req, update }: {
  req: MedevacRequest
  update: (patch: Partial<MedevacRequest>) => void
  isMobile: boolean
}) {
  const [rows, setRows] = useState<string[]>(() => [
    ...(req.l6wounds ?? []).map(w => w.text),
    '',
  ])

  function syncUp(next: string[]) {
    setRows(next)
    update({ l6wounds: next.filter(Boolean).map(text => ({ id: crypto.randomUUID(), text })) })
  }

  function updateRow(idx: number, val: string) {
    const next = [...rows]
    next[idx] = val
    syncUp(next)
  }

  function addRow() {
    setRows(prev => [...prev, ''])
  }

  function removeRow(idx: number) {
    syncUp(rows.filter((_, i) => i !== idx))
  }

  return (
    <div className="space-y-1.5">
      {rows.map((val, idx) => (
        <div key={idx} className="flex items-center gap-1.5">
          <div className="flex-1 min-w-0">
            <TextInput
              value={val}
              onChange={v => updateRow(idx, v)}
              placeholder="Wound / injury"
            />
          </div>
          {idx === rows.length - 1 ? (
            <button
              type="button"
              onClick={addRow}
              className="shrink-0 w-8 h-8 flex items-center justify-center rounded-full bg-themeblue3 text-white active:scale-95 transition-all"
            >
              <Plus size={14} />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => removeRow(idx)}
              className="shrink-0 w-8 h-8 flex items-center justify-center rounded-full text-tertiary hover:bg-tertiary/10 active:scale-95 transition-all"
            >
              <X size={13} />
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

function rowClass(isMobile: boolean) {
  return `flex items-center justify-between border-b border-primary/6 last:border-0 ${
    isMobile ? 'px-4 py-3' : 'px-3 py-2.5'
  }`
}

function SelectRow({ code, label, selected, onSelect, danger, multi, isMobile }: {
  code: string; label: string; selected: boolean
  onSelect: () => void; danger?: boolean; multi?: boolean; isMobile: boolean
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`w-full text-left transition-all active:scale-[0.98] ${rowClass(isMobile)} ${
        selected ? (danger ? 'bg-themeredred/5' : 'bg-themeblue3/5') : ''
      }`}
    >
      <div>
        <span className="text-[9pt] font-bold text-tertiary mr-2">{code}</span>
        <span className={`${isMobile ? 'text-sm' : 'text-[10pt]'} ${
          selected
            ? danger ? 'text-themeredred font-medium' : 'text-primary font-medium'
            : 'text-secondary'
        }`}>{label}</span>
      </div>
      <div className="flex items-center gap-1.5">
        {multi && selected && <span className="text-[9pt] text-tertiary">✓</span>}
        {!multi && selected && <Check size={13} className={danger ? 'text-themeredred' : 'text-primary'} />}
      </div>
    </button>
  )
}

function CountRow({ code, label, val, onChg, max, isMobile }: {
  code?: string; label: string; val: number; onChg: (n: number) => void
  max?: number; isMobile: boolean
}) {
  return (
    <div className={rowClass(isMobile)}>
      <div className="min-w-0 pr-3">
        {code && <span className="text-[9pt] font-bold text-tertiary mr-2">{code}</span>}
        <span className={`text-secondary ${isMobile ? 'text-sm' : 'text-[10pt]'}`}>{label}</span>
      </div>
      <CounterInput value={val} onChange={onChg} max={max} ariaLabel={label} />
    </div>
  )
}

function InlineRow({ label, children, isMobile }: {
  label: string; children: React.ReactNode; isMobile: boolean
}) {
  return (
    <div className={rowClass(isMobile)}>
      <span className="text-[9pt] font-semibold text-tertiary uppercase tracking-widest w-20 shrink-0">{label}</span>
      {children}
    </div>
  )
}

export function LineEditor({
  line, req, update, isMobile, onL3Grow,
}: {
  line: number
  req: MedevacRequest
  update: (patch: Partial<MedevacRequest>) => void
  isMobile: boolean
  onL3Grow?: (delta: number) => void
}) {
  const [locating, setLocating] = useState(false)

  function handleLocate() {
    if (!('geolocation' in navigator)) return
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const mgrs = latLngToMgrs(coords.latitude, coords.longitude, 5)
        if (mgrs) update({ l1: mgrs })
        setLocating(false)
      },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 10_000 },
    )
  }

  const inputCx = `w-full rounded-full border border-themeblue3/10 bg-transparent text-primary placeholder:text-tertiary focus:border-themeblue1/30 focus:outline-none transition-all duration-200 text-base md:text-[10pt] ${
    isMobile ? 'py-2.5 px-4' : 'py-2 px-3'
  }`
  const fieldCx = 'flex-1 bg-transparent text-primary placeholder:text-tertiary focus:outline-none text-base md:text-[10pt]'
  const rightFieldCx = `text-right ${fieldCx}`

  const rowCx = rowClass(isMobile)

  const l3total = medevacPatientTotal(req)

  switch (line) {
    case 1:
      return (
        <div>
          <div className={rowCx}>
            <TextInput
              bare
              value={req.l1}
              onChange={v => update({ l1: v.toUpperCase() })}
              placeholder="MGRS grid"
              ariaLabel="MGRS grid"
              inputClassName="flex-1 bg-transparent font-mono tracking-wider text-primary placeholder:text-tertiary focus:outline-none text-base md:text-[10pt]"
            />
            <button
              type="button"
              title="Use current location"
              onClick={handleLocate}
              disabled={locating}
              className="w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-tertiary active:scale-95 transition-all hover:text-primary disabled:opacity-40"
            >
              {locating
                ? <MapPin size={15} className="animate-pulse" />
                : <MapPin size={15} />
              }
            </button>
          </div>
          <div className={rowCx}>
            <TextInput
              bare
              value={req.l1d ?? ''}
              onChange={v => update({ l1d: v })}
              placeholder="Description (optional)"
              ariaLabel="Pickup site description"
              inputClassName={fieldCx}
            />
          </div>
        </div>
      )

    case 2:
      return (
        <div>
          <InlineRow isMobile={isMobile} label="Freq">
            <TextInput
              bare
              value={req.l2f}
              onChange={v => update({ l2f: v })}
              placeholder="46.50"
              ariaLabel="Frequency"
              inputClassName={rightFieldCx}
            />
          </InlineRow>
          <InlineRow isMobile={isMobile} label="Call Sign">
            <TextInput
              bare
              value={req.l2c}
              onChange={v => update({ l2c: v.toUpperCase() })}
              placeholder="DUSTOFF 6"
              ariaLabel="Call sign"
              inputClassName={rightFieldCx}
            />
          </InlineRow>
          <InlineRow isMobile={isMobile} label="Suffix">
            <TextInput
              bare
              value={req.l2s ?? ''}
              onChange={v => update({ l2s: v.toUpperCase() })}
              placeholder="Alpha"
              ariaLabel="Call sign suffix"
              inputClassName={rightFieldCx}
            />
          </InlineRow>
        </div>
      )

    case 3:
      return (
        <div>
          {(['A','B','C','D','E'] as MedevacPrecedence[]).map(p => (
            <CountRow
              isMobile={isMobile}
              key={p}
              code={p}
              label={MEDEVAC_PRECEDENCE_LABELS[p]}
              val={req.l3[p] ?? 0}
              onChg={n => {
                const nextL3 = { ...req.l3, [p]: n || undefined }
                update({ l3: nextL3 })
                if (onL3Grow) {
                  const after = (['A','B','C','D','E'] as MedevacPrecedence[])
                    .reduce((s, k) => s + (nextL3[k] ?? 0), 0)
                  if (after > l3total) onL3Grow(after - l3total)
                }
              }}
            />
          ))}
        </div>
      )

    case 4:
      return (
        <div>
          {(['A','B','C','D'] as MedevacEquipment[]).map(eq => (
            <SelectRow
              isMobile={isMobile}
              key={eq}
              code={eq}
              label={MEDEVAC_EQUIPMENT_LABELS[eq]}
              selected={req.l4.includes(eq)}
              multi={eq !== 'A'}
              onSelect={() => {
                if (eq === 'A') { update({ l4: ['A'] }); return }
                const cur = req.l4.filter(e => e !== 'A')
                const next = cur.includes(eq) ? cur.filter(e => e !== eq) : [...cur, eq]
                update({ l4: next.length === 0 ? ['A'] : next })
              }}
            />
          ))}
        </div>
      )

    case 5:
      return (
        <div>
          <CountRow
            isMobile={isMobile}
            code="L" label="Litter" val={req.l5l} max={l3total}
            onChg={n => {
              const newL = Math.min(n, l3total)
              update({ l5l: newL, l5a: Math.max(0, l3total - newL) })
            }}
          />
          <CountRow
            isMobile={isMobile}
            code="A" label="Ambulatory" val={req.l5a} max={l3total}
            onChg={n => {
              const newA = Math.min(n, l3total)
              update({ l5l: Math.max(0, l3total - newA), l5a: newA })
            }}
          />
        </div>
      )

    case 6:
      if (req.mode === 'peacetime') {
        return (
          <div className={isMobile ? 'px-4 py-3' : 'px-3 py-2.5'}>
            <WoundListEditor req={req} update={update} isMobile={isMobile} />
          </div>
        )
      }
      return (
        <div>
          {(['N','P','E','X'] as const).map(s => (
            <SelectRow
              isMobile={isMobile}
              key={s}
              code={s}
              label={MEDEVAC_SECURITY_LABELS[s]}
              selected={req.l6 === s}
              danger={s === 'E' || s === 'X'}
              onSelect={() => update({ l6: s })}
            />
          ))}
        </div>
      )

    case 7:
      return (
        <div>
          {(['A','B','C','D','E'] as const).map(m => (
            <SelectRow
              isMobile={isMobile}
              key={m}
              code={m}
              label={MEDEVAC_MARKING_LABELS[m]}
              selected={req.l7 === m}
              onSelect={() => update({ l7: m, l7c: undefined, l7o: undefined })}
            />
          ))}
          {req.l7 === 'C' && (
            <div className="flex justify-center px-4 py-3">
              <ActionPill>
                {SMOKE_COLORS.map(color => {
                  const isActive = req.l7c === color
                  const isWhite = color === 'White'
                  return (
                    <button
                      key={color}
                      type="button"
                      aria-label={color}
                      title={color}
                      onClick={() => update({ l7c: color })}
                      style={{ backgroundColor: SMOKE_COLOR_HEX[color] }}
                      className={`w-9 h-9 rounded-full flex items-center justify-center transition-all active:scale-95 ${
                        isWhite ? 'border border-tertiary/20' : ''
                      } ${
                        isActive ? 'ring-2 ring-themeblue2 ring-offset-2 ring-offset-themewhite' : ''
                      }`}
                    />
                  )
                })}
              </ActionPill>
            </div>
          )}
          {req.l7 === 'E' && (
            <div className="px-4 py-3">
              <TextInput
                bare
                value={req.l7o ?? ''}
                onChange={v => update({ l7o: v })}
                placeholder="Describe marking method"
                ariaLabel="Marking method"
                inputClassName={inputCx}
              />
            </div>
          )}
        </div>
      )

    case 8:
      return (
        <div>
          {(['A','B','C','D','E'] as MedevacNationality[]).map(nat => (
            <CountRow
              isMobile={isMobile}
              key={nat}
              code={nat}
              label={MEDEVAC_NATIONALITY_LABELS[nat]}
              val={req.l8[nat] ?? 0}
              max={l3total}
              onChg={n => {
                const capped = Math.min(n, l3total)
                if (nat === 'A') {
                  update({ l8: { ...req.l8, A: capped || undefined } })
                } else {
                  const otherNonA = (['B','C','D','E'] as MedevacNationality[])
                    .filter(k => k !== nat)
                    .reduce((s, k) => s + (req.l8[k] ?? 0), 0)
                  const newA = Math.max(0, l3total - capped - otherNonA)
                  update({ l8: { ...req.l8, [nat]: capped || undefined, A: newA || undefined } })
                }
              }}
            />
          ))}
        </div>
      )

    case 9:
      if (req.mode === 'peacetime') {
        return (
          <div className="px-4 py-3">
            <TextArea
              bare
              value={req.l9p ?? ''}
              onChange={v => update({ l9p: v })}
              placeholder="Detailed terrain feature description at pickup site"
              rows={4}
              inputClassName={`w-full rounded-xl border border-themeblue3/10 bg-transparent text-primary placeholder:text-tertiary focus:border-themeblue1/30 focus:outline-none transition-all duration-200 resize-none px-3 py-2 text-base md:text-[10pt]`}
            />
          </div>
        )
      }
      return (
        <div>
          {(['N','B','C','R'] as const).map(n => (
            <SelectRow
              isMobile={isMobile}
              key={n}
              code={n}
              label={MEDEVAC_NBC_LABELS[n]}
              selected={req.l9 === n}
              danger={n !== 'N'}
              onSelect={() => update({ l9: n })}
            />
          ))}
        </div>
      )

    default:
      return null
  }
}
