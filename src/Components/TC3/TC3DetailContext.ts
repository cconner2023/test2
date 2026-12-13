import { createContext, useContext, type RefObject } from 'react'

export interface TC3DetailValue {
  paneRef: RefObject<HTMLDivElement | null>
  activeId: string | null
  claimDetail: (id: string, onEvict: () => void) => void
  releaseDetail: (id: string) => void
}

export const TC3DetailContext = createContext<TC3DetailValue | null>(null)

export const useTC3Detail = () => useContext(TC3DetailContext)
