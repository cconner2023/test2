import { parseItemTag } from './itemLabelCodec'
import { parseZoneTag } from './zoneLabelCodec'
import { scannedSymbolBytes, parseBarcodePart } from './barcodeParts'

export type ScanTagKind = 'item' | 'zone'

export interface ScanTag {
  kind: ScanTagKind
  id: string
}

const MAGIC = 0xbc
const TAG_LENGTH = 18
const KIND_CODE: Record<ScanTagKind, number> = { item: 0x01, zone: 0x02 }
const CODE_KIND: Record<number, ScanTagKind> = { 0x01: 'item', 0x02: 'zone' }

function uuidToBytes(id: string): Uint8Array | null {
  const hex = id.replace(/-/g, '').toLowerCase()
  if (!/^[0-9a-f]{32}$/.test(hex)) return null
  const out = new Uint8Array(16)
  for (let i = 0; i < 16; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}

function bytesToUuid(bytes: Uint8Array): string {
  let hex = ''
  for (let i = 0; i < 16; i++) hex += bytes[i].toString(16).padStart(2, '0')
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join('-')
}

export function encodeScanTagBytes(kind: ScanTagKind, id: string): Uint8Array | null {
  const uuid = uuidToBytes(id)
  if (!uuid) return null
  const out = new Uint8Array(TAG_LENGTH)
  out[0] = MAGIC
  out[1] = KIND_CODE[kind]
  out.set(uuid, 2)
  return out
}

export function encodeScanTagLatin1(kind: ScanTagKind, id: string): string | null {
  const bytes = encodeScanTagBytes(kind, id)
  if (!bytes) return null
  let text = ''
  for (let i = 0; i < bytes.length; i++) text += String.fromCharCode(bytes[i])
  return text
}

function parseTagBytes(bytes: Uint8Array | null): ScanTag | null {
  if (!bytes || bytes.length < TAG_LENGTH) return null
  if (bytes[0] !== MAGIC) return null
  const kind = CODE_KIND[bytes[1]]
  if (!kind) return null
  return { kind, id: bytesToUuid(bytes.subarray(2, TAG_LENGTH)) }
}

export function parseScanTag(text: string | null | undefined, bytes?: Uint8Array | null): ScanTag | null {
  const binary = parseTagBytes(scannedSymbolBytes(text ?? '', bytes))
  if (binary) return binary
  const zoneId = parseZoneTag(text)
  if (zoneId) return { kind: 'zone', id: zoneId }
  const itemId = parseItemTag(text)
  if (itemId) return { kind: 'item', id: itemId }
  return null
}

export function isNoteBarcode(text: string | null | undefined, bytes?: Uint8Array | null): boolean {
  if (text?.startsWith('enc:')) return true
  return parseBarcodePart(scannedSymbolBytes(text ?? '', bytes)) !== null
}
