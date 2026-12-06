import { useCallback, useRef, useState, type ChangeEvent, type ClipboardEvent } from 'react'
import { ImageEditor } from '../Components/ImageEditor'
import { useImagePaste } from './useImagePaste'
import { resizeAndThumbnail } from './useMessages'
import { dataUrlToBlob } from '../Utilities/imageUtils'
import { uploadEncryptedAttachment, attachmentFailureMessage, MAX_ATTACHMENT_BYTES } from '../lib/signal/attachmentService'
import { emitErrorToast } from '../lib/errorFeedback'
import type { FileContent, ImageContent } from '../lib/signal/messageContent'

export type MediaSource =
  | { kind: 'image'; file: File; original: boolean; preview: string }
  | { kind: 'file'; file: File; preview?: undefined }

type UploadResult = { ok: true; data: ImageContent | FileContent } | { ok: false; error: string }

export async function uploadMedia(
  userId: string,
  source: MediaSource,
  { onProgress, signal }: { onProgress: (fraction: number) => void; signal: AbortSignal },
): Promise<UploadResult> {
  const { file } = source
  if (source.kind === 'file') {
    const up = await uploadEncryptedAttachment(userId, file, { class: 'm', onProgress, signal })
    if (!up.ok) return { ok: false, error: attachmentFailureMessage(up.error) }
    return {
      ok: true,
      data: {
        type: 'file', store: 'r2', path: up.data.path, key: up.data.key,
        mime: file.type || 'application/octet-stream', name: file.name, size: file.size,
      },
    }
  }
  let resized: Awaited<ReturnType<typeof resizeAndThumbnail>>
  try {
    resized = await resizeAndThumbnail(file, source.original)
  } catch {
    return { ok: false, error: 'That image could not be read.' }
  }
  const { resizedDataUrl, width, height, thumbnail } = resized
  const up = await uploadEncryptedAttachment(userId, dataUrlToBlob(resizedDataUrl), { class: 'm', onProgress, signal })
  if (!up.ok) return { ok: false, error: attachmentFailureMessage(up.error) }
  return {
    ok: true,
    data: {
      type: 'image', mime: 'image/jpeg', key: up.data.key, path: up.data.path, store: up.data.store,
      width, height, thumbnail,
    },
  }
}

const IOS_WEBKIT = typeof navigator !== 'undefined' && (
  /iP(hone|ad|od)/.test(navigator.userAgent)
  || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
)

const EXT: Record<string, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp',
  'image/heic': 'heic', 'image/tiff': 'tiff', 'application/pdf': 'pdf',
}

async function readClipboardFile(): Promise<File | null> {
  let items: ClipboardItems
  try {
    items = await navigator.clipboard.read()
  } catch {
    return null
  }
  for (const item of items) {
    const type = item.types.find(t => t.startsWith('image/'))
      ?? item.types.find(t => !t.startsWith('text/'))
    if (!type) continue
    try {
      const blob = await item.getType(type)
      return new File([blob], `clipboard.${EXT[type] ?? 'bin'}`, { type })
    } catch {
      continue
    }
  }
  return null
}

function insertPlain(target: HTMLElement, plain: string) {
  target.focus()
  document.execCommand('insertText', false, plain)
}

/** Photo + file pickers, crop review, and file paste shared by every composer. */
export function useMediaPickers({ enabled, onImage, onFile }: {
  enabled: boolean
  onImage: (file: File, original: boolean) => void
  onFile: (file: File) => void
}) {
  const photoRef = useRef<HTMLInputElement>(null)
  const docRef = useRef<HTMLInputElement>(null)
  const [editFile, setEditFile] = useState<File | null>(null)
  const latest = useRef({ onImage, onFile })
  latest.current = { onImage, onFile }

  const takeDoc = useCallback((file: File) => {
    if (file.size > MAX_ATTACHMENT_BYTES) {
      emitErrorToast('File too large', 'Files must be 25 MB or smaller.')
      return
    }
    latest.current.onFile(file)
  }, [])

  const take = useCallback((file: File) => {
    if (file.type.startsWith('image/')) setEditFile(file)
    else takeDoc(file)
  }, [takeDoc])

  useImagePaste(enabled, setEditFile)

  const onPaste = useCallback((e: ClipboardEvent<HTMLElement>): boolean => {
    const dt = e.clipboardData
    const file = dt.files?.[0]
      ?? Array.from(dt.items ?? []).find(i => i.kind === 'file')?.getAsFile()
      ?? null
    if (file) {
      e.preventDefault()
      if (enabled) take(file)
      return true
    }
    if (!enabled || !IOS_WEBKIT || !navigator.clipboard?.read) return false
    const plain = dt.getData('text/plain')
    const target = e.currentTarget
    e.preventDefault()
    void readClipboardFile().then(found => {
      if (found) take(found)
      else if (plain) insertPlain(target, plain)
    })
    return true
  }, [enabled, take])

  const pick = (e: ChangeEvent<HTMLInputElement>, image: boolean) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (image) setEditFile(file)
    else takeDoc(file)
  }

  const inputs = (
    <>
      <input ref={photoRef} type="file" accept="image/*" onChange={e => pick(e, true)} className="hidden" />
      <input ref={docRef} type="file" onChange={e => pick(e, false)} className="hidden" />
    </>
  )

  const editor = (
    <ImageEditor
      file={editFile}
      onCancel={() => setEditFile(null)}
      onConfirm={(edited, original) => {
        setEditFile(null)
        latest.current.onImage(edited, original)
      }}
    />
  )

  return {
    pickPhoto: () => photoRef.current?.click(),
    pickFile: () => docRef.current?.click(),
    onPaste,
    inputs,
    editor,
  }
}
