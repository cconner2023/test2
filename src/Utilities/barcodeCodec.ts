
import { deflateRaw, inflateRaw } from 'pako'
import bwipjs from 'bwip-js'
import { getBarcodeKey } from '../lib/cryptoService'
import { uint8ToBase64, base64ToUint8 } from './textCodec'
import { aesGcmEncrypt, aesGcmDecrypt } from '../lib/aesGcm'
import { logError } from './ErrorHandler'
import { splitEnvelope, splitPlaintext } from './barcodeParts'


export const ENCRYPTED_PREFIX = 'enc:'

const BLOB_MARKER = 0x00


function packToMixedBinary(asciiPayload: string): Uint8Array {
  const parts = asciiPayload.split('|')
  const buffers: Uint8Array[] = []
  let totalLen = 0

  for (let pi = 0; pi < parts.length; pi++) {
    if (pi > 0) {
      buffers.push(new Uint8Array([0x7C]))
      totalLen += 1
    }

    const packed = packSegment(parts[pi])
    buffers.push(packed)
    totalLen += packed.length
  }

  const result = new Uint8Array(totalLen)
  let offset = 0
  for (const buf of buffers) {
    result.set(buf, offset)
    offset += buf.length
  }
  return result
}

function packSegment(segment: string): Uint8Array {
  const prefix = segment[0]

  if ((prefix === 'H' || prefix === 'h') && segment[1] === '!') {
    return packPrefixedBlob(prefix, segment.substring(2))
  }

  if ((prefix === 'P' || prefix === 'p') && segment[1] === '!') {
    return packPrefixedBlob(prefix, segment.substring(2))
  }

  if ((prefix === 'N' || prefix === 'n') && segment[1] === '!') {
    return packPrefixedBlob(prefix, segment.substring(2))
  }

  if ((prefix === 'X' || prefix === 'x' || prefix === 'M' || prefix === 'm') && segment[1] === '!') {
    return packPrefixedBlob(prefix, segment.substring(2))
  }

  if (prefix === 'P' && (segment.startsWith('P3:') || segment.startsWith('P2:'))) {
    return packPECompact(segment)
  }

  if (prefix === 'U' || prefix === 'u') {
    return packUserSegment(segment)
  }

  return new TextEncoder().encode(segment)
}

function packPrefixedBlob(prefix: string, base64Content: string): Uint8Array {
  const raw = base64ToUint8(base64Content)
  const prefixBytes = new TextEncoder().encode(prefix)
  const result = new Uint8Array(prefixBytes.length + 3 + raw.length)
  result.set(prefixBytes, 0)
  result[prefixBytes.length] = BLOB_MARKER
  result[prefixBytes.length + 1] = (raw.length >> 8) & 0xFF
  result[prefixBytes.length + 2] = raw.length & 0xFF
  result.set(raw, prefixBytes.length + 3)
  return result
}

function packPECompact(segment: string): Uint8Array {
  const sections = segment.split('~')
  const packedSections: Uint8Array[] = []
  let totalLen = 0

  for (let si = 0; si < sections.length; si++) {
    if (si > 0) {
      packedSections.push(new Uint8Array([0x7E]))
      totalLen += 1
    }

    const sec = sections[si]

    if (si === 3) {
      const packed = packAbnormalDetails(sec)
      packedSections.push(packed)
      totalLen += packed.length
    } else if (si === 4 && sec.startsWith('!')) {
      const raw = base64ToUint8(sec.substring(1))
      const blob = new Uint8Array(3 + raw.length)
      blob[0] = BLOB_MARKER
      blob[1] = (raw.length >> 8) & 0xFF
      blob[2] = raw.length & 0xFF
      blob.set(raw, 3)
      packedSections.push(blob)
      totalLen += blob.length
    } else {
      const bytes = new TextEncoder().encode(sec)
      packedSections.push(bytes)
      totalLen += bytes.length
    }
  }

  const result = new Uint8Array(totalLen)
  let offset = 0
  for (const buf of packedSections) {
    result.set(buf, offset)
    offset += buf.length
  }
  return result
}

function packAbnormalDetails(details: string): Uint8Array {
  if (!details) return new Uint8Array(0)

  const entries = details.split(',')
  const buffers: Uint8Array[] = []
  let totalLen = 0

  for (let ei = 0; ei < entries.length; ei++) {
    if (ei > 0) {
      buffers.push(new Uint8Array([0x2C]))
      totalLen += 1
    }

    const entry = entries[ei]
    const bangIdx = entry.indexOf('.!')
    if (bangIdx >= 0) {
      const prefixPart = entry.substring(0, bangIdx + 1)
      const base64Part = entry.substring(bangIdx + 2)
      const prefixBytes = new TextEncoder().encode(prefixPart)
      const raw = base64ToUint8(base64Part)
      const buf = new Uint8Array(prefixBytes.length + 3 + raw.length)
      buf.set(prefixBytes, 0)
      buf[prefixBytes.length] = BLOB_MARKER
      buf[prefixBytes.length + 1] = (raw.length >> 8) & 0xFF
      buf[prefixBytes.length + 2] = raw.length & 0xFF
      buf.set(raw, prefixBytes.length + 3)
      buffers.push(buf)
      totalLen += buf.length
    } else {
      const bytes = new TextEncoder().encode(entry)
      buffers.push(bytes)
      totalLen += bytes.length
    }
  }

  const result = new Uint8Array(totalLen)
  let offset = 0
  for (const buf of buffers) {
    result.set(buf, offset)
    offset += buf.length
  }
  return result
}

function packUserSegment(segment: string): Uint8Array {
  const segPrefix = segment[0]
  const value = segment.substring(1)
  const dotParts = value.split('.')
  if (dotParts.length >= 4) {
    const namesPart = dotParts.slice(3).join('.')
    if (namesPart.startsWith('!')) {
      const prefix = `${segPrefix}${dotParts[0]}.${dotParts[1]}.${dotParts[2]}.`
      const raw = base64ToUint8(namesPart.substring(1))
      const prefixBytes = new TextEncoder().encode(prefix)
      const result = new Uint8Array(prefixBytes.length + 3 + raw.length)
      result.set(prefixBytes, 0)
      result[prefixBytes.length] = BLOB_MARKER
      result[prefixBytes.length + 1] = (raw.length >> 8) & 0xFF
      result[prefixBytes.length + 2] = raw.length & 0xFF
      result.set(raw, prefixBytes.length + 3)
      return result
    }
  }
  return new TextEncoder().encode(segment)
}


function unpackFromMixedBinary(data: Uint8Array): string {
  let result = ''
  let i = 0

  while (i < data.length) {
    if (data[i] === BLOB_MARKER) {
      const len = (data[i + 1] << 8) | data[i + 2]
      const raw = data.slice(i + 3, i + 3 + len)
      result += '!' + uint8ToBase64(raw)
      i += 3 + len
    } else {
      result += String.fromCharCode(data[i])
      i += 1
    }
  }

  return result
}


export async function encryptBarcode(asciiPayload: string): Promise<string | null> {
  const key = await getBarcodeKey()
  if (!key) return null

  try {
    const packed = packToMixedBinary(asciiPayload)
    const compressed = deflateRaw(packed)

    const binary = await aesGcmEncrypt(key, compressed)

    return ENCRYPTED_PREFIX + uint8ToBase64(binary)
  } catch (err) {
    logError('barcodeCodec.encrypt', err)
    return null
  }
}


export async function decryptBarcode(text: string): Promise<string | null> {
  if (!text.startsWith(ENCRYPTED_PREFIX)) return null

  const key = await getBarcodeKey()
  if (!key) return null

  try {
    const binary = base64ToUint8(text.slice(ENCRYPTED_PREFIX.length))

    const plainBytes = await aesGcmDecrypt(key, binary)

    const inflated = inflateRaw(plainBytes)
    return unpackFromMixedBinary(inflated)
  } catch (err) {
    logError('barcodeCodec.decrypt', err)
    return null
  }
}

export async function decryptBarcodeBytes(bytes: Uint8Array, quiet = false): Promise<string | null> {
  const key = await getBarcodeKey()
  if (!key) return null

  try {
    const plainBytes = await aesGcmDecrypt(key, bytes)
    const inflated = inflateRaw(plainBytes)
    return unpackFromMixedBinary(inflated)
  } catch (err) {
    if (!quiet) logError('barcodeCodec.decryptBytes', err)
    return null
  }
}

const PRINTABLE_ASCII = /^[\x20-\x7E\r\n]*$/

export function bytesToLatin1(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return s
}

export function toEncryptedText(text: string): string {
  if (isEncryptedBarcode(text) || PRINTABLE_ASCII.test(text)) return text
  const bytes = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i)
  return ENCRYPTED_PREFIX + uint8ToBase64(bytes)
}

export function envelopeToEncryptedText(envelope: Uint8Array): string {
  return ENCRYPTED_PREFIX + uint8ToBase64(envelope)
}

export function isEncryptedBarcode(text: string): boolean {
  return !!text && text.startsWith(ENCRYPTED_PREFIX)
}



export async function decryptBarcodePayload(
  text: string,
  rawBytes?: Uint8Array | null,
): Promise<string | null> {
  if (rawBytes && rawBytes.length > 0 && !isEncryptedBarcode(text)) {
    const decrypted = await decryptBarcodeBytes(rawBytes)
    if (decrypted) return decrypted
  }

  if (isEncryptedBarcode(text)) {
    return decryptBarcode(text)
  }

  if (!PRINTABLE_ASCII.test(text)) {
    const bytes = new Uint8Array(text.length)
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i)
    const decrypted = await decryptBarcodeBytes(bytes)
    if (decrypted) return decrypted
  }

  return text
}


export function renderBarcodeToCanvas(
  canvas: HTMLCanvasElement,
  encodedData: string,
  options?: { scale?: number; padding?: number; backgroundcolor?: string }
): void {
  const binary = isEncryptedBarcode(encodedData)
  bwipjs.toCanvas(canvas, {
    bcid: 'datamatrix',
    text: binary ? bytesToLatin1(base64ToUint8(encodedData.slice(ENCRYPTED_PREFIX.length))) : encodedData,
    ...(binary ? { binarytext: true } : {}),
    scale: options?.scale ?? 2,
    paddingwidth: options?.padding ?? 3,
    paddingheight: options?.padding ?? 3,
    ...(options?.backgroundcolor ? { backgroundcolor: options.backgroundcolor } : {}),
  })
}


export interface BarcodeSymbol {
  text: string
  binary: boolean
}

export function barcodeSymbols(encodedData: string): BarcodeSymbol[] {
  if (!isEncryptedBarcode(encodedData)) {
    const parts = splitPlaintext(encodedData)
    if (!parts) return [{ text: encodedData, binary: false }]
    return parts.map(bytes => ({ text: bytesToLatin1(bytes), binary: true }))
  }
  const envelope = base64ToUint8(encodedData.slice(ENCRYPTED_PREFIX.length))
  return splitEnvelope(envelope).map(bytes => ({ text: bytesToLatin1(bytes), binary: true }))
}

export function renderBarcodeSymbol(
  canvas: HTMLCanvasElement,
  symbol: BarcodeSymbol,
  options?: { scale?: number; padding?: number; backgroundcolor?: string }
): void {
  bwipjs.toCanvas(canvas, {
    bcid: 'datamatrix',
    text: symbol.text,
    ...(symbol.binary ? { binarytext: true } : {}),
    scale: options?.scale ?? 2,
    paddingwidth: options?.padding ?? 3,
    paddingheight: options?.padding ?? 3,
    ...(options?.backgroundcolor ? { backgroundcolor: options.backgroundcolor } : {}),
  })
}
