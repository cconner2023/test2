import { PaneStack } from '@/Components/primitives/PaneStack'
import { ContactListItem } from '../Settings/ContactListItem'
import { useMessageRoster } from '../../Hooks/useMessageRoster'
import type { ClinicMedic } from '../../Types/SupervisorTestTypes'
import type { DecryptedSignalMessage } from '../../lib/signal/transportTypes'

interface RecipientPickerProps {
  isOpen: boolean
  onClose: () => void
  onSelect: (medic: ClinicMedic) => void
  title?: string
  searchPlaceholder?: string
  emptyText?: string
  includeSelf?: boolean
  selfLabel?: string
  excludeIds?: string[]
  conversations?: Record<string, DecryptedSignalMessage[]>
  zIndex?: number
}

export function RecipientPicker({
  isOpen,
  onClose,
  onSelect,
  title = 'Send to…',
  searchPlaceholder = 'Search contacts…',
  emptyText = 'No contacts found',
  includeSelf,
  selfLabel,
  excludeIds,
  conversations,
  zIndex,
}: RecipientPickerProps) {
  const { applyFilter } = useMessageRoster({ includeSelf, selfLabel, excludeIds, conversations })

  return (
    <PaneStack
      isOpen={isOpen}
      onClose={onClose}
      initial={{ key: 'pick' }}
      maxHeight={50}
      zIndex={zIndex}
      screens={{
        pick: {
          title,
          searchPlaceholder,
          flush: true,
          render: (_p, _nav, filter) => {
            const filtered = applyFilter(filter)
            if (filtered.length === 0) {
              return <p className="text-[10pt] text-tertiary text-center py-6">{emptyText}</p>
            }
            return (
              <div className="py-1">
                {filtered.map(medic => (
                  <ContactListItem key={medic.id} medic={medic} onClick={() => onSelect(medic)} />
                ))}
              </div>
            )
          },
        },
      }}
    />
  )
}
