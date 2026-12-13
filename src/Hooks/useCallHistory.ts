import { useMemo } from 'react'
import { useMessagingStore } from '../stores/useMessagingStore'
import type { ClinicMedic } from '../Types/SupervisorTestTypes'

export type CallDirection = 'in' | 'out'
export type CallOutcome = 'answered' | 'missed' | 'declined' | 'failed'
export type CallHistoryMode = 'audio' | 'video'

export interface CallHistoryEntry {
  callId: string
  peerId: string
  peer: ClinicMedic
  direction: CallDirection
  outcome: CallOutcome
  mode: CallHistoryMode
  durationSec: number
  at: string
}

export function useCallHistory(_medics: ClinicMedic[]): CallHistoryEntry[] {
  const conversations = useMessagingStore(s => s.conversations)
  return useMemo<CallHistoryEntry[]>(() => {
    void conversations
    return []
  }, [conversations])
}
