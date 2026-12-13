
export interface MBTilesMeta {
  name: string
  format: string
  bounds?: [number, number, number, number]
  center?: [number, number]
  minzoom?: number
  maxzoom?: number
  attribution?: string
  description?: string
  raw: Record<string, string>
}

export function tmsYToXyzY(z: number, tmsY: number): number {
  return (1 << z) - 1 - tmsY
}

export function xyzYToTmsY(z: number, xyzY: number): number {
  return (1 << z) - 1 - xyzY
}

export function mimeForFormat(format: string): string {
  const f = format.toLowerCase()
  if (f === 'jpg' || f === 'jpeg') return 'image/jpeg'
  if (f === 'webp') return 'image/webp'
  if (f === 'pbf') return 'application/x-protobuf'
  return 'image/png'
}

export interface ImportProgress {
  done: number
  total: number
  bytesWritten?: number
}

export type MbtilesWorkerMessage =
  | { kind: 'meta'; meta: MBTilesMeta; tileCount: number }
  | { kind: 'tile'; z: number; x: number; y: number; data: Uint8Array }
  | { kind: 'progress'; done: number; total: number }
  | { kind: 'done'; sizeBytes: number }
  | { kind: 'error'; message: string }
