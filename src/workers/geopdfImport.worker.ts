/// <reference lib="webworker" />

import * as pdfjsLib from 'pdfjs-dist'
import {
  bboxToTileRange,
  lngToTileX,
  latToTileY,
  pickMaxZoom,
  tileToLngLat,
} from '../lib/mapImporters/tileMath'
import type { GeoPdfImportOptions, GeoPdfWorkerMessage } from '../lib/mapImporters/geopdfShared'

declare const self: DedicatedWorkerGlobalScope

;(pdfjsLib as unknown as { GlobalWorkerOptions: { workerSrc: string } }).GlobalWorkerOptions.workerSrc =
  new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()

interface InitMessage {
  file: ArrayBuffer
  options: GeoPdfImportOptions
}

self.addEventListener('message', async (event: MessageEvent<InitMessage>) => {
  const post = (msg: GeoPdfWorkerMessage) => self.postMessage(msg)
  try {
    const { file, options } = event.data
    const { bounds, pageNumber = 1, renderScale = 2, maxZoomCap = 14 } = options

    const pdf = await pdfjsLib.getDocument({ data: file, enableXfa: false }).promise
    if (pageNumber < 1 || pageNumber > pdf.numPages) {
      post({ kind: 'error', message: `Page ${pageNumber} out of range (PDF has ${pdf.numPages})` })
      return
    }
    const page = await pdf.getPage(pageNumber)
    const viewport = page.getViewport({ scale: renderScale })
    const sourceWidth = Math.ceil(viewport.width)
    const sourceHeight = Math.ceil(viewport.height)

    if (sourceWidth * sourceHeight > 64 * 1024 * 1024) {
      post({ kind: 'error', message: 'PDF render output exceeds memory limit (try a lower renderScale)' })
      return
    }

    const sourceCanvas = new OffscreenCanvas(sourceWidth, sourceHeight)
    const sourceCtx = sourceCanvas.getContext('2d')
    if (!sourceCtx) {
      post({ kind: 'error', message: 'Could not allocate source canvas' })
      return
    }
    await page.render({ canvasContext: sourceCtx as unknown as CanvasRenderingContext2D, viewport, canvas: sourceCanvas as unknown as HTMLCanvasElement }).promise

    const maxZoom = Math.min(maxZoomCap, pickMaxZoom(bounds, sourceWidth, sourceHeight, maxZoomCap))
    const minZoom = Math.max(0, maxZoom - 4)

    let totalTiles = 0
    for (let z = minZoom; z <= maxZoom; z++) {
      const r = bboxToTileRange(bounds, z)
      totalTiles += (r.xMax - r.xMin + 1) * (r.yMax - r.yMin + 1)
    }
    post({ kind: 'meta', minZoom, maxZoom, sourceWidth, sourceHeight, tileCount: totalTiles })

    const tileCanvas = new OffscreenCanvas(256, 256)
    const tileCtx = tileCanvas.getContext('2d')
    if (!tileCtx) {
      post({ kind: 'error', message: 'Could not allocate tile canvas' })
      return
    }

    const [west, south, east, north] = bounds
    const lngSpan = east - west
    const latSpan = north - south

    let done = 0
    let bytes = 0

    for (let z = minZoom; z <= maxZoom; z++) {
      const range = bboxToTileRange(bounds, z)
      for (let tx = range.xMin; tx <= range.xMax; tx++) {
        for (let ty = range.yMin; ty <= range.yMax; ty++) {
          const tlCorner = tileToLngLat(z, tx, ty)
          const brCorner = tileToLngLat(z, tx + 1, ty + 1)
          const srcX = ((tlCorner.lng - west) / lngSpan) * sourceWidth
          const srcY = ((north - tlCorner.lat) / latSpan) * sourceHeight
          const srcW = ((brCorner.lng - tlCorner.lng) / lngSpan) * sourceWidth
          const srcH = ((tlCorner.lat - brCorner.lat) / latSpan) * sourceHeight

          tileCtx.clearRect(0, 0, 256, 256)
          tileCtx.drawImage(
            sourceCanvas,
            srcX, srcY, srcW, srcH,
            0, 0, 256, 256,
          )
          const blob = await tileCanvas.convertToBlob({ type: 'image/png' })
          const buf = await blob.arrayBuffer()
          bytes += buf.byteLength
          post({ kind: 'tile', z, x: tx, y: ty, data: new Uint8Array(buf) })
          done++
          if (done % 20 === 0 || done === totalTiles) post({ kind: 'progress', done, total: totalTiles })
        }
      }
    }

    void lngToTileX
    void latToTileY

    post({ kind: 'done', sizeBytes: bytes })
  } catch (e) {
    post({ kind: 'error', message: e instanceof Error ? e.message : String(e) })
  }
})
