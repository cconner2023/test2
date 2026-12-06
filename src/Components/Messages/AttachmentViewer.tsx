import { MessageSquare, X } from 'lucide-react'
import { ActionButton } from '@/Components/primitives/ActionButton'
import type { DecryptedSignalMessage } from '../../lib/signal/transportTypes'
import { useDecryptedAttachment } from '../../Hooks/useDecryptedAttachment'
import { ImageLightbox } from './ImageLightbox'
import { FileAttachmentBubble } from './FileAttachmentBubble'
import { formatAudioDuration } from '../../Utilities/voiceUtils'

function ViewerShell({ onClose, onShowInChat, children }: {
  onClose: () => void
  onShowInChat?: () => void
  children: React.ReactNode
}) {
  return (
    <div
      className="fixed inset-0 z-[9999] bg-black/90 flex items-center justify-center px-6"
      onClick={onClose}
    >
      <button
        onClick={onClose}
        className="absolute top-4 right-4 p-1.5 rounded-full hover:bg-primary/5 active:scale-95 transition-all"
      >
        <X size={18} className="text-themewhite" />
      </button>
      <div
        className="w-full max-w-sm rounded-2xl bg-themewhite px-4 py-4 shadow-lg"
        onClick={e => e.stopPropagation()}
      >
        {children}
      </div>
      {onShowInChat && (
        <div
          className="absolute bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-4 bg-themewhite/95 rounded-full px-3 py-1.5 shadow-lg"
          onClick={e => e.stopPropagation()}
        >
          <ActionButton icon={MessageSquare} label="Show in chat" onClick={onShowInChat} />
        </div>
      )}
    </div>
  )
}

export function AttachmentViewer({ message, onClose, onShowInChat, onSendInApp }: {
  message: DecryptedSignalMessage
  onClose: () => void
  onShowInChat?: () => void
  onSendInApp?: (file: File, label: string) => void
}) {
  const content = message.content
  const image = content?.type === 'image' ? content : null
  const voice = content?.type === 'voice' ? content : null
  const file = content?.type === 'file' ? content : null

  const media = image ?? voice
  const { url, blob, gone, failed, retry } = useDecryptedAttachment(media?.path, media?.key, media?.store)

  if (file) {
    return (
      <ViewerShell onClose={onClose} onShowInChat={onShowInChat}>
        <FileAttachmentBubble content={file} isOwn={false} />
      </ViewerShell>
    )
  }

  if (!media) return null

  if (image && url) {
    return (
      <ImageLightbox
        url={url}
        blob={blob}
        onClose={onClose}
        onSendInApp={onSendInApp}
        onShowInChat={onShowInChat}
      />
    )
  }

  if (voice && url) {
    return (
      <ViewerShell onClose={onClose} onShowInChat={onShowInChat}>
        <p className="text-[10pt] text-tertiary pb-2">Voice message · {formatAudioDuration(voice.duration)}</p>
        <audio src={url} controls autoPlay className="w-full" />
      </ViewerShell>
    )
  }

  return (
    <ViewerShell onClose={onClose} onShowInChat={onShowInChat}>
      {gone ? (
        <p className="text-[10pt] text-tertiary text-center py-2">No longer available</p>
      ) : failed ? (
        <button onClick={retry} className="w-full text-[10pt] text-themeblue2 text-center py-2">
          Couldn’t open. Tap to retry.
        </button>
      ) : (
        <div className="flex items-center justify-center py-4">
          <div className="w-5 h-5 rounded-full border-2 border-themeblue2/60 border-t-transparent animate-spin" />
        </div>
      )}
    </ViewerShell>
  )
}
