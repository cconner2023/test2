export const SELF_LEVEL = 0
export const SUBORDINATE_LEVEL = -1

export const DIAL_START = -Math.PI / 2
export const DIAL_INNER = 0.7

export const PLATE = 105
export const DIAL_R = 76
export const KID_R = 24

export interface SceneLevel {
  index: number
  id: string
  name: string
  caption: string
  readOnly: boolean
}

export interface ChildRosterRow {
  id: string
  name: string
}
