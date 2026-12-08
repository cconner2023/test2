import { createLogger } from './Logger'

const logger = createLogger('nativeBarcode')

export type NativeFormat = 'pdf417' | 'code_39' | 'data_matrix' | 'qr_code'

interface DetectedBarcode { rawValue: string }

export interface NativeDetector {
  detect(source: ImageBitmapSource): Promise<DetectedBarcode[]>
}

type DetectorCtor = {
  new (init?: { formats?: string[] }): NativeDetector
  getSupportedFormats(): Promise<string[]>
}

const cache = new Map<string, Promise<NativeDetector | null>>()

async function build(formats: NativeFormat[]): Promise<NativeDetector | null> {
  const ctor = (globalThis as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector
  if (!ctor) return null
  try {
    const supported = await ctor.getSupportedFormats()
    const usable = formats.filter(f => supported.includes(f))
    if (!usable.length) {
      logger.info('platform detector lacks', formats.join(','))
      return null
    }
    logger.info('platform detector ready:', usable.join(','))
    return new ctor({ formats: usable })
  } catch (err) {
    logger.warn('platform detector unavailable:', err)
    return null
  }
}

export function nativeDetector(formats: NativeFormat[]): Promise<NativeDetector | null> {
  const key = formats.join(',')
  let pending = cache.get(key)
  if (!pending) {
    pending = build(formats)
    cache.set(key, pending)
  }
  return pending
}

export async function detectTexts(
  detector: NativeDetector,
  source: ImageBitmapSource,
): Promise<string[]> {
  const found = await detector.detect(source)
  return found.map(b => b.rawValue).filter(Boolean)
}
