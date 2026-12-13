import { FileText } from 'lucide-react'
import { EmptyState } from '@/Components/primitives/EmptyState'

export function PdfPreviewFallback() {
  return (
    <div className="flex h-full items-center justify-center">
      <EmptyState
        variant="gate"
        icon={<FileText size={28} strokeWidth={1.5} />}
        title="Preview not available here"
        subtitle="Use Save to download the PDF and open it on your device."
      />
    </div>
  )
}
