import { useMemo } from 'react'
import { Reply, ChevronRight, Ban } from 'lucide-react'
import { relativeShort } from '../../Utilities/conversationActivity'

interface ThreadAffordanceProps {
  count: number
  lastReplyAt?: string
  isOwn?: boolean
  onOpen?: () => void
}

export function ThreadAffordance({ count, lastReplyAt, isOwn, onOpen }: ThreadAffordanceProps) {
  const lastReplyLabel = useMemo(() => relativeShort(lastReplyAt), [lastReplyAt])
  if (!count || count <= 0) return null
  return (
    <button
      onClick={e => { e.stopPropagation(); onOpen?.() }}
      className={`flex items-center gap-1.5 mt-1 -ml-1 pl-1 pr-1.5 py-0.5 rounded-md max-w-full
                 hover:bg-themeblue3/8 active:scale-[0.98] transition-colors
                 ${isOwn ? 'ml-auto -mr-1' : ''}`}
    >
      <Reply size={13} className="shrink-0 text-themeblue2" />
      <span className="text-[9.5pt] font-semibold text-themeblue2 shrink-0">
        {count} {count === 1 ? 'reply' : 'replies'}
      </span>
      {lastReplyAt && (
        <span className="text-[9pt] text-tertiary truncate">
          Last reply {lastReplyLabel}
        </span>
      )}
      <ChevronRight size={13} className="shrink-0 text-tertiary/60 ml-auto" />
    </button>
  )
}

interface DeletedRootBubbleProps {
  threadReplyCount?: number
  threadLastReplyAt?: string
  onOpenThread?: (rootMessageId: string) => void
  rootMessageId: string
}

export function DeletedRootBubble({ threadReplyCount, threadLastReplyAt, onOpenThread, rootMessageId }: DeletedRootBubbleProps) {
  return (
    <div className="flex justify-start items-center px-1 mb-1.5">
      <div className="relative max-w-[65%]">
        <div className="rounded-2xl rounded-bl-md px-3.5 py-2 border border-dashed border-primary/20 bg-themewhite/40">
          <div className="flex items-center gap-1.5 text-tertiary">
            <Ban size={12} className="shrink-0" />
            <p className="text-sm italic">Message deleted</p>
          </div>
        </div>
        <ThreadAffordance
          count={threadReplyCount ?? 0}
          lastReplyAt={threadLastReplyAt}
          onOpen={() => onOpenThread?.(rootMessageId)}
        />
      </div>
    </div>
  )
}
