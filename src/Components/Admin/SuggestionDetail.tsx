import { useEffect, type ReactNode } from 'react'
import { Trash2 } from 'lucide-react'
import { HeaderPill } from '@/Components/primitives/HeaderPill'
import { OverlayHeaderMenu } from '@/Components/primitives/OverlayHeaderMenu'
import { adminDeleteSuggestion, type FeatureVoteSuggestion } from '../../lib/featureVotingService'
import { invalidate } from '../../stores/useInvalidationStore'
import { useConfirmAction } from '../../Hooks/useConfirmAction'

interface SuggestionDetailProps {
  suggestion: FeatureVoteSuggestion
  onClose: () => void
  onHeaderActions: (node: ReactNode | null) => void
}

export function SuggestionDetail({ suggestion, onClose, onHeaderActions }: SuggestionDetailProps) {
  const { request, dialog } = useConfirmAction<string>({
    title: () => 'Dismiss this suggestion?',
    subtitle: 'Permanent.',
    confirmLabel: 'Dismiss',
    run: adminDeleteSuggestion,
    onDone: () => {
      invalidate('requests')
      onClose()
    },
  })

  useEffect(() => {
    onHeaderActions(
      <HeaderPill>
        <OverlayHeaderMenu items={[{ key: 'dismiss', label: 'Dismiss', icon: Trash2, destructive: true, onAction: () => request(suggestion.id) }]} />
      </HeaderPill>,
    )
    return () => onHeaderActions(null)
  }, [suggestion.id, request, onHeaderActions])

  return (
    <div className="py-3 space-y-2">
      <p className="text-sm font-medium text-primary">{suggestion.title}</p>
      {suggestion.description && <p className="text-[10pt] text-primary whitespace-pre-wrap">{suggestion.description}</p>}
      <p className="text-[10pt] text-tertiary">Submitted: {new Date(suggestion.createdAt).toLocaleString()}</p>
      {dialog}
    </div>
  )
}
