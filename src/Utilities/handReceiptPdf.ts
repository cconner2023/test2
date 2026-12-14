import { inflate } from 'pako'
import type { LocalPropertyItem, UnitOfIssue } from '../Types/PropertyTypes'
import type { ParsedRow } from './PropertyCSV'
import { isLinContainer } from './propertyAuthorized'

const UNITS: UnitOfIssue[] = ['EA', 'SET', 'PR', 'BOT', 'PK', 'TUB']
const LIN_RE = /^[A-Z0-9]{6}$/

export interface HandReceiptLine {
  nsn: string
  name: string
  quantity: number
  unit: UnitOfIssue | null
  serials: string[]
}

export interface HandReceiptGroup {
  lin: string
  title: string
  lines: HandReceiptLine[]
}

export interface HandReceiptDoc {
  uic: string
  unit: string
  storageLocation: string
  date: string
  groups: HandReceiptGroup[]
}

export function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
}

function latin1(bytes: Uint8Array, start: number, end: number): string {
  let s = ''
  for (let i = start; i < end; i += 8192) {
    s += String.fromCharCode(...bytes.subarray(i, Math.min(end, i + 8192)))
  }
  return s
}

export function extractXfaDatasets(bytes: Uint8Array): string | null {
  const text = latin1(bytes, 0, bytes.length)
  const decoder = new TextDecoder('utf-8')
  const re = /stream\r?\n/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    const start = m.index + m[0].length
    const end = text.indexOf('endstream', start)
    if (end < 0) break
    if (text.slice(m.index - 3, m.index) === 'end') continue
    const objStart = text.lastIndexOf(' obj', m.index)
    const dict = objStart >= 0 ? text.slice(objStart, m.index) : ''
    re.lastIndex = end + 9
    if (/\/Subtype|\/Type\s*\/(XRef|ObjStm|XObject|Font)/.test(dict)) continue
    const len = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict)
    let stop = end
    if (len && start + Number(len[1]) <= end) stop = start + Number(len[1])
    else while (stop > start && (bytes[stop - 1] === 0x0a || bytes[stop - 1] === 0x0d)) stop--
    const raw = bytes.slice(start, stop)
    let body: string
    if (/\/FlateDecode/.test(dict)) {
      try {
        const out = inflate(raw)
        if (!out) continue
        body = decoder.decode(out)
      } catch {
        continue
      }
    } else if (!/\/Filter/.test(dict)) {
      body = decoder.decode(raw)
    } else {
      continue
    }
    if (body.includes('<xfa:datasets')) return body
  }
  return null
}

function txt(el: Element | null | undefined, tag: string): string {
  if (!el) return ''
  for (const c of Array.from(el.children)) if (c.localName === tag) return (c.textContent ?? '').trim()
  return ''
}

function child(el: Element, tag: string): Element | null {
  for (const c of Array.from(el.children)) if (c.localName === tag) return c
  return null
}

function kids(el: Element | null, tag: string): Element[] {
  if (!el) return []
  return Array.from(el.children).filter(c => c.localName === tag)
}

function cleanSerial(s: string): string {
  return /^\d{18}$/.test(s) ? s.replace(/^0+(?=\d)/, '') : s
}

export function formatNsn(raw: string): string {
  const s = raw.replace(/[^0-9A-Za-z]/g, '').toUpperCase()
  return s.length === 13 ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 9)}-${s.slice(9)}` : s
}

export function parseHandReceiptXml(xml: string): HandReceiptDoc | null {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length) return null
  const root = Array.from(doc.getElementsByTagName('*')).find(
    e => e.localName === 'data' && child(e, 'IM_RECEIPT') != null,
  )
  if (!root) return null

  const groups: HandReceiptGroup[] = []
  for (const g of kids(child(root, 'IM_RECEIPT'), 'DATA')) {
    const descr = txt(g, 'MPO_DESCR').replace(/\s+/g, ' ')
    const head = descr.split(' ')[0] ?? ''
    const lin = LIN_RE.test(head) ? head : ''
    const title = lin ? descr.slice(head.length).trim().replace(/[\s:]+$/, '') : descr
    const lines: HandReceiptLine[] = []
    for (const d of kids(child(g, 'RCPT_DETAIL'), 'DATA')) {
      const serials: string[] = []
      for (const row of kids(child(d, 'SERNR'), 'DATA')) {
        for (const c of Array.from(row.children)) {
          if (!/^SERNR\d+$/.test(c.localName)) continue
          const v = (c.textContent ?? '').trim()
          if (v) serials.push(cleanSerial(v))
        }
      }
      const unitRaw = (txt(d, 'MEINS') || txt(d, 'BUM_UI')).toUpperCase()
      const qty = parseInt(txt(d, 'LABST'), 10)
      lines.push({
        nsn: formatNsn(txt(d, 'NSN')),
        name: txt(d, 'MAKTX').replace(/\s+/g, ' '),
        quantity: Number.isFinite(qty) && qty > 0 ? qty : 0,
        unit: (UNITS as string[]).includes(unitRaw) ? (unitRaw as UnitOfIssue) : null,
        serials,
      })
    }
    if (lines.length) groups.push({ lin, title, lines })
  }

  return {
    uic: txt(root, 'IM_UIC'),
    unit: txt(root, 'IM_UNIT_DESC'),
    storageLocation: txt(root, 'IM_STOR_LOC_TXT'),
    date: txt(root, 'DATE'),
    groups,
  }
}

export async function parseHandReceiptPdf(file: File): Promise<HandReceiptDoc | null> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const xml = extractXfaDatasets(bytes)
  return xml ? parseHandReceiptXml(xml) : null
}

function nsnKey(s: string | null | undefined): string {
  return (s ?? '').replace(/[^0-9A-Za-z]/g, '').toLowerCase()
}

export function handReceiptRows(doc: HandReceiptDoc, existing: LocalPropertyItem[], location = ''): ParsedRow[] {
  const live = existing.filter(it => !it.deleted_at && !it.turned_in_at)
  const containerByLin = new Map<string, string>()
  for (const it of live) if (isLinContainer(it) && it.lin) containerByLin.set(it.lin.trim().toLowerCase(), it.id)
  const authKeys = new Set<string>()
  for (const it of live) {
    if (it.quantity_authorized == null || !it.parent_item_id) continue
    authKeys.add(it.parent_item_id + '||' + (nsnKey(it.nsn) || it.name.trim().toLowerCase()))
  }

  const base = {
    location, itemType: 'DI' as const, packSize: null, expiryDate: '', quantityAuthorized: null,
  }
  const rows: ParsedRow[] = []
  for (const g of doc.groups) {
    const containerId = g.lin ? containerByLin.get(g.lin.toLowerCase()) : undefined
    for (const ln of g.lines) {
      const common = {
        name: ln.name, nomenclature: ln.name, nsn: ln.nsn, lin: g.lin, unitOfIssue: ln.unit,
        ...(g.lin && g.title ? { linTitle: g.title } : {}),
      }
      const ident = nsnKey(ln.nsn) || ln.name.trim().toLowerCase()
      if (g.lin && !(containerId && authKeys.has(containerId + '||' + ident))) {
        rows.push({
          ...base, ...common, location: '', itemType: null,
          quantity: 0, quantityAuthorized: Math.max(1, ln.quantity), serialNumber: '',
        })
      }
      const serials = [...new Set(ln.serials)]
      for (const sn of serials) rows.push({ ...base, ...common, quantity: 1, serialNumber: sn })
      const rest = ln.quantity - serials.length
      if (rest > 0) rows.push({ ...base, ...common, quantity: rest, serialNumber: '' })
    }
  }
  return rows
}
