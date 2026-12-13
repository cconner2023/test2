
import { useCallback, type ReactNode } from 'react'
import { useShareToChat } from '../Components/Messages/ChatSendPicker'
import type { NoteBlocksData } from '../lib/objectBundle'

export interface NoteBlocksTransfer {
  share: (data: NoteBlocksData, label: string) => void
  picker: ReactNode
}

export function useNoteBlocksTransfer(): NoteBlocksTransfer {
  const { shareBundle, picker } = useShareToChat()

  const share = useCallback((data: NoteBlocksData, label: string) => {
    shareBundle({ kind: 'note-blocks', blocks: data, label })
  }, [shareBundle])

  return { share, picker }
}
