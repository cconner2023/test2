import { BarcodeFormat } from '@zxing/library'
import { createReader, decodeCanvas, decodeImageBarcodeAs } from './barcodeImageDecode'
import { readCacBrn } from './cacBarcode'
import { detectTexts, nativeDetector } from './nativeBarcode'
import { locateSymbols, type SymbolRegion } from './symbolLocate'

const CAC_FORMATS = [BarcodeFormat.PDF_417, BarcodeFormat.CODE_39]

const LOCATE_SIDE = 1080
const PAD_W = 1.2
const PAD_H = 1.5
const UPSCALE_BELOW = 900
const NATIVE_TIMEOUT_MS = 1500

export type CacDecoder = (source: CanvasImageSource & ImageBitmapSource, W: number, H: number) => Promise<string | null>

export function createCacDecoder(): CacDecoder {
  const reader = createReader(CAC_FORMATS)
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  let nativeOff = false

  const locate = (source: CanvasImageSource, W: number, H: number): SymbolRegion[] => {
    const k = Math.min(1, LOCATE_SIDE / Math.min(W, H))
    const w = Math.round(W * k)
    const h = Math.round(H * k)
    canvas.width = w
    canvas.height = h
    ctx.drawImage(source, 0, 0, w, h)
    const px = ctx.getImageData(0, 0, w, h).data
    const lum = new Uint8ClampedArray(w * h)
    for (let i = 0; i < lum.length; i++) lum[i] = (px[i * 4] * 299 + px[i * 4 + 1] * 587 + px[i * 4 + 2] * 114) / 1000
    return locateSymbols(lum, w, h).map(r => ({ cx: r.cx / k, cy: r.cy / k, w: r.w / k, h: r.h / k, angle: r.angle }))
  }

  const decodeRegion = (source: CanvasImageSource, W: number, H: number, r: SymbolRegion): string | null => {
    const up = r.w < UPSCALE_BELOW ? 2 : 1
    canvas.width = Math.round(r.w * PAD_W * up)
    canvas.height = Math.round(r.h * PAD_H * up)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.translate(canvas.width / 2, canvas.height / 2)
    ctx.scale(up, up)
    ctx.rotate(-r.angle)
    ctx.translate(-r.cx, -r.cy)
    ctx.drawImage(source, 0, 0, W, H)
    try {
      return decodeCanvas(canvas, reader).text
    } catch {
      return null
    }
  }

  const detectNative = async (source: ImageBitmapSource): Promise<string[]> => {
    if (nativeOff) return []
    try {
      const native = await nativeDetector(['pdf417', 'code_39'])
      if (!native) { nativeOff = true; return [] }
      return await Promise.race([
        detectTexts(native, source),
        new Promise<never>((_, reject) => { setTimeout(() => reject(new Error('timeout')), NATIVE_TIMEOUT_MS) }),
      ])
    } catch {
      nativeOff = true
      return []
    }
  }

  return async (source, W, H) => {
    if (!W || !H) return null
    let other: string | null = null
    try {
      for (const region of locate(source, W, H)) {
        const text = decodeRegion(source, W, H, region)
        if (text === null) continue
        if (readCacBrn(text).kind === 'brn') return text
        other ??= text
      }
    } finally {
      canvas.width = 0
      canvas.height = 0
    }
    for (const text of await detectNative(source)) {
      if (readCacBrn(text).kind === 'brn') return text
      other ??= text
    }
    return other
  }
}

export async function decodeCacPhoto(file: File): Promise<string | null> {
  const bitmap = await createImageBitmap(file)
  try {
    const text = await createCacDecoder()(bitmap, bitmap.width, bitmap.height)
    if (text !== null) return text
  } finally {
    bitmap.close()
  }
  return decodeImageBarcodeAs(file, CAC_FORMATS).then(r => r.text, () => null)
}
