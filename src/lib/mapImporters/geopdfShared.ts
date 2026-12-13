
export interface GeoPdfImportOptions {
  bounds: [number, number, number, number]
  pageNumber?: number
  renderScale?: number
  maxZoomCap?: number
}

export type GeoPdfWorkerMessage =
  | { kind: 'meta'; minZoom: number; maxZoom: number; sourceWidth: number; sourceHeight: number; tileCount: number }
  | { kind: 'tile'; z: number; x: number; y: number; data: Uint8Array }
  | { kind: 'progress'; done: number; total: number }
  | { kind: 'done'; sizeBytes: number }
  | { kind: 'error'; message: string }
