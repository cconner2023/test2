import { useState, useRef, useMemo, useCallback, useEffect, forwardRef, useImperativeHandle } from 'react'
import { Upload, AlertTriangle, CheckCircle2, X, Plus, Download } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { Section } from '@/Components/primitives/Section'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { openMenuOrRun, type ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { PickerInput, DatePickerInput } from '@/Components/primitives/FormInputs'
import { LocationPicker } from './LocationPicker'
import { LoadingSpinner } from '@/Components/primitives/LoadingSpinner'
import { EmptyState } from '@/Components/primitives/EmptyState'
import { usePropertyStore } from '../../stores/usePropertyStore'
import { isLinContainer } from '../../Utilities/propertyAuthorized'
import {
  parsePropertyCSV,
  downloadCSVTemplate,
  reconcileImport,
  type ParsedRow,
  type MergeMode,
} from '../../Utilities/PropertyCSV'
import { isPdfFile, parseHandReceiptPdf, handReceiptRows, type HandReceiptDoc } from '../../Utilities/handReceiptPdf'
import type { ItemType, UnitOfIssue, LocalPropertyItem } from '../../Types/PropertyTypes'
import { ROOT_LOCATION_NAME } from '../../Types/PropertyTypes'

interface PropertyCSVImportProps {
  bulk?: boolean
  defaultLocationId?: string | null
  editItems?: LocalPropertyItem[]
  onClose: () => void
  onReadyChange?: (ready: boolean) => void
  onInPreviewChange?: (inPreview: boolean) => void
}

export interface PropertyCSVImportHandle {
  apply: () => void
  back: () => void
  openMenu: () => void
}

type Step = 'pick' | 'preview' | 'importing' | 'done'

type EditableRow = ParsedRow & { _rid: string }

const ITEM_TYPE_OPTIONS: { value: ItemType; label: string }[] = [
  { value: 'CI', label: 'Consumable' },
  { value: 'DI', label: 'Durable' },
  { value: 'SI', label: 'Sensitive' },
]
const UNIT_OF_ISSUE_OPTIONS: { value: UnitOfIssue; label: string }[] = [
  { value: 'EA', label: 'EA — each' },
  { value: 'SET', label: 'SET' },
  { value: 'PR', label: 'PR — pair' },
  { value: 'BOT', label: 'BOT — bottle' },
  { value: 'PK', label: 'PK — pack' },
  { value: 'TUB', label: 'TUB — tube' },
]
const ITEM_TYPE_PICKER = [{ value: '', label: 'Consumable' }, ...ITEM_TYPE_OPTIONS]
const UNIT_PICKER = [{ value: '', label: 'EA' }, ...UNIT_OF_ISSUE_OPTIONS]

const CELL_INPUT =
  'w-full bg-transparent text-base md:!text-[10pt] text-primary placeholder:text-tertiary focus:outline-none px-2 py-2 rounded-lg focus:bg-themeblue3/5'

function blankRow(location = ''): EditableRow {
  return {
    _rid: crypto.randomUUID(),
    name: '', nomenclature: '', nsn: '', lin: '',
    quantity: 1, quantityAuthorized: null, serialNumber: '',
    location, itemType: null, unitOfIssue: null, packSize: null,
    expiryDate: '',
  }
}

function numOrNull(v: string): number | null {
  const t = v.trim()
  if (t === '') return null
  const n = parseInt(t, 10)
  return Number.isNaN(n) ? null : Math.max(0, n)
}

export const PropertyCSVImport = forwardRef<PropertyCSVImportHandle, PropertyCSVImportProps>(
  function PropertyCSVImport({ bulk = false, defaultLocationId = null, editItems, onClose, onReadyChange, onInPreviewChange }, ref) {
  const { items, locations, clinicId, applyImport } = usePropertyStore(
    useShallow(s => ({
      items: s.items,
      locations: s.locations,
      clinicId: s.clinicId,
      applyImport: s.applyImport,
    }))
  )

  const locationIdByName = useMemo(() => {
    const map = new Map<string, string>()
    for (const l of locations) {
      if (l.name !== ROOT_LOCATION_NAME && !l.is_turn_in_zone) map.set(l.name.toLowerCase(), l.id)
    }
    return map
  }, [locations])

  const seedLocationName = useMemo(
    () => (bulk && defaultLocationId ? (locations.find(l => l.id === defaultLocationId)?.name ?? '') : ''),
    [bulk, defaultLocationId, locations],
  )

  const linOptions = useMemo(() => {
    const byCode = new Map<string, string>()
    for (const i of items) {
      if (isLinContainer(i) && i.lin && !i.deleted_at && !i.turned_in_at) {
        const code = i.lin.trim()
        if (code && !byCode.has(code)) byCode.set(code, `${i.name} · LIN ${code}`)
      }
    }
    return [
      { value: '', label: 'No hand receipt' },
      ...[...byCode.entries()].sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => ({ value, label })),
    ]
  }, [items])
  const linCodeSet = useMemo(
    () => new Set(linOptions.map(o => o.value.toLowerCase()).filter(Boolean)),
    [linOptions],
  )

  const rolesByLinCode = useMemo(() => {
    const codeByContainerId = new Map<string, string>()
    for (const i of items) if (isLinContainer(i) && i.lin) codeByContainerId.set(i.id, i.lin.trim())
    const m = new Map<string, Map<string, string>>()
    for (const i of items) {
      if (i.parent_item_id && i.quantity_authorized != null && i.nomenclature && !i.deleted_at && !i.turned_in_at) {
        const code = codeByContainerId.get(i.parent_item_id)
        if (!code) continue
        if (!m.has(code)) m.set(code, new Map())
        const roles = m.get(code)!
        if (!roles.has(i.nomenclature)) roles.set(i.nomenclature, i.nsn ?? '')
      }
    }
    return m
  }, [items])

  const [contextLin, setContextLin] = useState('')

  const editMode = !!editItems && editItems.length > 0
  const startInGrid = bulk || editMode
  const locNameById = useMemo(() => new Map(locations.map(l => [l.id, l.name])), [locations])
  const seedRows = useMemo<EditableRow[]>(() => {
    if (editMode) return editItems!.map(it => ({
      _rid: crypto.randomUUID(),
      itemId: it.id,
      name: it.name ?? '',
      nomenclature: it.nomenclature ?? '',
      nsn: it.nsn ?? '',
      lin: it.lin ?? '',
      quantity: it.quantity ?? 0,
      quantityAuthorized: it.quantity_authorized ?? null,
      serialNumber: it.serial_number ?? '',
      location: it.location_id ? (locNameById.get(it.location_id) ?? '') : '',
      locationId: it.location_id ?? undefined,
      itemType: it.item_type ?? null,
      unitOfIssue: it.unit_of_issue ?? null,
      packSize: it.pack_size ?? null,
      expiryDate: it.expiry_date ?? '',
    }))
    return bulk ? [blankRow(seedLocationName)] : []
  }, [editMode, editItems, bulk, seedLocationName, locNameById])

  const [step, setStep] = useState<Step>(startInGrid ? 'preview' : 'pick')
  const [rows, setRows] = useState<EditableRow[]>(seedRows)
  const [parseErrors, setParseErrors] = useState<string[]>([])
  const [mergeMode, setMergeMode] = useState<MergeMode>('set')
  const [appliedCount, setAppliedCount] = useState(0)
  const [menuOpen, setMenuOpen] = useState(false)
  const [receipt, setReceipt] = useState<HandReceiptDoc | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const plan = useMemo(
    () => reconcileImport(rows, items, { mergeMode, deauthorize: !receipt }),
    [rows, items, mergeMode, receipt],
  )
  const createSet = useMemo(() => new Set<ParsedRow>(plan.creates), [plan])
  const newZoneCount = useMemo(() => {
    const names = new Set<string>()
    for (const r of plan.creates) {
      const n = r.location.trim().toLowerCase()
      if (n && !r.locationId && !locationIdByName.has(n)) names.add(n)
    }
    return names.size
  }, [plan.creates, locationIdByName])
  const totalOps =
    plan.linContainers.length + plan.creates.length + plan.merges.length + plan.deauthorizes.length + plan.updates.length

  const blankNameCount = useMemo(
    () => plan.creates.filter(r => r.name.trim() === '').length + plan.updates.filter(r => r.name.trim() === '').length,
    [plan.creates, plan.updates],
  )
  const canApply = totalOps > 0 && blankNameCount === 0
  const ready = step === 'preview' && canApply
  const inPreview = step === 'preview'

  useEffect(() => { onReadyChange?.(ready) }, [ready, onReadyChange])
  useEffect(() => { onInPreviewChange?.(inPreview) }, [inPreview, onInPreviewChange])
  useEffect(() => () => { onReadyChange?.(false); onInPreviewChange?.(false) }, [onReadyChange, onInPreviewChange])

  const handleClose = useCallback(() => {
    setStep(startInGrid ? 'preview' : 'pick')
    setRows(seedRows)
    setParseErrors([])
    setMergeMode('set')
    setContextLin('')
    setAppliedCount(0)
    setReceipt(null)
    onClose()
  }, [startInGrid, seedRows, onClose])

  const handleFileChange = useCallback(async (file: File | null | undefined) => {
    if (!file) return
    if (fileInputRef.current) fileInputRef.current.value = ''
    if (isPdfFile(file)) {
      const doc = await parseHandReceiptPdf(file).catch(() => null)
      if (!doc || doc.groups.length === 0) {
        setReceipt(null)
        setRows([])
        setParseErrors(['No hand receipt data found in this PDF. Use the GCSS-Army hand receipt PDF.'])
        setStep('preview')
        return
      }
      setReceipt(doc)
      setMergeMode('set')
      setRows(handReceiptRows(doc, items, seedLocationName).map(r => ({ ...r, _rid: crypto.randomUUID() })))
      setParseErrors([])
      setStep('preview')
      return
    }
    const result = await parsePropertyCSV(file)
    setReceipt(null)
    setRows(result.rows.map(r => ({ ...r, _rid: crypto.randomUUID() })))
    setParseErrors(result.errors)
    setStep('preview')
  }, [items, seedLocationName])

  const updateRow = useCallback((rid: string, patch: Partial<ParsedRow>) => {
    setRows(prev => prev.map(r => (r._rid === rid ? { ...r, ...patch } : r)))
  }, [])

  const deleteRow = useCallback((rid: string) => {
    setRows(prev => prev.filter(r => r._rid !== rid))
  }, [])

  const addRow = useCallback(() => {
    setRows(prev => [...prev, { ...blankRow(seedLocationName), lin: contextLin }])
  }, [seedLocationName, contextLin])

  const applyContextLin = useCallback((code: string) => {
    setContextLin(code)
    if (!code) return
    setRows(prev => prev.map(r => (r.lin.trim() === '' ? { ...r, lin: code } : r)))
  }, [])

  const handleBack = useCallback(() => {
    if (!startInGrid && step === 'preview') setStep('pick')
    else onClose()
  }, [startInGrid, step, onClose])

  const handleImport = useCallback(async () => {
    if (!clinicId || !(step === 'preview' && canApply)) return
    setStep('importing')
    try {
      const applied = await applyImport(plan)
      setAppliedCount(applied)
      setStep('done')
    } catch {
      setStep('preview')
    }
  }, [clinicId, step, canApply, plan, applyImport])

  const menuItems = useMemo<ContextMenuItem[]>(
    () => [
      ...(editMode
        ? []
        : [bulk
            ? { key: 'import', label: 'Import CSV or hand receipt', icon: Upload, onAction: () => fileInputRef.current?.click() }
            : { key: 'replace', label: 'Replace file', icon: Upload, onAction: () => fileInputRef.current?.click() }]),
      { key: 'template', label: 'Download template', icon: Download, onAction: downloadCSVTemplate },
    ],
    [editMode, bulk],
  )

  useImperativeHandle(
    ref,
    () => ({
      apply: handleImport,
      back: handleBack,
      openMenu: () => openMenuOrRun(menuItems, () => setMenuOpen(true)),
    }),
    [handleImport, handleBack, menuItems],
  )

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.pdf,application/pdf"
        className="hidden"
        onChange={e => handleFileChange(e.target.files?.[0])}
      />

      <AnchoredMenu
        isOpen={menuOpen}
        anchorRect={null}
        centered
        header="Import"
        direction="down"
        layout="list"
        onClose={() => setMenuOpen(false)}
        items={menuItems}
      />

      {step === 'pick' && (
        <div className="flex flex-col gap-4">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="rounded-2xl border-2 border-dashed border-tertiary/30 flex flex-col items-center justify-center gap-3 py-12 px-6 w-full active:opacity-70 transition-opacity"
          >
            <Upload className="w-8 h-8 text-tertiary" />
            <span className="text-sm text-secondary">Drop a CSV or hand receipt PDF, or tap to browse</span>
          </button>
          <div className="flex justify-center">
            <button
              type="button"
              onClick={downloadCSVTemplate}
              className="text-sm text-themeblue3 underline"
            >
              Download template
            </button>
          </div>
        </div>
      )}

      {step === 'preview' && (
        <div className="flex flex-col gap-4">
          {receipt && (
            <div className="rounded-xl bg-themewhite2 text-[10pt] text-secondary p-3 flex flex-col gap-0.5">
              <span className="text-primary font-medium">Hand receipt {receipt.uic}{receipt.storageLocation ? ` · ${receipt.storageLocation}` : ''}</span>
              {receipt.unit && <span>{receipt.unit}</span>}
              <span>{receipt.groups.filter(g => g.lin).length} LINs · {receipt.groups.reduce((n, g) => n + g.lines.length, 0)} NSNs{receipt.date ? ` · ${receipt.date}` : ''}</span>
            </div>
          )}
          {parseErrors.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl text-[10pt] text-amber-800 p-3 flex gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="flex flex-col gap-1">
                {parseErrors.slice(0, 5).map((err, i) => (
                  <span key={i}>{err}</span>
                ))}
                {parseErrors.length > 5 && (
                  <span>+ {parseErrors.length - 5} more</span>
                )}
              </div>
            </div>
          )}

          {bulk && !editMode && linOptions.length > 1 && (
            <Section title="Add under hand receipt (LIN)">
              <div className="[&_button]:!px-3 [&_button]:!py-2.5">
                <PickerInput
                  value={contextLin}
                  onChange={applyContextLin}
                  options={linOptions}
                  placeholder="No hand receipt"
                  searchable
                />
              </div>
            </Section>
          )}

          {plan.merges.length > 0 && (
            <Section title="Quantity for merged items">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMergeMode('set')}
                  className={`rounded-xl px-3 py-2.5 text-[10pt] font-medium border transition-colors ${
                    mergeMode === 'set'
                      ? 'bg-themeblue3 text-white border-themeblue3'
                      : 'bg-themewhite2 text-secondary border-tertiary/20'
                  }`}
                >
                  Inventory count
                  <span className="block text-[9pt] font-normal opacity-80">set to CSV qty</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMergeMode('add')}
                  className={`rounded-xl px-3 py-2.5 text-[10pt] font-medium border transition-colors ${
                    mergeMode === 'add'
                      ? 'bg-themeblue3 text-white border-themeblue3'
                      : 'bg-themewhite2 text-secondary border-tertiary/20'
                  }`}
                >
                  Received
                  <span className="block text-[9pt] font-normal opacity-80">add to on-hand</span>
                </button>
              </div>
            </Section>
          )}

          <div className="flex flex-col gap-3">
            <div>
              <div className="overflow-x-auto touch-pan-xy x-scrollbar">
                <table className="text-[10pt] border-collapse" style={{ minWidth: 850 }}>
                  <thead>
                    <tr className="border-b border-tertiary/15 bg-themewhite2/50 text-tertiary">
                      <th className="sticky left-0 z-10 bg-themewhite w-10" />
                      <th className="text-left px-2 py-2 font-medium" style={{ minWidth: 160 }}>Name</th>
                      <th className="text-left px-2 py-2 font-medium" style={{ minWidth: 130 }}>Nomenclature</th>
                      <th className="text-left px-2 py-2 font-medium" style={{ minWidth: 120 }}>NSN</th>
                      <th className="text-left px-2 py-2 font-medium" style={{ minWidth: 90 }}>LIN</th>
                      <th className="text-left px-2 py-2 font-medium" style={{ minWidth: 110 }}>Serial</th>
                      <th className="text-left px-2 py-2 font-medium" style={{ minWidth: 68 }}>Qty</th>
                      <th className="text-left px-2 py-2 font-medium" style={{ minWidth: 68 }}>Auth</th>
                      <th className="text-left px-2 py-2 font-medium" style={{ minWidth: 68 }}>Pack</th>
                      <th className="text-left px-2 py-2 font-medium" style={{ minWidth: 130 }}>Location</th>
                      <th className="text-left px-2 py-2 font-medium" style={{ minWidth: 120 }}>Type</th>
                      <th className="text-left px-2 py-2 font-medium" style={{ minWidth: 100 }}>Unit</th>
                      <th className="text-left px-2 py-2 font-medium" style={{ minWidth: 130 }}>Expiry</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(row => {
                      const isNew = createSet.has(row)
                      const blankName = row.name.trim() === ''
                      return (
                        <tr key={row._rid} className="border-b border-tertiary/10 last:border-b-0 align-middle">
                          <td className="sticky left-0 z-10 bg-themewhite pl-1 pr-0.5">
                            <button
                              type="button"
                              onClick={() => deleteRow(row._rid)}
                              className="w-8 h-8 flex items-center justify-center rounded-full text-tertiary hover:text-red-500 hover:bg-red-500/10 active:scale-90 transition-all"
                              aria-label="Remove row"
                            >
                              <X size={15} />
                            </button>
                          </td>
                          <td className="px-1">
                            <input
                              value={row.name}
                              onChange={e => updateRow(row._rid, { name: e.target.value })}
                              placeholder="Item name *"
                              className={`${CELL_INPUT} ${blankName && isNew ? 'ring-1 ring-red-400/60' : ''}`}
                            />
                          </td>
                          <td className="px-1 [&_button]:md:!text-[10pt] [&_button]:!px-2 [&_button]:!py-2">
                            {(() => {
                              const roles = rolesByLinCode.get(row.lin.trim())
                              if (!roles || roles.size === 0) {
                                return (
                                  <input
                                    value={row.nomenclature}
                                    onChange={e => updateRow(row._rid, { nomenclature: e.target.value })}
                                    placeholder="—"
                                    className={CELL_INPUT}
                                  />
                                )
                              }
                              const nomVal = row.nomenclature.trim()
                              const known = nomVal !== '' && roles.has(row.nomenclature)
                              const opts = [
                                { value: '', label: '—' },
                                ...(nomVal !== '' && !known ? [{ value: row.nomenclature, label: row.nomenclature }] : []),
                                ...[...roles.keys()].sort((a, b) => a.localeCompare(b)).map(r => ({ value: r, label: r })),
                              ]
                              return (
                                <PickerInput
                                  value={row.nomenclature}
                                  onChange={v => {
                                    const nsn = roles.get(v)
                                    updateRow(row._rid, nsn ? { nomenclature: v, nsn } : { nomenclature: v })
                                  }}
                                  options={opts}
                                  placeholder="—"
                                  searchable
                                />
                              )
                            })()}
                          </td>
                          <td className="px-1">
                            <input value={row.nsn} onChange={e => updateRow(row._rid, { nsn: e.target.value })} placeholder="—" className={CELL_INPUT} />
                          </td>
                          <td className="px-1 [&_button]:md:!text-[10pt] [&_button]:!px-2 [&_button]:!py-2">
                            {(() => {
                              const linVal = row.lin.trim()
                              const unmatched = linVal !== '' && !linCodeSet.has(linVal.toLowerCase())
                              const isNewLin = unmatched && isNew
                              const opts = unmatched
                                ? [{ value: row.lin, label: `${row.lin} (new)` }, ...linOptions]
                                : linOptions
                              return (
                                <>
                                  <PickerInput
                                    value={row.lin}
                                    onChange={v => updateRow(row._rid, { lin: v })}
                                    options={opts}
                                    placeholder="—"
                                    searchable
                                  />
                                  {isNewLin && (
                                    <span className="block px-2 pb-1 text-[8pt] leading-tight text-amber-600">
                                      new hand receipt — will be created
                                    </span>
                                  )}
                                </>
                              )
                            })()}
                          </td>
                          <td className="px-1">
                            <input value={row.serialNumber} onChange={e => updateRow(row._rid, { serialNumber: e.target.value })} placeholder="—" className={CELL_INPUT} />
                          </td>
                          <td className="px-1">
                            <input
                              type="number"
                              inputMode="numeric"
                              value={row.quantity}
                              onChange={e => updateRow(row._rid, { quantity: numOrNull(e.target.value) ?? 0 })}
                              className={CELL_INPUT}
                            />
                          </td>
                          <td className="px-1">
                            <input
                              type="number"
                              inputMode="numeric"
                              value={row.quantityAuthorized ?? ''}
                              onChange={e => updateRow(row._rid, { quantityAuthorized: numOrNull(e.target.value) })}
                              placeholder="—"
                              className={CELL_INPUT}
                            />
                          </td>
                          <td className="px-1">
                            <input
                              type="number"
                              inputMode="numeric"
                              value={row.packSize ?? ''}
                              onChange={e => updateRow(row._rid, { packSize: numOrNull(e.target.value) })}
                              placeholder="1"
                              className={CELL_INPUT}
                            />
                          </td>
                          <td className="px-1 [&_button]:md:!text-[10pt] [&_button]:!px-2 [&_button]:!py-2">
                            {(() => {
                              const locVal = row.location.trim()
                              const locId = row.locationId ?? (locVal ? locationIdByName.get(locVal.toLowerCase()) : undefined) ?? ''
                              const unmatched = locVal !== '' && !locId
                              const isNewZone = unmatched && isNew
                              return (
                                <>
                                  <LocationPicker
                                    locations={locations}
                                    value={locId}
                                    onChange={id => updateRow(row._rid, {
                                      location: id ? (locations.find(l => l.id === id)?.name ?? '') : '',
                                      locationId: id || undefined,
                                    })}
                                    placeholder={unmatched ? row.location : '—'}
                                    title="Location"
                                    topValue={null}
                                    clearLabel="No location"
                                    hidden={l => !!l.is_turn_in_zone && l.id !== row.locationId}
                                  />
                                  {isNewZone && (
                                    <span className="block px-2 pb-1 text-[8pt] leading-tight text-amber-600">
                                      new zone — will be created
                                    </span>
                                  )}
                                </>
                              )
                            })()}
                          </td>
                          <td className="px-1 [&_button]:md:!text-[10pt] [&_button]:!px-2 [&_button]:!py-2">
                            <PickerInput
                              value={row.itemType ?? ''}
                              onChange={v => updateRow(row._rid, { itemType: (v || null) as ItemType | null })}
                              options={ITEM_TYPE_PICKER}
                              placeholder="Consumable"
                            />
                          </td>
                          <td className="px-1 [&_button]:md:!text-[10pt] [&_button]:!px-2 [&_button]:!py-2">
                            <PickerInput
                              value={row.unitOfIssue ?? ''}
                              onChange={v => updateRow(row._rid, { unitOfIssue: (v || null) as UnitOfIssue | null })}
                              options={UNIT_PICKER}
                              placeholder="EA"
                            />
                          </td>
                          <td className="px-1 [&_button]:md:!text-[10pt] [&_button]:!px-2 [&_button]:!py-2">
                            <div className="flex items-center">
                              <div className="flex-1 min-w-0">
                                <DatePickerInput
                                  value={row.expiryDate}
                                  onChange={v => updateRow(row._rid, { expiryDate: v })}
                                  placeholder="—"
                                />
                              </div>
                              {row.expiryDate && (
                                <button
                                  type="button"
                                  onClick={() => updateRow(row._rid, { expiryDate: '' })}
                                  className="shrink-0 w-7 h-7 flex items-center justify-center rounded-full text-tertiary hover:text-red-500 active:scale-90 transition-all"
                                  aria-label="Clear expiry"
                                >
                                  <X size={13} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
            <EmptyState
              title={rows.length ? 'Add item' : 'Add first item'}
              action={{ icon: Plus, label: rows.length ? 'Add item' : 'Add first item', onClick: () => addRow() }}
            />
          </div>

          <div className="flex flex-col gap-1 text-sm">
            {plan.linContainers.length > 0 && (
              <span className="text-secondary">{plan.linContainers.length} new hand-receipt {plan.linContainers.length === 1 ? 'LIN' : 'LINs'}</span>
            )}
            <span className="text-primary font-medium">{plan.creates.length} new {plan.creates.length === 1 ? 'item' : 'items'}</span>
            {plan.updates.length > 0 && (
              <span className="text-primary font-medium">{plan.updates.length} existing {plan.updates.length === 1 ? 'item' : 'items'} — changes save in place</span>
            )}
            <span className="text-secondary">{plan.merges.length} merged into existing {plan.merges.length === 1 ? 'item' : 'items'}</span>
            {newZoneCount > 0 && (
              <span className="text-amber-600">{newZoneCount} new {newZoneCount === 1 ? 'zone' : 'zones'} will be created</span>
            )}
            {plan.deauthorizes.length > 0 && (
              <span className="text-amber-700">{plan.deauthorizes.length} dropped from BOM — de-authorized, still on hand</span>
            )}
            {blankNameCount > 0 && (
              <span className="text-red-500">{blankNameCount} new {blankNameCount === 1 ? 'row needs' : 'rows need'} a name</span>
            )}
          </div>
        </div>
      )}

      {step === 'importing' && (
        <div className="flex flex-col items-center justify-center gap-4 py-16">
          <LoadingSpinner />
          <p className="text-sm text-secondary">Applying {totalOps} changes…</p>
        </div>
      )}

      {step === 'done' && (
        <div className="flex flex-col items-center justify-center gap-4 py-16">
          <CheckCircle2 className="w-12 h-12 text-themegreen" />
          <p className="text-sm text-secondary">{appliedCount} changes applied</p>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-full px-6 py-3 text-sm font-medium bg-themeblue3 text-white"
          >
            Done
          </button>
        </div>
      )}
    </>
  )
})
