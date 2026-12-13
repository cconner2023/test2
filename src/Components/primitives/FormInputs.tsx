import { useState, useRef, useEffect, useCallback, useContext, useSyncExternalStore, Fragment, type ReactNode } from 'react'
import { ArrowUpDown, CalendarDays, Eye, EyeOff, ChevronDown, Check, ChevronLeft, ChevronRight, Keyboard, Minus, Plus } from 'lucide-react'
import { PaneSurface } from '@/Components/primitives/PaneCard'
import { AnchoredMenu, PopoverHeader } from '@/Components/primitives/AnchoredMenu'
import type { ContextMenuItem, SearchLevelSpec } from '@/Components/primitives/ContextMenu'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { FooterPill } from '@/Components/primitives/FooterPill'
import { useIsMobile } from '@/Hooks/useIsMobile'
import { useRowDensity, INSET, INSET_L } from '@/Components/primitives/rowDensity'
import { StackNavContext } from '@/Components/stackNav'

export const TimeInput = ({
  value,
  onChange,
  label,
}: {
  value: string
  onChange: (val: string) => void
  label?: string
}) => {
  const isMobile = useIsMobile()
  const [draft, setDraft] = useState('')

  const commit = () => {
    const digits = draft.replace(/\D/g, '').slice(0, 4)
    if (digits.length === 0) return
    const padded = digits.padStart(4, '0')
    let hh = parseInt(padded.slice(0, 2), 10)
    let mm = parseInt(padded.slice(2), 10)
    if (hh > 23) hh = 23
    if (mm > 59) mm = 59
    const norm = `${String(hh).padStart(2, '0')}${String(mm).padStart(2, '0')}`
    setDraft('')
    onChange(norm)
  }

  return (
    <div className={`flex items-center justify-between border-b border-primary/6 last:border-0 ${isMobile ? 'px-4 py-3' : 'px-3 py-2.5'}`}>
      {label && (
        <span className="text-[9pt] font-semibold text-tertiary uppercase tracking-widest w-20 shrink-0">{label}</span>
      )}
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        value={draft}
        onChange={(e) => setDraft(e.target.value.replace(/\D/g, '').slice(0, 4))}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit() } }}
        placeholder={value || 'HHMM'}
        maxLength={4}
        className={`flex-1 text-right bg-transparent text-primary placeholder:text-tertiary focus:outline-none font-mono tracking-wider tabular-nums ${isMobile ? 'text-base' : 'text-xs'}`}
      />
    </div>
  )
}

export const TextInput = ({
  label,
  value,
  onChange,
  onBlur,
  placeholder,
  maxLength,
  required = false,
  type = 'text',
  inputMode,
  currentValue,
  hint,
  autoComplete,
  name,
  bare = false,
  inputRef,
  onKeyDown,
  inputClassName,
  ariaLabel,
  autoFocus,
  disabled = false,
}: {
  label?: string
  value: string
  onChange: (val: string) => void
  onBlur?: () => void
  placeholder?: string
  maxLength?: number
  required?: boolean
  type?: string
  inputMode?: 'none' | 'text' | 'tel' | 'url' | 'email' | 'numeric' | 'decimal' | 'search'
  currentValue?: string | null
  hint?: string | null
  autoComplete?: string
  name?: string
  bare?: boolean
  inputRef?: React.Ref<HTMLInputElement>
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void
  inputClassName?: string
  ariaLabel?: string
  autoFocus?: boolean
  disabled?: boolean
}) => {
  const input = (
    <input
      ref={inputRef}
      type={type}
      inputMode={inputMode}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
      autoFocus={autoFocus}
      disabled={disabled}
      autoComplete={autoComplete}
      name={name}
      placeholder={placeholder ?? label}
      maxLength={maxLength}
      required={required}
      aria-label={ariaLabel}
      className={inputClassName ? `${inputClassName} max-md:text-base!` : `w-full bg-transparent ${INSET} py-3 text-base md:text-sm text-primary placeholder:text-tertiary focus:outline-none`}
    />
  )

  if (bare) return input

  return (
    <label className="block border-b border-primary/6 last:border-b-0">
      {currentValue && (
        <div className={`${INSET} pt-2 text-[10pt] text-tertiary`}>
          Current: <span className="font-medium">{currentValue}</span>
        </div>
      )}
      {input}
      {hint && (
        <span className={`block ${INSET} pb-2 text-[10pt] text-themeredred`}>{hint}</span>
      )}
    </label>
  )
}

export const CounterInput = ({
  value,
  onChange,
  min = 0,
  max,
  showMax,
  ariaLabel,
}: {
  value: number
  onChange: (val: number) => void
  min?: number
  max?: number
  showMax?: boolean
  ariaLabel?: string
}) => {
  const withMax = showMax ?? max !== undefined
  const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(min, n))
  const name = ariaLabel ? `${ariaLabel} quantity` : 'quantity'
  const btnCx = 'w-8 h-8 rounded-full flex items-center justify-center border border-tertiary/30 text-tertiary active:scale-90 transition-all disabled:opacity-30'
  const [draft, setDraft] = useState<string | null>(null)

  return (
    <span className="flex items-center gap-1.5 shrink-0">
      <button
        type="button"
        onClick={() => { setDraft(null); onChange(clamp(value - 1)) }}
        disabled={value <= min}
        aria-label={`Decrease ${name}`}
        className={btnCx}
      >
        <Minus size={15} />
      </button>
      {max === undefined ? (
        <input
          type="text"
          inputMode="numeric"
          aria-label={name}
          value={draft ?? String(value)}
          onChange={e => {
            const raw = e.target.value.replace(/[^0-9]/g, '')
            setDraft(raw)
            onChange(raw === '' ? min : clamp(Number.parseInt(raw, 10)))
          }}
          onFocus={e => e.currentTarget.select()}
          onBlur={() => setDraft(null)}
          className="w-10 bg-themewhite2 rounded-lg px-1 py-1 text-base md:text-sm text-primary tabular-nums text-center focus:outline-none"
        />
      ) : (
        <span
          role="status"
          aria-label={name}
          className={`text-sm text-primary tabular-nums text-center ${withMax ? 'w-12' : 'w-8'}`}
        >
          {withMax ? `${value} / ${max}` : value}
        </span>
      )}
      <button
        type="button"
        onClick={() => { setDraft(null); onChange(clamp(value + 1)) }}
        disabled={max !== undefined && value >= max}
        aria-label={`Increase ${name}`}
        className={btnCx}
      >
        <Plus size={15} />
      </button>
    </span>
  )
}

export const TextArea = ({
  label,
  value,
  onChange,
  onBlur,
  placeholder,
  maxLength,
  required = false,
  rows,
  hint,
  bare = false,
  inputRef,
  onKeyDown,
  inputClassName,
  ariaLabel,
  autoFocus,
  autoGrow = false,
}: {
  label?: string
  value: string
  onChange: (val: string) => void
  onBlur?: () => void
  placeholder?: string
  maxLength?: number
  required?: boolean
  rows?: number
  hint?: string | null
  bare?: boolean
  inputRef?: React.Ref<HTMLTextAreaElement>
  onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void
  inputClassName?: string
  ariaLabel?: string
  autoFocus?: boolean
  autoGrow?: boolean
}) => {
  const innerRef = useRef<HTMLTextAreaElement | null>(null)

  const setRefs = useCallback((el: HTMLTextAreaElement | null) => {
    innerRef.current = el
    if (typeof inputRef === 'function') inputRef(el)
    else if (inputRef) (inputRef as React.MutableRefObject<HTMLTextAreaElement | null>).current = el
  }, [inputRef])

  useEffect(() => {
    if (!autoGrow) return
    const el = innerRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [value, autoGrow])

  const textarea = (
    <textarea
      ref={setRefs}
      rows={rows}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
      autoFocus={autoFocus}
      placeholder={placeholder ?? label}
      maxLength={maxLength}
      required={required}
      aria-label={ariaLabel}
      className={`${inputClassName ? `${inputClassName} max-md:text-base!` : `w-full bg-transparent ${INSET} py-3 text-base md:text-sm text-primary placeholder:text-tertiary focus:outline-none resize-none leading-6`}${autoGrow ? ' overflow-hidden!' : ''}`}
    />
  )

  if (bare) return textarea

  return (
    <label className="block border-b border-primary/6 last:border-b-0">
      {textarea}
      {hint && (
        <span className={`block ${INSET} pb-2 text-[10pt] text-themeredred`}>{hint}</span>
      )}
    </label>
  )
}

type PickerOption = string | {
  value: string
  label: string
  sublabel?: ReactNode
  eyebrow?: ReactNode
  hint?: string
  group?: string
  keywords?: string
}

function getOptionValue(opt: PickerOption): string {
  return typeof opt === 'string' ? opt : opt.value
}

function getOptionLabel(opt: PickerOption): string {
  return typeof opt === 'string' ? opt : opt.label
}

function getOptionHaystack(opt: PickerOption): string {
  return typeof opt === 'string' ? opt : `${opt.label} ${opt.keywords ?? ''}`
}

function getOptionGroup(opt?: PickerOption): string | undefined {
  return opt && typeof opt !== 'string' ? opt.group : undefined
}

function getOptionHint(opt?: PickerOption): string | undefined {
  return opt && typeof opt !== 'string' ? opt.hint : undefined
}

const PickerRows = ({ options, isSelected, onSelect, ariaLabel, multi, leading, emptyText, onClear }: {
  options: readonly PickerOption[]
  isSelected: (val: string) => boolean
  onSelect: (opt: PickerOption) => void
  ariaLabel?: string
  multi?: boolean
  leading?: ReactNode
  emptyText?: string
  onClear?: () => void
}) => (
  <div className="max-h-60 overflow-y-auto">
    {leading}
    {onClear && (
      <button
        type="button"
        onClick={onClear}
        className={`w-full text-left ${INSET} py-2.5 text-[10pt] text-tertiary border-b border-primary/6 hover:bg-primary/5 active:bg-primary/10 transition-colors`}
      >
        Clear selection
      </button>
    )}
    {options.length === 0 && emptyText ? (
      <p className={`${INSET} py-3 text-sm text-tertiary`}>{emptyText}</p>
    ) : (
      <div className="py-1" role="listbox" aria-label={ariaLabel} aria-multiselectable={multi || undefined}>
        {options.map((opt, i) => {
          const optVal = getOptionValue(opt)
          const optLbl = getOptionLabel(opt)
          const selected = isSelected(optVal)
          const parts = typeof opt === 'string' ? null : opt
          const group = parts?.group
          const newGroup = !!group && group !== getOptionGroup(options[i - 1])
          return (
            <Fragment key={optVal}>
              {newGroup && (
                <div className={`${INSET} pt-2 pb-1 text-[8pt] uppercase tracking-widest text-tertiary`}>{group}</div>
              )}
              <button
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => onSelect(opt)}
                className={`w-full text-left ${INSET} py-2 text-sm hover:bg-primary/5 active:bg-primary/10 transition-colors flex items-center justify-between gap-2 ${
                  selected ? 'text-themeblue2 font-medium' : 'text-primary'
                }`}
              >
                <span className="flex-1 min-w-0">
                  {parts?.eyebrow && <span className="block text-[8pt] text-tertiary/70 mb-0.5">{parts.eyebrow}</span>}
                  <span className="block truncate">{optLbl}</span>
                  {parts?.sublabel && <span className="block text-[9pt] text-tertiary mt-0.5">{parts.sublabel}</span>}
                </span>
                {selected && <Check size={16} className="shrink-0 text-themeblue2" />}
              </button>
            </Fragment>
          )
        })}
      </div>
    )}
  </div>
)

const SearchablePickerList = ({ options, value, onSelect, placeholder, onClear }: {
  options: readonly PickerOption[]
  value: string
  onSelect: (opt: PickerOption) => void
  placeholder?: string
  onClear?: () => void
}) => {
  const isMobile = useIsMobile()
  const [q, setQ] = useState('')
  const filtered = q.trim()
    ? options.filter((o) => getOptionHaystack(o).toLowerCase().includes(q.trim().toLowerCase()))
    : options
  return (
    <PickerRows
      options={filtered}
      isSelected={(v) => v === value}
      onSelect={onSelect}
      ariaLabel={placeholder}
      emptyText="No matches"
      onClear={onClear}
      leading={
        <div className={`border-b border-primary/6 ${INSET} py-2.5`}>
          <input
            type="text"
            inputMode="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search…"
            autoFocus={!isMobile}
            className="w-full bg-transparent text-base md:text-sm text-primary placeholder:text-tertiary focus:outline-none"
          />
        </div>
      }
    />
  )
}

interface PickerSource<S> {
  get: () => S
  getOptions: () => readonly PickerOption[]
  getPlaceholder: () => string | undefined
  select: (opt: PickerOption) => void
  subscribe: (fn: () => void) => () => void
}

interface SingleSelectSource extends PickerSource<string> {
  getHeader: () => ReactNode
  getSearchable: () => boolean
  getClearable: () => boolean
}

type MultiSelectSource = PickerSource<string[]>

function SelectScreen({ source, onPicked }: {
  source: SingleSelectSource
  onPicked: () => void
}) {
  const value = useSyncExternalStore(source.subscribe, source.get)
  const options = useSyncExternalStore(source.subscribe, source.getOptions)
  const placeholder = useSyncExternalStore(source.subscribe, source.getPlaceholder)
  const header = useSyncExternalStore(source.subscribe, source.getHeader)
  const searchable = useSyncExternalStore(source.subscribe, source.getSearchable)
  const clearable = useSyncExternalStore(source.subscribe, source.getClearable)
  const onSelect = (opt: PickerOption) => { source.select(opt); onPicked() }
  const onClear = clearable && value ? () => { source.select(''); onPicked() } : undefined
  return (
    <>
      {header && <div className="border-b border-primary/6">{header}</div>}
      {searchable ? (
        <SearchablePickerList options={options} value={value} onSelect={onSelect} placeholder={placeholder} onClear={onClear} />
      ) : (
        <PickerRows options={options} isSelected={(v) => v === value} onSelect={onSelect} ariaLabel={placeholder} onClear={onClear} />
      )}
    </>
  )
}

export const PickerInput = ({
  value,
  onChange,
  options = [],
  placeholder,
  required = false,
  label,
  header,
  searchable = false,
  pane = false,
  clearable = false,
}: {
  value: string
  onChange: (val: string) => void
  options?: readonly PickerOption[]
  placeholder?: string
  required?: boolean
  label?: string
  header?: ReactNode
  searchable?: boolean
  pane?: boolean
  clearable?: boolean
}) => {
  const stackNav = useContext(StackNavContext)
  const { isMobile, trailingInset } = useRowDensity()
  const [visible, setVisible] = useState(false)
  const close = useCallback(() => setVisible(false), [])
  const triggerRef = useRef<HTMLButtonElement>(null)
  const asMenu = !header && !pane

  const displayValue = options.find((o) => getOptionValue(o) === value)
  const displayLabel = displayValue ? getOptionLabel(displayValue) : ''
  const displayHint = displayValue ? getOptionHint(displayValue) : undefined

  const live = useRef({ value, options, placeholder, header, searchable, clearable, onChange })
  live.current = { value, options, placeholder, header, searchable, clearable, onChange }
  const subs = useRef(new Set<() => void>()).current
  const source = useRef<SingleSelectSource>({
    get: () => live.current.value,
    getOptions: () => live.current.options,
    getPlaceholder: () => live.current.placeholder,
    getHeader: () => live.current.header,
    getSearchable: () => live.current.searchable,
    getClearable: () => live.current.clearable,
    select: (opt) => live.current.onChange(getOptionValue(opt)),
    subscribe: (fn) => { subs.add(fn); return () => { subs.delete(fn) } },
  }).current

  useEffect(() => { subs.forEach(fn => fn()) }, [value, options, placeholder, header, searchable, clearable, subs])

  const menuItems: ContextMenuItem[] = asMenu && !searchable
    ? options.map((opt) => {
        const v = getOptionValue(opt)
        return { key: `opt:${v}`, label: getOptionLabel(opt), selected: v === value, onAction: () => onChange(v) }
      })
    : []
  const menuSearch: SearchLevelSpec | undefined = asMenu && searchable
    ? {
        title: placeholder ?? label ?? '',
        placeholder: 'Search…',
        emptyText: 'No matches',
        rows: (filter) => {
          const q = filter.trim().toLowerCase()
          return options
            .filter((o) => !q || getOptionLabel(o).toLowerCase().includes(q))
            .map((o) => ({ id: getOptionValue(o), label: getOptionLabel(o), selected: getOptionValue(o) === value }))
        },
        onPick: (row) => onChange(row.id),
      }
    : undefined

  const open = () => {
    if (asMenu) {
      setVisible(true)
    } else if (stackNav) {
      stackNav.pushScreen({
        title: placeholder,
        render: (_p, nav) => <SelectScreen source={source} onPicked={nav.pop} />,
      })
    } else {
      setVisible(true)
    }
  }

  return (
    <div className="block border-b border-primary/6 last:border-b-0">
      <div className="relative">
        <button
          ref={triggerRef}
          type="button"
          onClick={open}
          aria-haspopup={asMenu ? 'listbox' : undefined}
          aria-expanded={asMenu ? visible : undefined}
          className={`w-full bg-transparent ${isMobile ? 'pl-4 py-3' : 'pl-3 py-2.5'} ${trailingInset} text-left text-base md:text-sm
                     flex items-center justify-between gap-3 focus:outline-none ${
                       value ? 'text-primary' : 'text-tertiary'
                     }`}
        >
          <span className="flex-1 min-w-0 flex items-center gap-2">
            <span className="truncate">{displayLabel || placeholder || label || 'Select...'}</span>
            {displayHint && <span className="shrink-0 text-tertiary text-[10pt]">{displayHint}</span>}
          </span>
          <ChevronDown size={16} className="shrink-0 text-tertiary" />
        </button>
        {required && !value && (
          <input tabIndex={-1} className="absolute inset-0 opacity-0 pointer-events-none" required value="" onChange={() => {}} />
        )}
      </div>

      {asMenu ? (
        <AnchoredMenu
          isOpen={visible}
          anchorRect={null}
          anchorRef={triggerRef}
          layout="list"
          items={menuItems}
          rootSearch={menuSearch}
          onClose={close}
        />
      ) : !stackNav && (
        <PaneSurface
          isOpen={visible}
          onClose={close}
          width={280}
          title={placeholder ?? label ?? ''}
        >
          <SelectScreen source={source} onPicked={close} />
        </PaneSurface>
      )}
    </div>
  )
}

const WHEEL_CELL_TOUCH = 40
const WHEEL_CELL_DESKTOP = 32
const WHEEL_ROWS = 3
const SETTLE_MS = 120
const TIME_LAPS = 5

const useWheelCell = () => (useIsMobile() ? WHEEL_CELL_TOUCH : WHEEL_CELL_DESKTOP)
const pad2 = (n: number) => String(n).padStart(2, '0')

function splitHHMM(hhmm: string): { h: number; m: number } | null {
  if (!/^\d{4}$/.test(hhmm)) return null
  const h = Number(hhmm.slice(0, 2))
  const m = Number(hhmm.slice(2))
  if (h > 23 || m > 59) return null
  return { h, m }
}

function WheelColumn({ labels, selected, onPick, label, laps = 1, grow = 1 }: {
  labels: string[]
  selected: number
  onPick: (v: number) => void
  label: string
  laps?: number
  grow?: number
}) {
  const cell = useWheelCell()
  const count = labels.length
  const midLap = Math.floor(laps / 2)
  const ref = useRef<HTMLDivElement>(null)
  const touched = useRef(false)
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null)
  const applied = useRef<number | null>(null)
  const [centred, setCentred] = useState(midLap * count + selected)

  const recentre = (v: number) => {
    const el = ref.current
    if (!el) return
    const i = midLap * count + v
    el.scrollTop = i * cell
    setCentred(i)
    applied.current = v
  }

  useEffect(() => {
    if (settle.current) return
    if (applied.current === selected) return
    recentre(selected)
  }, [selected, cell])
  useEffect(() => () => { if (settle.current) clearTimeout(settle.current) }, [])

  const check = () => {
    const el = ref.current
    if (!el) { settle.current = null; return }
    const pos = el.scrollTop / cell
    const i = Math.round(pos)
    if (Math.abs(pos - i) > 0.02) { settle.current = setTimeout(check, SETTLE_MS); return }
    settle.current = null
    const v = ((i % count) + count) % count
    applied.current = v
    if (laps > 1) recentre(v)
    if (v !== selected) onPick(v)
  }

  const onScroll = () => {
    const el = ref.current
    if (!el) return
    const i = Math.min(count * laps - 1, Math.max(0, Math.round(el.scrollTop / cell)))
    setCentred(i)
    if (!touched.current) return
    if (settle.current) clearTimeout(settle.current)
    settle.current = setTimeout(check, SETTLE_MS)
  }

  const markTouched = () => { touched.current = true }

  return (
    <div
      ref={ref}
      role="listbox"
      aria-label={label}
      onScroll={onScroll}
      onPointerDown={markTouched}
      onTouchStart={markTouched}
      onWheel={markTouched}
      className="relative overflow-y-auto overscroll-contain snap-y snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      style={{ height: cell * WHEEL_ROWS, paddingBlock: cell, flex: `${grow} 1 0%` }}
    >
      {Array.from({ length: count * laps }, (_, i) => {
        const v = i % count
        const on = i === centred
        return (
          <button
            key={i}
            type="button"
            role="option"
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            onClick={() => { touched.current = true; ref.current?.scrollTo({ top: i * cell, behavior: 'smooth' }) }}
            className={`w-full snap-center flex items-center justify-center tabular-nums transition-colors ${
              on ? 'text-[13pt] text-primary font-semibold' : 'text-[11pt] text-tertiary'
            }`}
            style={{ height: cell }}
          >
            {labels[v]}
          </button>
        )
      })}
    </div>
  )
}

const HOUR_LABELS = Array.from({ length: 24 }, (_, i) => pad2(i))
const MINUTE_LABELS = Array.from({ length: 60 }, (_, i) => pad2(i))

function TimeWheel({ value, onChange }: { value: string; onChange: (hhmm: string) => void }) {
  const cell = useWheelCell()
  const now = new Date()
  const t = splitHHMM(value) ?? { h: now.getHours(), m: now.getMinutes() }
  return (
    <div className="relative flex items-stretch px-2 py-2">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-2 rounded-xl bg-themeblue3/10"
        style={{ top: 8 + cell, height: cell }}
      />
      <WheelColumn label="Hour" labels={HOUR_LABELS} laps={TIME_LAPS} selected={t.h} onPick={(h) => onChange(`${pad2(h)}${pad2(t.m)}`)} />
      <span className="relative self-center text-[13pt] font-semibold text-tertiary">:</span>
      <WheelColumn label="Minute" labels={MINUTE_LABELS} laps={TIME_LAPS} selected={t.m} onPick={(m) => onChange(`${pad2(t.h)}${pad2(m)}`)} />
    </div>
  )
}

export function TimePickerInput({
  value,
  onChange,
  placeholder,
  required = false,
}: {
  value: string
  onChange: (hhmm: string) => void
  placeholder?: string
  required?: boolean
}) {
  const cell = useWheelCell()
  const { trailingInset } = useRowDensity()
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const display = splitHHMM(value) ? value : ''
  return (
    <div className="block border-b border-primary/6 last:border-b-0">
      <div className="relative">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="listbox"
          aria-expanded={open}
          className={`w-full bg-transparent ${INSET_L} ${trailingInset} py-3 text-left text-base md:text-sm flex items-center justify-between gap-3 focus:outline-none ${
            display ? 'text-primary' : 'text-tertiary'
          }`}
        >
          <span className="truncate">{display || placeholder || 'Time'}</span>
          <ChevronDown size={16} className="shrink-0 text-tertiary" />
        </button>
        {required && !value && (
          <input tabIndex={-1} className="absolute inset-0 opacity-0 pointer-events-none" required value="" onChange={() => {}} />
        )}
      </div>
      <AnchoredMenu
        isOpen={open}
        anchorRect={null}
        anchorRef={triggerRef}
        layout="list"
        items={[]}
        rootContent={{ node: <TimeWheel value={value} onChange={onChange} />, height: cell * WHEEL_ROWS + 16, width: 180 }}
        onClose={() => setOpen(false)}
      />
    </div>
  )
}

const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December']
const MONTH_LABELS = MONTHS.map((m) => m.slice(0, 3).toUpperCase())

function parseIso(iso: string): Date | null {
  if (!iso) return null
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return null
  return new Date(y, m - 1, d)
}

function toIso(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function formatDisplay(iso: string): string {
  const d = parseIso(iso)
  if (!d) return ''
  return `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3).toUpperCase()} ${String(d.getFullYear()).slice(2)}`
}

function calendarDays(year: number, month: number): (Date | null)[] {
  const first = new Date(year, month, 1)
  const last = new Date(year, month + 1, 0)
  const days: (Date | null)[] = []
  for (let i = 0; i < first.getDay(); i++) days.push(null)
  for (let d = 1; d <= last.getDate(); d++) days.push(new Date(year, month, d))
  return days
}

export function DatePickerCalendar({
  value,
  onChange,
  onClose,
  minDate,
  maxDate,
}: {
  value: string
  onChange: (val: string) => void
  onClose: () => void
  minDate?: string
  maxDate?: string
}) {
  const today = new Date()
  const selected = parseIso(value)
  const initial = selected ?? today
  const [viewYear, setViewYear] = useState(initial.getFullYear())
  const [viewMonth, setViewMonth] = useState(initial.getMonth())
  const [zoom, setZoom] = useState<'days' | 'months'>('days')

  const minD = parseIso(minDate ?? '')
  const maxD = parseIso(maxDate ?? '')

  const prevMonth = useCallback(() => {
    if (viewMonth === 0) { setViewMonth(11); setViewYear(y => y - 1) }
    else setViewMonth(m => m - 1)
  }, [viewMonth])

  const nextMonth = useCallback(() => {
    if (viewMonth === 11) { setViewMonth(0); setViewYear(y => y + 1) }
    else setViewMonth(m => m + 1)
  }, [viewMonth])

  const days = calendarDays(viewYear, viewMonth)

  const isOutOfRange = (d: Date) => {
    if (minD && d < minD) return true
    if (maxD && d > maxD) return true
    return false
  }

  const isToday = (d: Date) =>
    d.getFullYear() === today.getFullYear() &&
    d.getMonth() === today.getMonth() &&
    d.getDate() === today.getDate()

  const isSelected = (d: Date) =>
    selected !== null &&
    d.getFullYear() === selected.getFullYear() &&
    d.getMonth() === selected.getMonth() &&
    d.getDate() === selected.getDate()

  if (zoom === 'months') {
    return (
      <div className="px-4 pt-2 pb-5">
        <div className="flex items-center justify-between mb-4">
          <button
            type="button"
            onClick={() => setViewYear(y => y - 1)}
            className="p-1.5 rounded-full text-tertiary active:scale-95 transition-all"
          >
            <ChevronLeft size={18} />
          </button>
          <span className="text-sm font-semibold text-primary">{viewYear}</span>
          <button
            type="button"
            onClick={() => setViewYear(y => y + 1)}
            className="p-1.5 rounded-full text-tertiary active:scale-95 transition-all"
          >
            <ChevronRight size={18} />
          </button>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {MONTHS.map((m, i) => {
            const isCurrent = viewYear === today.getFullYear() && i === today.getMonth()
            const isActive = i === viewMonth
            return (
              <button
                key={m}
                type="button"
                onClick={() => { setViewMonth(i); setZoom('days') }}
                className={`py-2.5 rounded-xl text-sm transition-all active:scale-95
                  ${isActive ? 'bg-themeblue3 text-white font-semibold' : isCurrent ? 'bg-themeblue3/10 text-primary font-medium' : 'text-primary'}
                `}
              >
                {m.slice(0, 3)}
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <div className="px-4 pt-2 pb-5">
      <div className="flex items-center justify-between mb-3">
        <button
          type="button"
          onClick={prevMonth}
          className="p-1.5 rounded-full text-tertiary active:scale-95 transition-all"
        >
          <ChevronLeft size={18} />
        </button>
        <button
          type="button"
          onClick={() => setZoom('months')}
          className="text-sm font-semibold text-primary active:scale-95 transition-all px-2 py-1 rounded-lg"
        >
          {MONTHS[viewMonth]} {viewYear}
        </button>
        <button
          type="button"
          onClick={nextMonth}
          className="p-1.5 rounded-full text-tertiary active:scale-95 transition-all"
        >
          <ChevronRight size={18} />
        </button>
      </div>
      <div className="grid grid-cols-7 mb-1">
        {DAYS.map((d, i) => (
          <div key={i} className="h-8 flex items-center justify-center text-[9pt] font-medium text-tertiary">
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((d, i) => {
          if (!d) return <div key={i} />
          const oob = isOutOfRange(d)
          const sel = isSelected(d)
          const tod = isToday(d)
          return (
            <div key={i} className="flex items-center justify-center py-0.5">
              <button
                type="button"
                disabled={oob}
                onClick={() => { onChange(toIso(d)); onClose() }}
                className={`h-9 w-9 text-sm transition-all active:scale-95
                  ${oob ? 'opacity-30 pointer-events-none' : ''}
                  ${sel ? 'bg-themeblue3 text-white font-semibold rounded-full' : tod ? 'bg-themeblue3 text-white font-medium rounded-lg' : 'text-primary rounded-full'}
                `}
              >
                {d.getDate()}
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function DateManualEntry({ value, onCommit, minDate, maxDate }: {
  value: string
  onCommit: (iso: string) => void
  minDate?: string
  maxDate?: string
}) {
  const current = parseIso(value)
  const [dd, setDd] = useState('')
  const [mm, setMm] = useState('')
  const [yyyy, setYyyy] = useState('')
  const [error, setError] = useState('')
  const dRef = useRef<HTMLInputElement>(null)
  const mRef = useRef<HTMLInputElement>(null)
  const yRef = useRef<HTMLInputElement>(null)

  const tryCommit = (d: string, m: string, y: string) => {
    if (!d || !m || y.length !== 4) { setError('Enter day, month and 4-digit year'); return }
    const day = parseInt(d, 10)
    const month = parseInt(m, 10)
    const year = parseInt(y, 10)
    const date = new Date(year, month - 1, day)
    if (month < 1 || month > 12 || day < 1 || date.getMonth() !== month - 1) {
      setError('Not a valid date'); return
    }
    const minD = parseIso(minDate ?? '')
    const maxD = parseIso(maxDate ?? '')
    if ((minD && date < minD) || (maxD && date > maxD)) {
      setError(`Must be between ${minDate ? formatDisplay(minDate) : '…'} and ${maxDate ? formatDisplay(maxDate) : '…'}`)
      return
    }
    onCommit(toIso(date))
  }

  const field = (
    ref: React.RefObject<HTMLInputElement | null>,
    val: string,
    set: (v: string) => void,
    len: number,
    hint: string,
    next: React.RefObject<HTMLInputElement | null> | null,
    prev: React.RefObject<HTMLInputElement | null> | null,
    label: string,
  ) => (
    <TextInput
      bare
      inputRef={ref}
      inputMode="numeric"
      autoComplete="off"
      ariaLabel={label}
      autoFocus={!prev}
      value={val}
      placeholder={hint}
      maxLength={len}
      onChange={(raw) => {
        const digits = raw.replace(/\D/g, '').slice(0, len)
        set(digits)
        setError('')
        if (digits.length === len) {
          if (next) next.current?.focus()
          else tryCommit(dd, mm, digits)
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Backspace' && !val && prev) prev.current?.focus()
        if (e.key === 'Enter') { e.preventDefault(); tryCommit(dd, mm, yyyy) }
      }}
      inputClassName={`${len === 4 ? 'w-20' : 'w-12'} bg-transparent text-center text-sm text-primary tabular-nums placeholder:text-tertiary/50 focus:outline-none border-b-2 border-primary/10 focus:border-themeblue3 py-1 transition-colors`}
    />
  )

  const pad = (n: number) => String(n).padStart(2, '0')

  return (
    <div className="px-4 pt-4 pb-6 flex flex-col items-center">
      <div className="flex items-end gap-2">
        {field(dRef, dd, setDd, 2, current ? pad(current.getDate()) : 'DD', mRef, null, 'Day')}
        <span className="text-[13pt] text-tertiary pb-1.5">/</span>
        {field(mRef, mm, setMm, 2, current ? pad(current.getMonth() + 1) : 'MM', yRef, dRef, 'Month')}
        <span className="text-[13pt] text-tertiary pb-1.5">/</span>
        {field(yRef, yyyy, setYyyy, 4, current ? String(current.getFullYear()) : 'YYYY', null, mRef, 'Year')}
      </div>
      <div className="flex gap-2 mt-1.5 text-[9pt] font-medium text-tertiary uppercase tracking-widest">
        <span className="w-12 text-center">Day</span>
        <span className="w-3" />
        <span className="w-12 text-center">Month</span>
        <span className="w-3" />
        <span className="w-20 text-center">Year</span>
      </div>
      {error && <p className="mt-3 text-[10pt] text-themeredred">{error}</p>}
    </div>
  )
}

type DateMode = 'wheel' | 'calendar' | 'type'

const DATE_PANE_W = 340
const DATE_MENU_W = 300
const DATE_CALENDAR_H = 346

function useDateMenuHeight(mode: DateMode): number {
  const isMobile = useIsMobile()
  const cell = useWheelCell()
  const footer = (isMobile ? 48 : 44) * 2
  const header = 58
  const body = mode === 'wheel'
    ? cell * WHEEL_ROWS + 16
    : mode === 'calendar'
      ? DATE_CALENDAR_H
      : (isMobile ? 94 : 86)
  return header + body + footer
}

const daysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate()

function clampDate(d: Date, min: Date | null, max: Date | null): Date {
  if (min && d < min) return min
  if (max && d > max) return max
  return d
}

function useDateDraft(value: string, minDate?: string, maxDate?: string) {
  const seed = () => toIso(clampDate(parseIso(value) ?? new Date(), parseIso(minDate ?? ''), parseIso(maxDate ?? '')))
  const seedRef = useRef(seed)
  seedRef.current = seed
  const [draft, setDraft] = useState(seed)
  const reseed = useCallback(() => setDraft(seedRef.current()), [])
  return { draft, setDraft, reseed }
}

function DateWheel({ value, onChange, minDate, maxDate }: {
  value: string
  onChange: (iso: string) => void
  minDate?: string
  maxDate?: string
}) {
  const cell = useWheelCell()
  const minD = parseIso(minDate ?? '')
  const maxD = parseIso(maxDate ?? '')
  const today = new Date()
  const current = parseIso(value) ?? today
  const y = current.getFullYear()
  const m = current.getMonth()
  const d = current.getDate()

  const firstYear = minD ? minD.getFullYear() : Math.min(y, today.getFullYear()) - 100
  const lastYear = Math.max(firstYear, maxD ? maxD.getFullYear() : Math.max(y, today.getFullYear()) + 10)
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, i) => String(firstYear + i))
  const dayLabels = Array.from({ length: daysInMonth(y, m) }, (_, i) => String(i + 1))

  const emit = (yy: number, mm: number, dd: number) =>
    onChange(toIso(clampDate(new Date(yy, mm, Math.min(dd, daysInMonth(yy, mm))), minD, maxD)))

  return (
    <div className="relative flex items-stretch px-3 py-2">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-3 rounded-xl bg-themeblue3/10"
        style={{ top: 8 + cell, height: cell }}
      />
      <WheelColumn label="Day" labels={dayLabels} selected={d - 1} grow={2} onPick={(i) => emit(y, m, i + 1)} />
      <WheelColumn label="Month" labels={MONTH_LABELS} selected={m} grow={3} onPick={(i) => emit(y, i, d)} />
      <WheelColumn
        label="Year"
        labels={years}
        selected={Math.min(years.length - 1, Math.max(0, y - firstYear))}
        grow={3}
        onPick={(i) => emit(firstYear + i, m, d)}
      />
    </div>
  )
}

function DateBody({ value, onChange, onClose, minDate, maxDate, mode, setMode, draft, setDraft, header, height }: {
  value: string
  onChange: (val: string) => void
  onClose: () => void
  minDate?: string
  maxDate?: string
  mode: DateMode
  setMode: (m: DateMode) => void
  draft: string
  setDraft: (iso: string) => void
  header?: ReactNode
  height?: number
}) {
  const spin = (iso: string) => { setDraft(iso); onChange(iso) }
  const commit = (iso: string) => { onChange(iso); onClose() }

  return (
    <div className="flex flex-col" style={height ? { height } : undefined}>
      {header}
      <div className="flex-1 min-h-0 flex flex-col justify-center">
        {mode === 'wheel' && (
          <DateWheel value={draft || value} onChange={spin} minDate={minDate} maxDate={maxDate} />
        )}
        {mode === 'calendar' && (
          <DatePickerCalendar value={value || draft} onChange={onChange} onClose={onClose} minDate={minDate} maxDate={maxDate} />
        )}
        {mode === 'type' && (
          <DateManualEntry value={value || draft} minDate={minDate} maxDate={maxDate} onCommit={commit} />
        )}
      </div>
      <div className="shrink-0 border-t border-tertiary/10">
        <FooterPill>
          {mode !== 'wheel' && <ActionButton icon={ArrowUpDown} label="Scroll date" onClick={() => setMode('wheel')} />}
          {mode !== 'calendar' && <ActionButton icon={CalendarDays} label="Pick date" onClick={() => setMode('calendar')} />}
          {mode !== 'type' && <ActionButton icon={Keyboard} label="Type date" onClick={() => setMode('type')} />}
        </FooterPill>
      </div>
    </div>
  )
}

export function DatePickerPane({
  isOpen,
  onClose,
  value,
  onChange,
  title = 'Select Date',
  minDate,
  maxDate,
}: {
  isOpen: boolean
  onClose: () => void
  value: string
  onChange: (val: string) => void
  title?: string
  minDate?: string
  maxDate?: string
}) {
  const [mode, setMode] = useState<DateMode>('wheel')
  const { draft, setDraft, reseed } = useDateDraft(value, minDate, maxDate)

  useEffect(() => { if (isOpen) { reseed(); setMode('wheel') } }, [isOpen, reseed])

  return (
    <PaneSurface
      isOpen={isOpen}
      onClose={onClose}
      width={DATE_PANE_W}
      title={title}
    >
      <DateBody
        value={value}
        onChange={onChange}
        onClose={onClose}
        minDate={minDate}
        maxDate={maxDate}
        mode={mode}
        setMode={setMode}
        draft={draft}
        setDraft={setDraft}
      />
    </PaneSurface>
  )
}

export const DatePickerInput = ({
  value,
  onChange,
  placeholder,
  required = false,
  minDate,
  maxDate,
}: {
  value: string
  onChange: (val: string) => void
  placeholder?: string
  required?: boolean
  minDate?: string
  maxDate?: string
}) => {
  const { trailingInset } = useRowDensity()
  const [visible, setVisible] = useState(false)
  const [mode, setMode] = useState<DateMode>('wheel')
  const { draft, setDraft, reseed } = useDateDraft(value, minDate, maxDate)
  const close = useCallback(() => setVisible(false), [])
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuHeight = useDateMenuHeight(mode)

  const display = formatDisplay(value)
  const title = placeholder ?? 'Date'

  return (
    <div className="block border-b border-primary/6 last:border-b-0">
      <div className="relative">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => { reseed(); setMode('wheel'); setVisible(true) }}
          aria-haspopup="dialog"
          aria-expanded={visible}
          className={`w-full bg-transparent ${INSET_L} ${trailingInset} py-3 text-left text-base md:text-sm
                     flex items-center justify-between gap-3 focus:outline-none ${
                       display ? 'text-primary' : 'text-tertiary'
                     }`}
        >
          <span className="truncate">{display || placeholder || 'Date'}</span>
          <ChevronDown size={16} className="shrink-0 text-tertiary" />
        </button>
        {required && !value && (
          <input tabIndex={-1} className="absolute inset-0 opacity-0 pointer-events-none" required value="" onChange={() => {}} />
        )}
      </div>
      <AnchoredMenu
        isOpen={visible}
        anchorRect={null}
        anchorRef={triggerRef}
        layout="list"
        items={[]}
        rootContent={{
          node: (
            <DateBody
              value={value}
              onChange={onChange}
              onClose={close}
              minDate={minDate}
              maxDate={maxDate}
              mode={mode}
              setMode={setMode}
              draft={draft}
              setDraft={setDraft}
              height={menuHeight}
              header={(
                <PopoverHeader title={title} onClose={close} />
              )}
            />
          ),
          height: menuHeight,
          width: DATE_MENU_W,
        }}
        onClose={close}
      />
    </div>
  )
}

export const PasswordInput = ({
  label,
  value,
  onChange,
  placeholder,
  autoComplete,
  disabled,
  inputRef,
  hint,
  name,
  invalid,
}: {
  label?: string
  value: string
  onChange: (val: string) => void
  placeholder?: string
  autoComplete?: string
  disabled?: boolean
  inputRef?: React.RefObject<HTMLInputElement | null>
  hint?: React.ReactNode
  name?: string
  invalid?: boolean
}) => {
  const [show, setShow] = useState(false)
  const [heldHint, setHeldHint] = useState<React.ReactNode>(null)
  useEffect(() => {
    if (hint != null) setHeldHint(hint)
  }, [hint])

  return (
    <label className={`block border-b last:border-b-0 transition-colors ${invalid ? 'border-themeredred/50' : 'border-primary/6'}`}>
      <div className={`flex items-center gap-3 ${INSET} py-3`}>
        <input
          ref={inputRef}
          type={show ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder ?? label}
          autoComplete={autoComplete}
          name={name}
          disabled={disabled}
          className="flex-1 bg-transparent text-base md:text-sm text-primary placeholder:text-tertiary focus:outline-none disabled:opacity-50"
        />
        <button
          type="button"
          onClick={() => setShow(!show)}
          className="shrink-0 text-tertiary hover:text-tertiary transition-colors"
        >
          {show ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
      <div className={`grid transition-all duration-300 ease-out ${hint ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
        <span className="block overflow-hidden">
          <span className={`block ${INSET} pb-2 text-[10pt] text-themeredred`}>{hint ?? heldHint}</span>
        </span>
      </div>
    </label>
  )
}

function MultiSelectScreen({ source }: {
  source: MultiSelectSource
}) {
  const sel = useSyncExternalStore(source.subscribe, source.get)
  const options = useSyncExternalStore(source.subscribe, source.getOptions)
  const placeholder = useSyncExternalStore(source.subscribe, source.getPlaceholder)
  return <PickerRows options={options} isSelected={(v) => sel.includes(v)} onSelect={source.select} ariaLabel={placeholder} multi />
}

export const MultiPickerInput = ({
  value,
  onChange,
  options,
  placeholder,
  required = false,
  label,
}: {
  value: string[]
  onChange: (val: string[]) => void
  options: readonly PickerOption[]
  placeholder?: string
  required?: boolean
  label?: string
}) => {
  const stackNav = useContext(StackNavContext)
  const { isMobile, trailingInset } = useRowDensity()
  const [visible, setVisible] = useState(false)
  const close = useCallback(() => setVisible(false), [])

  const displayLabel = value.length > 0
    ? options
        .filter(o => value.includes(getOptionValue(o)))
        .map(o => getOptionLabel(o))
        .join(', ')
    : ''

  const toggleOption = useCallback((opt: PickerOption) => {
    const optVal = getOptionValue(opt)
    if (value.includes(optVal)) {
      onChange(value.filter(v => v !== optVal))
    } else {
      onChange([...value, optVal])
    }
  }, [value, onChange])

  const live = useRef({ value, options, placeholder, toggleOption })
  live.current = { value, options, placeholder, toggleOption }
  const subs = useRef(new Set<() => void>()).current
  const source = useRef<MultiSelectSource>({
    get: () => live.current.value,
    getOptions: () => live.current.options,
    getPlaceholder: () => live.current.placeholder,
    select: (opt) => live.current.toggleOption(opt),
    subscribe: (fn) => { subs.add(fn); return () => { subs.delete(fn) } },
  }).current

  useEffect(() => { subs.forEach(fn => fn()) }, [value, options, placeholder, subs])

  const open = () => {
    if (stackNav) {
      stackNav.pushScreen({
        title: placeholder,
        rightFooter: (_p, nav) => (
          <FooterPill side="right">
            <ActionButton icon={Check} label="Done" onClick={nav.pop} />
          </FooterPill>
        ),
        render: () => <MultiSelectScreen source={source} />,
      })
    } else {
      setVisible(true)
    }
  }

  return (
    <div className="block border-b border-primary/6 last:border-b-0">
      <div className="relative">
        <button
          type="button"
          onClick={open}
          className={`w-full bg-transparent ${INSET_L} ${trailingInset} py-3 text-left text-base md:text-sm
                     flex items-center justify-between gap-3 focus:outline-none ${
                       value.length > 0 ? 'text-primary' : 'text-tertiary'
                     }`}
        >
          <span className="truncate">{displayLabel || placeholder || label || 'Select...'}</span>
          <ChevronDown size={16} className="shrink-0 text-tertiary" />
        </button>
        {required && value.length === 0 && (
          <input tabIndex={-1} className="absolute inset-0 opacity-0 pointer-events-none" required value="" onChange={() => {}} />
        )}
      </div>

      {!stackNav && (
        <PaneSurface
          isOpen={visible}
          onClose={close}
          width={280}
          title={placeholder ?? label ?? ''}
          actions={<PillButton icon={Check} onClick={close} label="Done" accent="success" />}
        >
          <PickerRows options={options} isSelected={(v) => value.includes(v)} onSelect={toggleOption} ariaLabel={placeholder} multi />
        </PaneSurface>
      )}
    </div>
  )
}

