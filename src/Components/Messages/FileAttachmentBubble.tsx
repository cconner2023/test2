import { useCallback, useEffect, useRef, useState } from 'react'
import { FileText, FileImage, FileVideo, FileAudio, FileArchive, File as FileIcon } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { FileContent } from '../../lib/signal/messageContent'
import { downloadDecryptedAttachment, attachmentIsLocal } from '../../lib/signal/attachmentService'
import { downloadBlob } from '../../Utilities/downloadUtils'
import { formatBytes } from '@/Components/primitives/UploadProgress'

function iconFor(mime: string): LucideIcon {
  if (mime.startsWith('image/')) return FileImage
  if (mime.startsWith('video/')) return FileVideo
  if (mime.startsWith('audio/')) return FileAudio
  if (mime === 'application/pdf' || mime.startsWith('text/') || mime.includes('word') || mime.includes('sheet') || mime.includes('presentation')) return FileText
  if (mime.includes('zip') || mime.includes('compressed') || mime.includes('tar')) return FileArchive
  return FileIcon
}

/**
 * Types opened in a tab. The mime is sender-declared and the blob URL is
 * same-origin, so anything that renders as a document (text/html, image/svg+xml,
 * xml) would run as the app; only inert raster/media/pdf/plain text qualify.
 */
const SAFE_INLINE = /^(image\/(png|jpe?g|gif|webp|heic|heif|avif|bmp)|video\/(mp4|webm|quicktime)|audio\/[a-z0-9.+-]+|application\/pdf|text\/plain)$/i
export const previewable = (mime: string) => SAFE_INLINE.test(mime)
/** Everything else is materialised as octet-stream so the browser downloads it. */
const blobType = (mime: string) => (SAFE_INLINE.test(mime) ? mime : 'application/octet-stream')

type Phase = 'idle' | 'loading' | 'ready' | 'gone' | 'error'

/**
 * Received or sent arbitrary file. The card carries one tap: the first fetches and
 * decrypts, the next views. iOS Safari refuses navigator.share and window.open once
 * the user activation from the first tap has been spent on an async download, so the
 * view must hang off a fresh tap. Share, Save and Send in app live in the message's
 * context menu, which prepares its own copy from the ciphertext cache.
 */
export function FileAttachmentBubble({ content, isOwn }: {
  content: FileContent
  isOwn: boolean
}) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [file, setFile] = useState<File | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [local, setLocal] = useState(false)

  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])

  const inFlight = useRef(false)

  const fetchFile = useCallback(async () => {
    if (inFlight.current || !content.path) return
    inFlight.current = true
    setPhase('loading')
    const res = await downloadDecryptedAttachment(content.path, content.key, content.store, content.mime)
    inFlight.current = false
    if (!res.ok) { setPhase(res.error === 'not_found' ? 'gone' : 'error'); return }
    const f = new File([res.data], content.name, { type: blobType(content.mime) })
    setFile(f)
    setUrl(URL.createObjectURL(f))
    setPhase('ready')
  }, [content])

  const autoTried = useRef<string | null>(null)
  const fetchRef = useRef(fetchFile)
  fetchRef.current = fetchFile

  useEffect(() => {
    const path = content.path
    if (!path || autoTried.current === path) return
    autoTried.current = path
    let live = true
    void attachmentIsLocal(path, content.store).then(cached => {
      if (!live || !cached) return
      setLocal(true)
      void fetchRef.current()
    })
    return () => { live = false }
  }, [content.path, content.store])

  const primary = useCallback(() => {
    if (phase === 'idle' || phase === 'error') { void fetchFile(); return }
    if (phase !== 'ready' || !file) return
    if (previewable(content.mime) && url) { window.open(url, '_blank', 'noopener'); return }
    if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: file.name }).catch(() => {})
      return
    }
    downloadBlob(file, content.name)
  }, [phase, fetchFile, file, url, content.mime, content.name])

  const Icon = iconFor(content.mime)
  const sub = isOwn ? 'text-white/70' : 'text-tertiary'

  return (
    <div className="flex items-center gap-2.5 min-w-[200px] max-w-[280px]" onClick={e => e.stopPropagation()}>
      <button
        onClick={primary}
        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${isOwn ? 'bg-white/20' : 'bg-themeblue2/10'}`}
      >
        {phase === 'loading' ? (
          <div className={`w-4 h-4 rounded-full border-2 border-t-transparent animate-spin ${isOwn ? 'border-white/60' : 'border-themeblue2/60'}`} />
        ) : (
          <Icon size={18} className={isOwn ? 'text-white' : 'text-themeblue2'} />
        )}
      </button>
      <button onClick={primary} className="min-w-0 flex-1 text-left">
        <p className="text-[10pt] font-medium truncate">{content.name}</p>
        <p className={`text-[9pt] ${sub}`}>
          {phase === 'gone' ? 'No longer available'
            : phase === 'error' ? 'Couldn’t open. Tap to retry.'
            : phase === 'idle' ? `${formatBytes(content.size)}${local ? '' : ' · Tap to download'}`
            : phase === 'ready' ? `${formatBytes(content.size)} · ${previewable(content.mime) ? 'Tap to view' : 'Tap to save'}`
            : formatBytes(content.size)}
        </p>
      </button>
    </div>
  )
}
