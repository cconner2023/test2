import { Copy, Download, Send, X, MessageSquare } from 'lucide-react'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { copyImage } from '../../Utilities/clipboardUtils'
import { downloadBlob } from '../../Utilities/downloadUtils'

export function ImageLightbox({ url, blob, onClose, onSendInApp, onShowInChat }: {
  url: string
  blob: Blob | null
  onClose: () => void
  onSendInApp?: (file: File, label: string) => void
  onShowInChat?: () => void
}) {
  const asFile = () => {
    if (!blob) return null
    const ext = (blob.type.split('/')[1] || 'png').split('+')[0]
    const name = `image-${Date.now()}.${ext}`
    return { file: new File([blob], name, { type: blob.type || 'image/png' }), name }
  }

  return (
    <div
      className="fixed inset-0 z-[9999] bg-black/90 flex items-center justify-center"
      onClick={onClose}
    >
      <button
        onClick={onClose}
        className="absolute top-4 right-4 p-1.5 rounded-full hover:bg-primary/5 active:scale-95 transition-all"
      >
        <X size={18} className="text-themewhite" />
      </button>
      <img
        src={url}
        alt=""
        className="max-w-full max-h-[85vh] object-contain rounded-lg px-4"
        onClick={e => e.stopPropagation()}
      />
      <div
        className="absolute bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-4 bg-themewhite/95 rounded-full px-3 py-1.5 shadow-lg"
        onClick={e => e.stopPropagation()}
      >
        <ActionButton
          icon={Copy}
          label="Copy image"
          onClick={() => { if (blob) void copyImage(blob) }}
        />
        {onSendInApp && (
          <ActionButton
            icon={Send}
            label="Send in app"
            onClick={() => {
              const made = asFile()
              if (!made) return
              onClose()
              onSendInApp(made.file, made.name)
            }}
          />
        )}
        <ActionButton
          icon={Download}
          label="Save image"
          onClick={() => {
            const made = asFile()
            if (made) downloadBlob(made.file, made.name)
          }}
        />
        {onShowInChat && (
          <ActionButton icon={MessageSquare} label="Show in chat" onClick={onShowInChat} />
        )}
      </div>
    </div>
  )
}
