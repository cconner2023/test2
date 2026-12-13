import { useState, useCallback, useRef, useEffect } from 'react'
import { useImagePaste } from './useImagePaste'
import { useBarcodeScanner } from './useBarcodeScanner'
import { decodeImageBarcodes } from '../Utilities/barcodeImageDecode'
import { decryptBarcodePayload, decryptBarcodeBytes, envelopeToEncryptedText, toEncryptedText } from '../Utilities/barcodeCodec'
import { BarcodePartCollector, parseBarcodePart, scannedSymbolBytes, type BarcodePart } from '../Utilities/barcodeParts'

export interface BarcodeImportResult {
  payload: string
  encodedText: string
}

export interface BarcodePartProgress {
  received: number[]
  total: number
  otherSet: boolean
}

interface UseBarcodeImportOptions {
  onDecoded: (result: BarcodeImportResult) => void
  enabled?: boolean
}

function computeEncodedText(
  text: string,
  payload: string,
): string {
  if (payload === text) return text
  return toEncryptedText(text)
}

export function useBarcodeImport({ onDecoded, enabled = true }: UseBarcodeImportOptions) {
  const [importText, setImportText] = useState('')
  const [stagedImage, setStagedImage] = useState<{ file: File; url: string } | null>(null)
  const [isDecodingImage, setIsDecodingImage] = useState(false)
  const [error, setError] = useState('')
  const [scanRequested, setScanRequested] = useState(false)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const collectorRef = useRef(new BarcodePartCollector())
  const [partProgress, setPartProgress] = useState<BarcodePartProgress | null>(null)
  const stopScanningRef = useRef<() => void>(() => {})
  const onFrameRef = useRef<(text: string, bytes: Uint8Array | null) => boolean>(() => false)

  const {
    isScanning,
    error: scannerError,
    result: scanResult,
    resultBytes: scanResultBytes,
    startScanning,
    stopScanning,
    clearResult,
  } = useBarcodeScanner({ onFrame: (text, bytes) => onFrameRef.current(text, bytes) })
  stopScanningRef.current = stopScanning

  useEffect(() => {
    return () => { if (stagedImage) URL.revokeObjectURL(stagedImage.url) }
  }, [stagedImage])


  const decode = useCallback(async (text: string, rawBytes?: Uint8Array | null) => {
    setError('')
    try {
      const payload = await decryptBarcodePayload(text, rawBytes)
      if (!payload) {
        setError('Sign in and connect to sync encryption key')
        return
      }
      const encodedText = computeEncodedText(text, payload)
      onDecoded({ payload, encodedText })
    } catch (err: any) {
      setError(err.message || 'Failed to decode barcode')
    }
  }, [onDecoded])


  const clearParts = useCallback(() => {
    collectorRef.current.reset()
    setPartProgress(null)
  }, [])

  const syncProgress = useCallback(() => {
    const c = collectorRef.current
    setPartProgress(c.isEmpty ? null : { received: c.received, total: c.total, otherSet: false })
  }, [])

  const finishParts = useCallback(() => {
    const c = collectorRef.current
    const bytes = c.assemble()
    const plain = c.plain
    clearParts()
    const text = plain ? new TextDecoder().decode(bytes) : envelopeToEncryptedText(bytes)
    setImportText(text)
    decode(text)
  }, [clearParts, decode])

  const probeLegacy = useCallback(async (bytes: Uint8Array): Promise<boolean> => {
    const payload = await decryptBarcodeBytes(bytes, true)
    if (!payload) return false
    clearParts()
    stopScanningRef.current()
    setScanRequested(false)
    const encodedText = envelopeToEncryptedText(bytes)
    setImportText(encodedText)
    onDecoded({ payload, encodedText })
    return true
  }, [clearParts, onDecoded])

  const ingestPart = useCallback((part: BarcodePart, bytes: Uint8Array, probe: boolean): boolean => {
    const c = collectorRef.current
    const status = c.add(part)
    if (status === 'other-set') {
      setPartProgress(p => (p && !p.otherSet ? { ...p, otherSet: true } : p))
      return false
    }
    if (status === 'duplicate') {
      setPartProgress(p => (p?.otherSet ? { ...p, otherSet: false } : p))
      return false
    }
    if (probe && !part.plain && c.count === 1) void probeLegacy(bytes)
    if (c.isComplete) return true
    syncProgress()
    return false
  }, [probeLegacy, syncProgress])

  onFrameRef.current = (text, rawBytes) => {
    const bytes = scannedSymbolBytes(text, rawBytes)
    const part = parseBarcodePart(bytes)
    if (!part || !bytes) return false
    if (ingestPart(part, bytes, true)) {
      stopScanningRef.current()
      setScanRequested(false)
      finishParts()
    }
    return true
  }


  const decodeImage = useCallback(async (file: File) => {
    setIsDecodingImage(true)
    setError('')
    try {
      const c0 = collectorRef.current
      const known = c0.isEmpty || c0.setId === null ? null : { setId: c0.setId, indices: c0.received }
      const results = await decodeImageBarcodes(file, known)
      const first = results[0]
      const firstBytes = scannedSymbolBytes(first.text, first.byteSegments)
      const firstPart = parseBarcodePart(firstBytes)
      if (!firstPart || !firstBytes) {
        setImportText(toEncryptedText(first.text))
        await decode(first.text, first.byteSegments)
        return
      }
      if (!firstPart.plain && await probeLegacy(firstBytes)) return

      const c = collectorRef.current
      if (!c.isEmpty && c.add(firstPart) === 'other-set') c.reset()
      for (const r of results) {
        const bytes = scannedSymbolBytes(r.text, r.byteSegments)
        const part = parseBarcodePart(bytes)
        if (part && bytes) ingestPart(part, bytes, false)
      }
      if (c.isComplete) {
        finishParts()
      } else {
        syncProgress()
        setImportText('')
      }
    } catch {
      setError('No barcode found in image. Try a clearer photo or paste the string directly.')
    } finally {
      setIsDecodingImage(false)
    }
  }, [decode, probeLegacy, ingestPart, finishParts, syncProgress])


  const stageImage = useCallback((file: File) => {
    if (stagedImage) URL.revokeObjectURL(stagedImage.url)
    setStagedImage({ file, url: URL.createObjectURL(file) })
  }, [stagedImage])

  const clearStagedImage = useCallback(() => {
    if (stagedImage) URL.revokeObjectURL(stagedImage.url)
    setStagedImage(null)
  }, [stagedImage])

  const confirmStagedImage = useCallback(() => {
    if (!stagedImage) return
    const file = stagedImage.file
    setStagedImage(null)
    decodeImage(file)
  }, [stagedImage, decodeImage])

  useImagePaste(enabled, stageImage)


  const decodeText = useCallback((text: string) => {
    const trimmed = text.trim()
    if (!trimmed) { setError('Please enter or scan a barcode'); return }
    decode(trimmed)
  }, [decode])

  const handleSubmit = useCallback(() => {
    if (stagedImage) { confirmStagedImage(); return }
    decodeText(importText)
  }, [importText, stagedImage, confirmStagedImage, decodeText])


  const handleScan = useCallback(() => {
    setError('')
    setScanRequested(true)
  }, [])

  const handleStopScan = useCallback(() => {
    stopScanning()
    setScanRequested(false)
    clearParts()
  }, [stopScanning, clearParts])

  useEffect(() => {
    if (scanRequested && !isScanning) {
      const timer = setTimeout(() => {
        if (videoRef.current) startScanning(videoRef.current)
      }, 100)
      return () => clearTimeout(timer)
    }
  }, [scanRequested, isScanning, startScanning])

  useEffect(() => {
    if (scanResult) {
      setScanRequested(false)
      clearParts()
      setImportText(toEncryptedText(scanResult))
      const bytes = scanResultBytes
      clearResult()
      decode(scanResult, bytes)
    }
  }, [scanResult, scanResultBytes, clearResult, decode, clearParts])

  useEffect(() => {
    if (scannerError) setError(scannerError)
  }, [scannerError])

  useEffect(() => {
    if (error && importText) setError('')
  }, [importText, error])


  const reset = useCallback(() => {
    setImportText('')
    setError('')
    if (stagedImage) URL.revokeObjectURL(stagedImage.url)
    setStagedImage(null)
    clearParts()
    if (isScanning || scanRequested) { stopScanning(); setScanRequested(false) }
  }, [isScanning, scanRequested, stopScanning, stagedImage, clearParts])

  return {
    importText,
    setImportText,
    stagedImage,
    clearStagedImage,
    confirmStagedImage,
    stageImage,
    isDecodingImage,
    error,
    scanRequested,
    isScanning,
    videoRef,
    partProgress,
    resetParts: clearParts,
    handleScan,
    handleStopScan,
    handleSubmit,
    decodeText,
    reset,
  }
}
