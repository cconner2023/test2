import type { LocalPropertyItem, LocalPropertyLocation, ItemType, UnitOfIssue } from '../Types/PropertyTypes'
import { isLinContainer, isZoneShadow } from './propertyAuthorized'
import { csvCell, restoreCsvFormula } from './csvSafe'
import { downloadCSVString } from './downloadUtils'
import { toDateKey } from './dates'

const ITEM_TYPES: ItemType[] = ['CI', 'DI', 'SI']
const UNITS_OF_ISSUE: UnitOfIssue[] = ['EA', 'SET', 'PR', 'BOT', 'PK', 'TUB']


const CSV_HEADERS = [
  'Item Name', 'Nomenclature', 'NSN', 'LIN',
  'Quantity', 'Quantity Authorized', 'Serial Number', 'Location',
  'Item Type', 'Unit of Issue', 'Pack Size', 'Expiration Date',
] as const

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function exportPropertyCSV(
  items: LocalPropertyItem[],
  locations: LocalPropertyLocation[],
): void {
  const locationMap = new Map<string, string>()
  for (const loc of locations) locationMap.set(loc.id, loc.name)

  const linByContainerId = new Map<string, string>()
  for (const it of items) if (isLinContainer(it) && it.lin) linByContainerId.set(it.id, it.lin)

  const rows = items
    .filter((item) => !isLinContainer(item) && !isZoneShadow(item))
    .map((item) => {
      const effectiveLin =
        item.lin ?? (item.parent_item_id ? linByContainerId.get(item.parent_item_id) ?? '' : '')
      return [
        csvCell(item.name),
        csvCell(item.nomenclature ?? ''),
        csvCell(item.nsn ?? ''),
        csvCell(effectiveLin),
        String(item.quantity),
        item.quantity_authorized == null ? '' : String(item.quantity_authorized),
        csvCell(item.serial_number ?? ''),
        csvCell(item.location_id ? locationMap.get(item.location_id) ?? '' : ''),
        item.item_type ?? 'DI',
        item.unit_of_issue ?? '',
        item.pack_size == null ? '' : String(item.pack_size),
        csvCell(item.expiry_date ?? ''),
      ]
    })

  const csv = [CSV_HEADERS.join(','), ...rows.map((r) => r.join(','))].join('\r\n')
  downloadCSVString(csv, `property-export-${toDateKey(new Date())}.csv`)
}


export function downloadCSVTemplate(): void {
  downloadCSVString(CSV_HEADERS.join(',') + '\r\n', 'property-import-template.csv')
}


export interface ParsedRow {
  itemId?: string
  name: string
  nomenclature: string
  nsn: string
  lin: string
  quantity: number
  quantityAuthorized: number | null
  serialNumber: string
  location: string
  locationId?: string
  itemType: ItemType | null
  unitOfIssue: UnitOfIssue | null
  packSize: number | null
  expiryDate: string
  linTitle?: string
}

type CsvColumn = Exclude<keyof ParsedRow, 'itemId' | 'linTitle' | 'locationId'>

const COLUMN_ALIASES: Record<CsvColumn, string[]> = {
  name: ['item name', 'name'],
  nomenclature: ['nomenclature'],
  nsn: ['nsn'],
  lin: ['lin'],
  quantity: ['quantity', 'qty', 'quantity on hand', 'on hand'],
  quantityAuthorized: ['quantity authorized', 'qty authorized', 'authorized', 'auth'],
  serialNumber: ['serial number', 'serial', 'serial no'],
  location: ['location'],
  itemType: ['item type', 'type', 'class'],
  unitOfIssue: ['unit of issue', 'ui', 'unit', 'u/i'],
  packSize: ['pack size', 'pack', 'issue qty', 'pack qty', 'per issue'],
  expiryDate: ['expiration date', 'expiry date', 'expiration', 'expiry', 'exp', 'exp date'],
}

export interface ParseResult {
  rows: ParsedRow[]
  errors: string[]
}

export function parsePropertyCSV(file: File): Promise<ParseResult> {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = () => {
      const text = reader.result as string
      resolve(parseCSVText(text))
    }
    reader.onerror = () => {
      resolve({ rows: [], errors: ['Failed to read file'] })
    }
    reader.readAsText(file)
  })
}

function parseCSVText(text: string): ParseResult {
  const lines = splitCSVLines(text.replace(/\r\n?/g, '\n'))
  if (lines.length === 0) return { rows: [], errors: ['File is empty'] }

  const headerFields = parseCSVRow(lines[0]).map((h) => h.trim().toLowerCase())
  const colIndex = (key: CsvColumn): number => {
    for (const alias of COLUMN_ALIASES[key]) {
      const idx = headerFields.indexOf(alias)
      if (idx !== -1) return idx
    }
    return -1
  }
  const idx = {
    name: colIndex('name'),
    nomenclature: colIndex('nomenclature'),
    nsn: colIndex('nsn'),
    lin: colIndex('lin'),
    quantity: colIndex('quantity'),
    quantityAuthorized: colIndex('quantityAuthorized'),
    serialNumber: colIndex('serialNumber'),
    location: colIndex('location'),
    itemType: colIndex('itemType'),
    unitOfIssue: colIndex('unitOfIssue'),
    packSize: colIndex('packSize'),
    expiryDate: colIndex('expiryDate'),
  }

  const dataLines = lines.slice(1)
  const rows: ParsedRow[] = []
  const errors: string[] = []

  if (idx.name === -1) {
    return { rows: [], errors: ['CSV is missing an "Item Name" column'] }
  }

  const cell = (fields: string[], i: number): string => (i === -1 ? '' : fields[i]?.trim() ?? '')

  for (let i = 0; i < dataLines.length; i++) {
    const lineNum = i + 2
    const fields = parseCSVRow(dataLines[i])

    if (fields.every((f) => f.trim() === '')) continue

    const name = cell(fields, idx.name)
    if (!name) {
      errors.push(`Row ${lineNum}: Item Name is required`)
      continue
    }

    const rawAuth = cell(fields, idx.quantityAuthorized)
    let quantityAuthorized: number | null = null
    if (rawAuth !== '') {
      const parsed = parseInt(rawAuth, 10)
      if (isNaN(parsed) || parsed < 0 || !Number.isInteger(Number(rawAuth))) {
        errors.push(`Row ${lineNum}: Quantity Authorized must be a non-negative integer (got "${rawAuth}")`)
        continue
      }
      quantityAuthorized = parsed
    }

    const rawQty = cell(fields, idx.quantity)
    let quantity = quantityAuthorized != null ? 0 : 1
    if (rawQty !== '') {
      const parsed = parseInt(rawQty, 10)
      if (isNaN(parsed) || parsed < 0 || !Number.isInteger(Number(rawQty))) {
        errors.push(`Row ${lineNum}: Quantity must be a non-negative integer (got "${rawQty}")`)
        continue
      }
      quantity = parsed
    }

    const rawType = cell(fields, idx.itemType).toUpperCase()
    let itemType: ItemType | null = null
    if (rawType !== '') {
      if (!(ITEM_TYPES as string[]).includes(rawType)) {
        errors.push(`Row ${lineNum}: Item Type must be one of CI, DI, SI (got "${rawType}")`)
        continue
      }
      itemType = rawType as ItemType
    }

    const rawUnit = cell(fields, idx.unitOfIssue).toUpperCase()
    let unitOfIssue: UnitOfIssue | null = null
    if (rawUnit !== '') {
      if (!(UNITS_OF_ISSUE as string[]).includes(rawUnit)) {
        errors.push(`Row ${lineNum}: Unit of Issue must be one of ${UNITS_OF_ISSUE.join(', ')} (got "${rawUnit}")`)
        continue
      }
      unitOfIssue = rawUnit as UnitOfIssue
    }

    const rawPack = cell(fields, idx.packSize)
    let packSize: number | null = null
    if (rawPack !== '') {
      const parsed = parseInt(rawPack, 10)
      if (isNaN(parsed) || parsed < 1 || !Number.isInteger(Number(rawPack))) {
        errors.push(`Row ${lineNum}: Pack Size must be a positive integer (got "${rawPack}")`)
        continue
      }
      packSize = parsed
    }

    const rawExp = cell(fields, idx.expiryDate)
    let expiryDate = ''
    if (rawExp !== '') {
      if (ISO_DATE_RE.test(rawExp) && !Number.isNaN(Date.parse(rawExp))) {
        expiryDate = rawExp
      } else {
        errors.push(`Row ${lineNum}: Expiration Date must be YYYY-MM-DD (got "${rawExp}") — left blank`)
      }
    }

    rows.push({
      name,
      nomenclature: cell(fields, idx.nomenclature),
      nsn: cell(fields, idx.nsn),
      lin: cell(fields, idx.lin),
      quantity,
      quantityAuthorized,
      serialNumber: cell(fields, idx.serialNumber),
      location: cell(fields, idx.location),
      itemType,
      unitOfIssue,
      packSize,
      expiryDate,
    })
  }

  return { rows, errors }
}

function splitCSVLines(text: string): string[] {
  const lines: string[] = []
  let current = ''
  let inQuotes = false

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '"') {
      inQuotes = !inQuotes
      current += ch
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && text[i + 1] === '\n') i++
      if (current.trim() !== '') lines.push(current)
      current = ''
    } else {
      current += ch
    }
  }
  if (current.trim() !== '') lines.push(current)
  return lines
}

function parseCSVRow(line: string): string[] {
  const fields: string[] = []
  let current = ''
  let inQuotes = false

  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        current += ch
      }
    } else {
      if (ch === '"') {
        inQuotes = true
      } else if (ch === ',') {
        fields.push(current)
        current = ''
      } else {
        current += ch
      }
    }
  }
  fields.push(current)
  return fields.map(restoreCsvFormula)
}


export type MergeMode = 'set' | 'add'

export interface MergeUpdate {
  itemId: string
  name: string
  oldQty: number
  newQty: number
  oldAuth: number | null
  newAuth: number | null
  qtyChanged: boolean
  authChanged: boolean
}

export interface Deauthorize {
  itemId: string
  name: string
  onHand: number
}

export interface ReconcilePlan {
  linContainers: string[]
  linNames: Record<string, string>
  creates: ParsedRow[]
  merges: MergeUpdate[]
  deauthorizes: Deauthorize[]
  updates: ParsedRow[]
}

function norm(s: string | null | undefined): string {
  return (s ?? '').trim().toLowerCase()
}

function pushKey(map: Map<string, LocalPropertyItem[]>, key: string, item: LocalPropertyItem): void {
  if (!key) return
  const arr = map.get(key)
  if (arr) arr.push(item)
  else map.set(key, [item])
}

function nsnNorm(s: string | null | undefined): string {
  return norm(s).replace(/[^0-9a-z]/g, '')
}

function identOf(nsn: string | null | undefined, name: string): string {
  const n = nsnNorm(nsn)
  return n ? 'nsn:' + n : 'name:' + norm(name)
}

export function reconcileImport(
  rows: ParsedRow[],
  existing: LocalPropertyItem[],
  opts: { mergeMode: MergeMode; deauthorize?: boolean } = { mergeMode: 'set' },
): ReconcilePlan {
  const live = existing.filter((it) => !it.deleted_at && !it.turned_in_at)

  const containerByLin = new Map<string, string>()
  const linByContainerId = new Map<string, string>()
  for (const it of live) {
    if (!isLinContainer(it)) continue
    const l = norm(it.lin)
    if (!l) continue
    containerByLin.set(l, it.id)
    linByContainerId.set(it.id, l)
  }

  const itemScope = (it: LocalPropertyItem): string => {
    if (it.parent_item_id) {
      const pl = linByContainerId.get(it.parent_item_id)
      return pl ? 'lin:' + pl : 'p:' + it.parent_item_id
    }
    const l = norm(it.lin)
    return l ? 'lin:' + l : 'top'
  }
  const rowScope = (row: ParsedRow): string => (norm(row.lin) ? 'lin:' + norm(row.lin) : 'top')

  const bySerial = new Map<string, LocalPropertyItem[]>()
  const tracked = new Map<string, LocalPropertyItem[]>()
  const loose = new Map<string, LocalPropertyItem[]>()
  for (const it of live) {
    if (isLinContainer(it) || isZoneShadow(it)) continue
    if (it.is_serialized || norm(it.serial_number)) {
      pushKey(bySerial, norm(it.serial_number), it)
      continue
    }
    const k = itemScope(it) + '||' + identOf(it.nsn, it.name)
    if (it.quantity_authorized != null) pushKey(tracked, k, it)
    else pushKey(loose, k, it)
  }

  const consumed = new Set<string>()
  const takeFirst = (map: Map<string, LocalPropertyItem[]>, key: string, nsn = ''): LocalPropertyItem | null => {
    if (!key) return null
    const arr = map.get(key)
    if (!arr) return null
    let fallback: LocalPropertyItem | null = null
    for (const it of arr) {
      if (consumed.has(it.id)) continue
      if (!nsn || nsnNorm(it.nsn) === nsn) return it
      fallback ??= it
    }
    return fallback
  }

  const creates: ParsedRow[] = []
  const merges: MergeUpdate[] = []
  const updates: ParsedRow[] = []

  for (const row of rows) if (row.itemId) consumed.add(row.itemId)

  for (const row of rows) {
    if (row.itemId) {
      updates.push(row)
      continue
    }
    const serial = norm(row.serialNumber)
    const key = rowScope(row) + '||' + identOf(row.nsn, row.name)
    const match = serial
      ? takeFirst(bySerial, serial, nsnNorm(row.nsn))
      : row.quantityAuthorized != null
        ? takeFirst(tracked, key)
        : takeFirst(loose, key)

    if (!match) {
      creates.push(row)
      continue
    }

    consumed.add(match.id)
    const oldQty = match.quantity
    const newQty = opts.mergeMode === 'add' ? oldQty + row.quantity : row.quantity
    const oldAuth = match.quantity_authorized ?? null
    const newAuth = row.quantityAuthorized != null ? row.quantityAuthorized : oldAuth
    const qtyChanged = newQty !== oldQty
    const authChanged = oldAuth !== newAuth
    if (qtyChanged || authChanged) {
      merges.push({ itemId: match.id, name: match.name, oldQty, newQty, oldAuth, newAuth, qtyChanged, authChanged })
    }
  }

  const linContainers: string[] = []
  const linNames: Record<string, string> = {}
  const seenLin = new Set<string>()
  for (const row of creates) {
    const l = norm(row.lin)
    if (!l || containerByLin.has(l) || seenLin.has(l)) continue
    seenLin.add(l)
    linContainers.push(row.lin.trim())
    const title = row.linTitle?.trim()
    if (title) linNames[row.lin.trim()] = title
  }

  const authScopes = new Set<string>()
  for (const row of rows) if (!row.itemId && row.quantityAuthorized != null) authScopes.add(rowScope(row))
  const deauthorizes: Deauthorize[] = []
  if (authScopes.size > 0 && opts.deauthorize !== false) {
    for (const it of live) {
      if (isLinContainer(it) || isZoneShadow(it)) continue
      if (it.is_serialized || norm(it.serial_number)) continue
      if (it.quantity_authorized != null && !consumed.has(it.id) && authScopes.has(itemScope(it))) {
        deauthorizes.push({ itemId: it.id, name: it.name, onHand: it.quantity })
      }
    }
  }

  return { linContainers, linNames, creates, merges, deauthorizes, updates }
}

