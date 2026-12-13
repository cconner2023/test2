import { useCallback, useRef } from 'react'
import { MoreHorizontal } from 'lucide-react'
import type { OutsideMessageContent } from '../../lib/signal/messageContent'
import { useLongPress } from '../../Hooks/useLongPress'

interface Props {
  content: OutsideMessageContent
  createdAt: string
  messageId?: string
  onLongPress?: (x: number, y: number, rect?: DOMRect, html?: string) => void
}

export function OutsideMessageCard({ content, messageId, onLongPress }: Props) {
  const rowRef = useRef<HTMLDivElement>(null)
  const captureCard = useCallback((): { rect?: DOMRect; html?: string } => {
    const el = rowRef.current
    if (!el) return {}
    return { rect: el.getBoundingClientRect(), html: el.outerHTML }
  }, [])
  const longPress = useLongPress((x, y) => { const s = captureCard(); onLongPress?.(x, y, s.rect, s.html) })
  const onEllipsis = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const s = captureCard()
    const r = s.rect ?? (e.currentTarget as HTMLElement).getBoundingClientRect()
    onLongPress?.(r.left + r.width / 2, r.top + r.height / 2, s.rect, s.html)
  }
  return (
    <div className="group flex justify-start items-center px-1 mb-1.5" data-message-id={messageId}>
      <div
        ref={rowRef}
        className="max-w-[65%] px-3.5 py-2 rounded-2xl rounded-bl-md bg-themewhite2 text-primary select-none"
        style={{ touchAction: 'pan-y' }}
        onContextMenu={(e) => { e.preventDefault(); const s = captureCard(); onLongPress?.(e.clientX, e.clientY, s.rect, s.html) }}
        onTouchStart={longPress.onTouchStart}
        onTouchMove={longPress.onTouchMove}
        onTouchEnd={longPress.onTouchEnd}
        onTouchCancel={longPress.onTouchCancel}
      >
        <div className="pb-1.5 mb-1.5 border-b border-current/10">
          <span className="text-[9pt] font-semibold text-themeblue2 truncate">
            {content.requester_name || 'Outside sender'}
          </span>
        </div>
        {content.text && (
          <p className="text-sm whitespace-pre-wrap break-words">{content.text}</p>
        )}
      </div>
      {onLongPress && (
        <button
          onClick={onEllipsis}
          aria-label="Message actions"
          className="hidden md:flex shrink-0 ml-1.5 w-7 h-7 rounded-full hover:bg-primary/10
                     items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
        >
          <MoreHorizontal size={14} className="text-tertiary" />
        </button>
      )}
    </div>
  )
}
