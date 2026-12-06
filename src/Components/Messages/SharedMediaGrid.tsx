import { useMemo } from 'react'
import { Image as ImageIcon, Mic, FileText, FileVideo, FileAudio, FileArchive, File as FileIcon } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { formatAudioDuration } from '../../Utilities/voiceUtils'
import type { DecryptedSignalMessage } from '../../lib/signal/transportTypes'
import type { ImageContent, VoiceContent, FileContent } from '../../lib/signal/messageContent'

function fileIconFor(mime: string): LucideIcon {
  if (mime.startsWith('video/')) return FileVideo
  if (mime.startsWith('audio/')) return FileAudio
  if (mime === 'application/pdf' || mime.startsWith('text/') || mime.includes('word') || mime.includes('sheet') || mime.includes('presentation')) return FileText
  if (mime.includes('zip') || mime.includes('compressed') || mime.includes('tar')) return FileArchive
  return FileIcon
}

// Shared-media index — a derived read over the message list, never a store. Newest first.
export function useSharedMedia(messages: DecryptedSignalMessage[]): DecryptedSignalMessage[] {
  return useMemo(() => {
    const items: DecryptedSignalMessage[] = []
    for (const m of messages) {
      const t = m.content?.type
      if (t === 'image' || t === 'voice' || t === 'file') items.push(m)
    }
    items.reverse()
    return items
  }, [messages])
}

export function SharedMediaGrid({ messages, onSelect, emptyLabel = 'No media shared' }: {
  messages: DecryptedSignalMessage[]
  onSelect: (messageId: string) => void
  emptyLabel?: string
}) {
  const media = useSharedMedia(messages)

  if (media.length === 0) {
    return <p className="px-4 py-4 text-center text-[10pt] text-tertiary">{emptyLabel}</p>
  }

  return (
    <div className="grid grid-cols-3 gap-1 px-4 pt-3 pb-1">
      {media.map(m => {
        const c = m.content as ImageContent | VoiceContent | FileContent
        const thumbnail = c.type === 'voice' ? undefined : c.thumbnail
        const Icon = c.type === 'voice' ? Mic : c.type === 'file' ? fileIconFor(c.mime) : ImageIcon
        const caption = c.type === 'voice'
          ? formatAudioDuration(c.duration)
          : c.type === 'file' ? c.name : null
        return (
          <button
            key={m.id}
            onClick={() => onSelect(m.id)}
            className="relative aspect-square rounded-lg overflow-hidden bg-themewhite2 active:scale-95 transition-transform"
          >
            {thumbnail ? (
              <img src={thumbnail} alt="" className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-1 px-1.5">
                <Icon size={18} className="text-themeblue2" />
                {caption && (
                  <span className="w-full text-[8pt] text-tertiary text-center truncate">{caption}</span>
                )}
              </div>
            )}
            {thumbnail && c.type === 'file' && !c.mime.startsWith('image/') && (
              <span className="absolute bottom-0 inset-x-0 bg-black/45 text-white text-[8pt] px-1 py-0.5 truncate text-left">{c.name}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}
