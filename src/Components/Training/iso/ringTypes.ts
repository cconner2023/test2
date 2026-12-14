export type IsoTone = 'ink' | 'hot' | 'dim'

export interface IsoRing {
  key: string
  name: string
  v: number
  label: string
  caption: string
  tone: IsoTone
}

export interface IsoRingPlan {
  rings: IsoRing[]
  center: { value: string; caption: string }
}

export interface IsoDialTick {
  key: string
  label: string
  value: string
  at: number
  v: number
  tone: IsoTone
  open?: boolean
  dash?: boolean
}

export interface IsoDialSeg {
  key: string
  name: string
  a0: number
  a1: number
  v: number
  label: string
  tone: IsoTone
  count: number
  inert?: boolean
  ticks: IsoDialTick[]
}

export interface IsoDial {
  key: string
  level: number
  name: string
  asOf: string | null
  cx: number
  cy: number
  r: number
  v: number
  label: string
  tone: IsoTone
  center: { value: string; caption: string }
  segs: IsoDialSeg[]
}
