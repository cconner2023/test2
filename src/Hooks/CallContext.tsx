
import { createContext, useContext } from 'react'
import { useCall, type CallActions } from './useCall'
import { useAuth } from './useAuth'

const CallContext = createContext<CallActions | null>(null)

export function CallProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuth()

  const actions = useCall()

  return (
    <CallContext.Provider value={isAuthenticated ? actions : null}>
      {children}
    </CallContext.Provider>
  )
}

export function useCallActions(): CallActions | null {
  return useContext(CallContext)
}
