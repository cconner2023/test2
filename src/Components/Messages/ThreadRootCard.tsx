import type { ReactNode } from 'react'
import { Paperclip } from 'lucide-react'
import { SubjectCard } from '../Settings/SubjectCard'

export function ThreadRootCard({
  avatar,
  author,
  message,
  body,
  onOpenAttachments,
}: {
  avatar: ReactNode
  author: string
  message?: ReactNode
  body?: ReactNode
  onOpenAttachments: () => void
}) {
  return (
    <>
      <div className="max-w-xs mx-auto pt-2 pb-2">
        <div
          role="button"
          tabIndex={0}
          onClick={onOpenAttachments}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenAttachments() }
          }}
          className="cursor-pointer active:opacity-80 transition-opacity"
        >
          <SubjectCard
            icon={avatar}
            title={author}
            coverHeightClass="h-16"
            subtitle={message != null ? (
              <span className="block whitespace-pre-wrap break-words line-clamp-5 text-[10pt] text-primary">
                {message}
              </span>
            ) : undefined}
            onActivate={() => onOpenAttachments()}
            actionIcon={Paperclip}
            actionLabel="Thread attachments"
          />
        </div>
      </div>

      {body}

      <div className="h-px bg-primary/10 mt-2 mb-1" />
    </>
  )
}
