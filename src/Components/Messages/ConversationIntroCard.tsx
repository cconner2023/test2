import type { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { SubjectCard } from '../Settings/SubjectCard'

export function ConversationIntroCard({ avatar, title, subtitle, onInfo }: {
  avatar: ReactNode
  title: string
  subtitle?: string
  onInfo?: () => void
}) {
  const card = (
    <SubjectCard
      icon={avatar}
      title={title}
      subtitle={subtitle || undefined}
      onActivate={onInfo ? () => onInfo() : undefined}
      actionIcon={ChevronRight}
      actionLabel="Conversation info"
    />
  )

  return (
    <div className="max-w-xs mx-auto pt-2 pb-6">
      {onInfo ? (
        <div
          role="button"
          tabIndex={0}
          onClick={onInfo}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onInfo() }
          }}
          className="cursor-pointer active:opacity-80 transition-opacity"
        >
          {card}
        </div>
      ) : card}
    </div>
  )
}
