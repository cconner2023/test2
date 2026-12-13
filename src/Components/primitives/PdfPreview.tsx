import { Download, Send, Share2 } from 'lucide-react'
import { PaneSurface } from '@/Components/primitives/PaneCard'
import { HeaderMenuPill } from '@/Components/primitives/HeaderMenuPill'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { OverlayStack, type CardMorphHost } from '@/Components/primitives/OverlayStack'
import { PdfCanvasView } from '../PdfCanvasView'
import { LoadingOverlay } from '@/Components/primitives/LoadingOverlay'
import { useIsMobile } from '../../Hooks/useIsMobile'
import type { PdfPreviewData } from '../../Hooks/usePdfExport'

export function PdfPreviewBody({ preview }: { preview: PdfPreviewData }) {
  return <PdfCanvasView bytes={preview.bytes} scroll={false} className="bg-themewhite" />
}

export function PdfSaveAction({ preview, onSave, onSendInApp }: {
  preview: PdfPreviewData
  onSave: () => void
  onSendInApp?: () => void
}) {
  const file = new File([new Uint8Array(preview.bytes)], preview.filename, { type: 'application/pdf' })
  const canShare = typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [file] })
  const items: ContextMenuItem[] = [
    { key: 'download', label: 'Download', icon: Download, onAction: onSave },
    ...(onSendInApp ? [{
      key: 'send-in-app',
      label: 'Send in app',
      icon: Send,
      onAction: onSendInApp,
    }] : []),
    ...(canShare ? [{
      key: 'share',
      label: 'Share',
      icon: Share2,
      onAction: () => { navigator.share({ files: [file], title: preview.filename }).catch(() => {}) },
    }] : []),
  ]
  return <HeaderMenuPill items={items} />
}

interface PdfPreviewProps {
  preview: PdfPreviewData | null
  generating?: boolean
  onDownload: () => void
  onClose: () => void
  cardHost?: CardMorphHost
  zIndex?: number
  desktopZIndex?: number
  title?: string
}

export function PdfPreview({ preview, generating = false, onDownload, onClose, cardHost, zIndex, desktopZIndex, title = 'PDF' }: PdfPreviewProps) {
  const isOpen = generating || !!preview
  const isMobile = useIsMobile()
  const save = () => { onDownload(); onClose() }
  const heading = preview?.filename ?? title
  const actions = preview ? <PdfSaveAction preview={preview} onSave={save} /> : undefined

  if (cardHost) {
    return (
      <OverlayStack
        isOpen={isOpen}
        onClose={onClose}
        cardHost={cardHost}
        loading={!preview}
        initial={{ key: 'pdf' }}
        screens={{
          pdf: {
            title: heading,
            headerActions: actions,
            render: () => preview ? <PdfPreviewBody preview={preview} /> : null,
          },
        }}
      />
    )
  }

  return (
    <PaneSurface
      isOpen={isOpen}
      onClose={onClose}
      title={heading}
      actions={actions}
      loading={isMobile ? !preview : undefined}
      width={480}
      maxHeight={90}
      zIndex={zIndex}
      desktopZIndex={desktopZIndex}
    >
      {preview
        ? <PdfPreviewBody preview={preview} />
        : !isMobile && <div className="relative h-60"><LoadingOverlay visible /></div>}
    </PaneSurface>
  )
}
