export interface BakePalette {
  background: string
  water: string
  green: string
  urban: string
  building: string
  buildingLine: string
  minor: string
  major: string
  highway: string
  text: string
  textSoft: string
  halo: string
  waterText: string
}

export interface BakeRequest {
  id: number
  buf: ArrayBuffer
  z: number
  dz: number
  sx: number
  sy: number
  size: number
  palette: BakePalette
  hidden: string[]
  labelsOnly: boolean
}

export type BakeResponse = { id: number; bitmap: ImageBitmap } | { id: number; error: string }
