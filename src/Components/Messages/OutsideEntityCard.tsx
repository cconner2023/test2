import { ShieldCheck } from 'lucide-react'
import type { OutsideEntityContent } from '../../lib/signal/messageContent'
import { useLongPress } from '../../Hooks/useLongPress'

interface Props {
  content: OutsideEntityContent
  messageId: string
  onLongPress?: (x: number, y: number, rect?: DOMRect, html?: string) => void
}

export function OutsideEntityCard({ content, onLongPress }: Props) {
  const { isPressing, ...longPress } = useLongPress((x, y) => onLongPress?.(x, y))

  return (
    <div {...longPress} className={`flex justify-center py-1.5 transition-opacity ${isPressing ? 'opacity-60' : ''}`}>
      <div className="max-w-[85%] rounded-full bg-themewhite2 px-3.5 py-1.5 flex items-center gap-1.5">
        <ShieldCheck size={12} className="text-themeblue2 shrink-0" />
        <p className="text-[9pt] text-tertiary truncate">
          Secure email sent to {content.recipient_email}
        </p>
      </div>
    </div>
  )
}
