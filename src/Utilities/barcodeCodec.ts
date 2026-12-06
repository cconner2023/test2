/**
 * Barcode codec — compact encrypted Data Matrix encoding.
 *
 * Produces the smallest possible ASCII-safe barcode string by:
 *
 * 1. Binary packing: replaces "!{base64}" text segments with raw deflated
 *    bytes (\x00{2-byte-length}{bytes}), saving ~33% per segment.
 * 2. Outer deflateRaw: compresses the entire mixed buffer.
 * 3. AES-256-GCM encryption: PHI protection (+28 bytes for IV + auth tag).
 * 4. Base64 encoding: ASCII-safe for Data Matrix and ZXing decode.
 *
 * Output: "enc:" + base64(IV(12) + ciphertext + tag(16))
 *
 * Falls back to plain ASCII pipe-delimited when no encryption key available.
 */

import { deflateRaw, inflateRaw } from 'pako'
import bwipjs from 'bwip-js'
import { getBarcodeKey } from '../lib/cryptoService'
import { uint8ToBase64, base64ToUint8 } from './textCodec'
import { aesGcmEncrypt, aesGcmDecrypt } from '../lib/aesGcm'
import { logError } from './ErrorHandler'
import { splitEnvelope, splitPlaintext } from './barcodeParts'

// ---- Constants ----

/** Prefix for the encrypted barcode display/paste format. */
export const ENCRYPTED_PREFIX = 'enc:'

/**
 * Marker byte for embedded raw deflated blobs inside the mixed buffer.
 * 0x00 never appears in printable ASCII pipe-delimited content.
 */
const BLOB_MARKER = 0x00

// ---- Binary packing (strip base64 overhead from text segments) ----

/**
 * Replace each "!{base64}" compressed text segment with
 * \x00{2-byte big-endian length}{raw deflated bytes}, saving ~33% per segment.
 */
function packToMixedBinary(asciiPayload: string): Uint8Array {
  const parts = asciiPayload.split('|')
  const buffers: Uint8Array[] = []
  let totalLen = 0

  for (let pi = 0; pi < parts.length; pi++) {
    if (pi > 0) {
      buffers.push(new Uint8Array([0x7C])) // '|'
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
      packedSections.push(new Uint8Array([0x7E])) // '~'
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
      buffers.push(new Uint8Array([0x2C])) // ','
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

// ---- Unpack: restore mixed binary back to ASCII pipe-delimited string ----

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

// ---- Encrypt / Decrypt ----

/**
 * Encrypt an ASCII barcode payload.
 *
 * Pipeline: pack (strip base64) → deflateRaw → AES-GCM → "enc:" + base64
 *
 * Returns the "enc:{base64}" string, or null if no encryption key available.
 */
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


/**
 * Decrypt an "enc:{base64}" barcode string back to ASCII pipe-delimited format.
 *
 * Pipeline: base64 decode → AES-GCM decrypt → inflateRaw → unpack blobs → ASCII
 *
 * Returns the original ASCII string, or null on failure.
 */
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

/**
 * Decrypt raw bytes (from a binary Data Matrix scan) back to ASCII pipe-delimited format.
 *
 * Pipeline: AES-GCM decrypt → inflateRaw → unpack blobs → ASCII
 *
 * Skips base64 decode since raw bytes come directly from the scanner.
 */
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

/** One char per byte (0–255) — the string form of a binary-mode barcode. */
export function bytesToLatin1(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return s
}

/** Normalize a scanned barcode to its "enc:" form when it was binary-mode ciphertext. */
export function toEncryptedText(text: string): string {
  if (isEncryptedBarcode(text) || PRINTABLE_ASCII.test(text)) return text
  const bytes = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i)
  return ENCRYPTED_PREFIX + uint8ToBase64(bytes)
}

/** "enc:" form of a raw envelope (e.g. one reassembled from a multi-symbol set). */
export function envelopeToEncryptedText(envelope: Uint8Array): string {
  return ENCRYPTED_PREFIX + uint8ToBase64(envelope)
}

/** Check if a string is an encrypted barcode ("enc:" prefix). */
export function isEncryptedBarcode(text: string): boolean {
  return !!text && text.startsWith(ENCRYPTED_PREFIX)
}


// ---- 3-path decrypt waterfall ----

/**
 * 3-path barcode decrypt waterfall.
 * 1. Raw binary bytes (from BYTE_SEGMENTS or camera scanner)
 * 2. Text-mode encrypted barcode ("enc:{base64}")
 * 3. Binary-mode barcode decoded as ISO-8859-1 (no "enc:" prefix, no pipes)
 * Falls through to plaintext if no decrypt path matches.
 * Returns null if decryption was needed but failed (missing key).
 */
export async function decryptBarcodePayload(
  text: string,
  rawBytes?: Uint8Array | null,
): Promise<string | null> {
  // Path 1: raw binary bytes available
  if (rawBytes && rawBytes.length > 0 && !isEncryptedBarcode(text)) {
    const decrypted = await decryptBarcodeBytes(rawBytes)
    if (decrypted) return decrypted
  }

  // Path 2: text-mode encrypted barcode ("enc:{base64}")
  if (isEncryptedBarcode(text)) {
    return decryptBarcode(text)
  }

  // Path 3: binary-mode barcode decoded as ISO-8859-1. Plaintext payloads are
  // printable ASCII; ciphertext bytes essentially always include a byte outside it.
  // (A "no pipes" test misses most real payloads — random bytes often contain 0x7C.)
  if (!PRINTABLE_ASCII.test(text)) {
    const bytes = new Uint8Array(text.length)
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i)
    const decrypted = await decryptBarcodeBytes(bytes)
    if (decrypted) return decrypted
  }

  // Path 4: plain unencrypted pipe-delimited content
  return text
}

// ---- Shared Barcode Rendering ----

/**
 * Render a Data Matrix barcode to a canvas element.
 * Accepts an ASCII-safe string (plain pipe-delimited or "enc:{base64}").
 *
 * "enc:" payloads are printed as the raw ciphertext bytes in binary (Base256)
 * mode — same AES-GCM ciphertext, minus base64's 33% inflation. Scans come back
 * through decryptBarcodePayload paths 1/3. The "enc:" string stays the app-side
 * (copy/paste/display) form.
 */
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

// ---- Multi-symbol rendering ----

/** One printable Data Matrix symbol: latin1 bytes (binary) or plain ASCII text. */
export interface BarcodeSymbol {
  text: string
  binary: boolean
}

/**
 * The symbols to print for an encoded value. Short "enc:" envelopes and short
 * plain text → one symbol (unchanged legacy format); long ones → a 2–25 symbol
 * series (see barcodeParts.ts). The "enc:" string itself is never split.
 */
export function barcodeSymbols(encodedData: string): BarcodeSymbol[] {
  if (!isEncryptedBarcode(encodedData)) {
    const parts = splitPlaintext(encodedData)
    if (!parts) return [{ text: encodedData, binary: false }]
    return parts.map(bytes => ({ text: bytesToLatin1(bytes), binary: true }))
  }
  const envelope = base64ToUint8(encodedData.slice(ENCRYPTED_PREFIX.length))
  return splitEnvelope(envelope).map(bytes => ({ text: bytesToLatin1(bytes), binary: true }))
}

/** Render one symbol from barcodeSymbols() to a canvas. */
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
