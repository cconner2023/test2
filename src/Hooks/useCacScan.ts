import { useCallback, useEffect, useRef, useState } from 'react'
import { BarcodeFormat, type MultiFormatReader } from '@zxing/library'
import { createReader, decodeCanvas } from '@/Utilities/barcodeImageDecode'
import {
  cacGuide, rectToPixels, readCacBrn, CAC_MIN_FRAME_WIDTH, type CacRead,
} from '@/Utilities/cacBarcode'
import { nativeDetector, detectTexts, type NativeDetector } from '@/Utilities/nativeBarcode'
import { createLogger } from '@/Utilities/Logger'

const logger = createLogger('useCacScan')

export const CAC_FORMATS = [BarcodeFormat.PDF_417, BarcodeFormat.CODE_39]

const CAMERA_KEY = 'cac.cameraId'
const TICK_MS = 120
const FULL_FRAME_EVERY = 8
const SHARPEN_EVERY = 3
const SHARPEN_MAX_ROI_W = 900
const STALL_MS = 6000
const HINT_MS = 2600
const BLUR_MIN = 4
const BLUR_SUSTAIN_MS = 1200
const AIM_SUSTAIN_MS = 400
const DARK_MIN = 0.08
const NATIVE_FORMATS = ['pdf417', 'code_39'] as const
const NATIVE_ROI_EVERY = 2
const RESCUE_MAX_WIDTH = 2560
const RESCUE_MAX_HEIGHT = 1440

export type CacCoach =
  | 'starting'
  | 'aim'
  | 'blurry'
  | 'looking'
  | 'linear'
  | 'unknown'
  | 'lowres'
  | 'stalled'

export interface CacCamera {
  deviceId: string
  label: string
}

interface Metrics {
  focus: number
  dark: number
}

function luminance(d: Uint8ClampedArray, i: number): number {
  return (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000
}

function measure(data: Uint8ClampedArray, w: number, h: number): Metrics {
  let grad = 0
  let gradN = 0
  let lumSum = 0
  let lumN = 0
  for (let y = 0; y < h; y += 2) {
    let prev = luminance(data, y * w * 4)
    lumSum += prev
    lumN++
    for (let x = 1; x < w; x++) {
      const v = luminance(data, (y * w + x) * 4)
      const d = v - prev
      grad += d * d
      gradN++
      prev = v
      lumSum += v
      lumN++
    }
  }
  const mean = lumSum / Math.max(1, lumN)
  const focus = mean > 1 ? (Math.sqrt(grad / Math.max(1, gradN)) / mean) * 100 : 0

  const thr = mean - 20
  let darkN = 0
  for (let y = 0; y < h; y += 4) {
    for (let x = 0; x < w; x += 4) {
      if (luminance(data, (y * w + x) * 4) < thr) darkN++
    }
  }
  const sampled = Math.ceil(h / 4) * Math.ceil(w / 4)
  return { focus, dark: darkN / Math.max(1, sampled) }
}

function sharpen2x(src: HTMLCanvasElement, dst: HTMLCanvasElement): void {
  const w = src.width * 2
  const h = src.height * 2
  dst.width = w
  dst.height = h
  const ctx = dst.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(src, 0, 0, w, h)

  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  const n = w * h
  const gray = new Float32Array(n)
  for (let i = 0; i < n; i++) gray[i] = luminance(d, i * 4)

  const tmp = new Float32Array(n)
  for (let y = 0; y < h; y++) {
    const row = y * w
    for (let x = 0; x < w; x++) {
      const a = gray[row + (x > 0 ? x - 1 : 0)]
      const b = gray[row + x]
      const c = gray[row + (x < w - 1 ? x + 1 : w - 1)]
      tmp[row + x] = (a + b + c) / 3
    }
  }
  for (let y = 0; y < h; y++) {
    const row = y * w
    const up = (y > 0 ? y - 1 : 0) * w
    const dn = (y < h - 1 ? y + 1 : h - 1) * w
    for (let x = 0; x < w; x++) {
      const blur = (tmp[up + x] + tmp[row + x] + tmp[dn + x]) / 3
      let v = gray[row + x] + (gray[row + x] - blur) * 1.4
      v = v < 0 ? 0 : v > 255 ? 255 : v
      const o = (row + x) * 4
      d[o] = v
      d[o + 1] = v
      d[o + 2] = v
    }
  }
  ctx.putImageData(img, 0, 0)
}

export function useCacScan({ active, onRead }: {
  active: boolean
  onRead: (read: CacRead) => boolean
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const trackRef = useRef<MediaStreamTrack | null>(null)
  const torchOnRef = useRef(false)
  const timerRef = useRef<number | null>(null)
  const runningRef = useRef(false)
  const onReadRef = useRef(onRead)
  onReadRef.current = onRead

  const [deviceId, setDeviceId] = useState<string | null>(
    () => (typeof localStorage === 'undefined' ? null : localStorage.getItem(CAMERA_KEY)),
  )
  const [cameras, setCameras] = useState<CacCamera[]>([])
  const [aspect, setAspect] = useState(16 / 9)
  const [frameWidth, setFrameWidth] = useState(0)
  const [coach, setCoach] = useState<CacCoach>('starting')
  const [error, setError] = useState<string | null>(null)
  const [torchable, setTorchable] = useState(false)
  const [torchOn, setTorchOn] = useState(false)

  const toggleTorch = useCallback(async () => {
    const track = trackRef.current
    if (!track) return
    const next = !torchOnRef.current
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as unknown as MediaTrackConstraintSet] })
      torchOnRef.current = next
      setTorchOn(next)
    } catch (err) {
      logger.warn('torch toggle failed:', err)
      setTorchable(false)
    }
  }, [])

  const selectCamera = useCallback((id: string) => {
    setDeviceId(id)
    try { localStorage.setItem(CAMERA_KEY, id) } catch {}
  }, [])

  useEffect(() => {
    if (!active) return
    let cancelled = false

    const roiCanvas = document.createElement('canvas')
    const roiCtx = roiCanvas.getContext('2d', { willReadFrequently: true })!
    const sharpCanvas = document.createElement('canvas')
    const fullCanvas = document.createElement('canvas')
    const fullCtx = fullCanvas.getContext('2d')!
    const detach: Array<() => void> = []
    let reader: MultiFormatReader | null = null
    let native: NativeDetector | null = null

    let tick = 1
    let startedAt = 0
    let blurSince = 0
    let aimSince = 0
    let hintUntil = 0
    let hint: CacCoach | null = null
    let lowRes = false

    const stop = () => {
      runningRef.current = false
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      while (detach.length) detach.pop()!()
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop())
        streamRef.current = null
      }
      if (videoRef.current) videoRef.current.srcObject = null
      trackRef.current = null
      torchOnRef.current = false
      setTorchOn(false)
      setTorchable(false)
    }

    const refreshCameras = async () => {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices()
        if (cancelled) return
        setCameras(
          devices
            .filter(d => d.kind === 'videoinput')
            .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Camera ${i + 1}` })),
        )
      } catch {}
    }

    const attempt = (canvas: HTMLCanvasElement): CacRead | null => {
      reader ??= createReader(CAC_FORMATS)
      try {
        return readCacBrn(decodeCanvas(canvas, reader).text)
      } catch {
        return null
      }
    }

    const attemptNative = async (source: ImageBitmapSource): Promise<CacRead | null> => {
      if (!native) return null
      let other: CacRead | null = null
      try {
        for (const text of await detectTexts(native, source)) {
          const read = readCacBrn(text)
          if (read.kind === 'brn') return read
          if (read.kind === 'unknown') logger.info('platform read is not a CAC, length', text.length)
          other ??= read
        }
      } catch (err) {
        logger.warn('platform detect failed, falling back to zxing:', err)
        native = null
      }
      return other
    }

    const consume = (read: CacRead | null): boolean => {
      if (!read) return false
      if (read.kind === 'brn') return onReadRef.current(read)
      hint = read.kind === 'linear' ? 'linear' : 'unknown'
      hintUntil = Date.now() + HINT_MS
      startedAt = Date.now()
      return onReadRef.current(read)
    }

    const run = async (): Promise<boolean> => {
      const video = videoRef.current
      if (!video || !video.videoWidth) return false

      const vw = video.videoWidth
      const vh = video.videoHeight
      const { roi } = cacGuide(vw / vh)
      const r = rectToPixels(roi, vw, vh)

      roiCanvas.width = r.w
      roiCanvas.height = r.h
      roiCtx.drawImage(video, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h)

      let done = false

      if (native) {
        done = consume(await attemptNative(video))
        if (!done && native && tick % NATIVE_ROI_EVERY === 0) {
          done = consume(await attemptNative(roiCanvas))
        }
      }

      if (!native) {
        if (!done) done = consume(attempt(roiCanvas))

        if (!done && r.w < SHARPEN_MAX_ROI_W && tick % SHARPEN_EVERY === 0) {
          sharpen2x(roiCanvas, sharpCanvas)
          done = consume(attempt(sharpCanvas))
        }

        if (!done && tick % FULL_FRAME_EVERY === 0) {
          fullCanvas.width = vw
          fullCanvas.height = vh
          fullCtx.drawImage(video, 0, 0)
          done = consume(attempt(fullCanvas))
        }
      }

      if (done) return true

      const m = measure(roiCtx.getImageData(0, 0, r.w, r.h).data, r.w, r.h)
      const now = Date.now()
      blurSince = m.focus < BLUR_MIN ? (blurSince || now) : 0
      aimSince = m.dark < DARK_MIN ? (aimSince || now) : 0

      let next: CacCoach
      if (hint && now < hintUntil) next = hint
      else if (lowRes) next = 'lowres'
      else if (aimSince && now - aimSince > AIM_SUSTAIN_MS) next = 'aim'
      else if (blurSince && now - blurSince > BLUR_SUSTAIN_MS) next = 'blurry'
      else if (now - startedAt > STALL_MS) next = 'stalled'
      else next = 'looking'
      setCoach(next)
      return false
    }

    const loop = () => {
      if (cancelled || !runningRef.current) return
      void (async () => {
        let done = false
        try {
          done = await run()
        } catch (err) {
          logger.warn('scan tick failed:', err)
        }
        if (cancelled || !runningRef.current) return
        if (done) { stop(); return }
        tick++
        timerRef.current = window.setTimeout(loop, TICK_MS)
      })()
    }

    const fail = (message: string) => {
      stop()
      setError(message)
      void refreshCameras()
    }

    ;(async () => {
      setError(null)
      setCoach('starting')
      const base: MediaTrackConstraints = { width: { ideal: 2560 }, height: { ideal: 1440 } }
      let stream: MediaStream
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: deviceId
            ? { ...base, deviceId: { exact: deviceId } }
            : { ...base, facingMode: { ideal: 'environment' } },
        })
      } catch (err) {
        if (cancelled) return
        const e = err as DOMException
        if (deviceId && (e.name === 'OverconstrainedError' || e.name === 'NotFoundError')) {
          try { localStorage.removeItem(CAMERA_KEY) } catch {}
          setDeviceId(null)
          return
        }
        logger.warn('camera open failed:', err)
        fail(
          e.name === 'NotAllowedError' ? 'Camera permission denied. Allow camera access and try again.'
            : e.name === 'NotFoundError' ? 'No camera found on this device.'
            : e.name === 'NotReadableError' ? 'The camera is in use by another application.'
            : e.message || 'Camera could not be started.',
        )
        return
      }

      if (cancelled) { stream.getTracks().forEach(t => t.stop()); return }
      streamRef.current = stream

      try {
        const track = stream.getVideoTracks()[0]
        trackRef.current = track
        const caps = (track.getCapabilities?.() ?? {}) as MediaTrackCapabilities & {
          torch?: boolean
          focusMode?: string[]
        }
        const settled = track.getSettings().width ?? 0
        logger.info('camera opened at', settled, 'max', caps.width?.max ?? '?')

        if (settled && settled < CAC_MIN_FRAME_WIDTH && (caps.width?.max ?? 0) > settled) {
          try {
            await track.applyConstraints({
              width: { ideal: Math.min(caps.width!.max!, RESCUE_MAX_WIDTH) },
              height: { ideal: Math.min(caps.height?.max ?? RESCUE_MAX_HEIGHT, RESCUE_MAX_HEIGHT) },
            })
            logger.info('camera rescued to', track.getSettings().width ?? 0)
          } catch (err) {
            logger.warn('resolution rescue failed:', err)
          }
        }
        if (cancelled) return

        if (!caps.focusMode || caps.focusMode.includes('continuous')) {
          try {
            await track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as unknown as MediaTrackConstraintSet] })
          } catch {}
        }
        setTorchable(caps.torch === true)
        if (cancelled) return

        let video = videoRef.current
        for (let i = 0; !video && i < 20; i++) {
          await new Promise(r => setTimeout(r, 50))
          if (cancelled) return
          video = videoRef.current
        }
        if (!video) { fail('The camera preview could not be attached.'); return }

        video.srcObject = stream
        await video.play()
        if (cancelled) return

        const readSize = () => {
          const w = video!.videoWidth || track.getSettings().width || 0
          const h = video!.videoHeight || track.getSettings().height || 0
          lowRes = w > 0 && w < CAC_MIN_FRAME_WIDTH
          setFrameWidth(w)
          if (w && h) setAspect(w / h)
        }
        readSize()
        const el = video
        el.addEventListener('resize', readSize)
        detach.push(() => el.removeEventListener('resize', readSize))

        void refreshCameras()

        native = await nativeDetector([...NATIVE_FORMATS])
        if (cancelled) return
        startedAt = Date.now()
        runningRef.current = true
        loop()
      } catch (err) {
        if (cancelled) return
        logger.warn('camera start failed:', err)
        fail((err as Error).message || 'Camera could not be started.')
      }
    })()

    return () => {
      cancelled = true
      stop()
    }
  }, [active, deviceId])

  return {
    videoRef, aspect, frameWidth, coach, error, cameras, deviceId, selectCamera,
    torchable, torchOn, toggleTorch,
  }
}
