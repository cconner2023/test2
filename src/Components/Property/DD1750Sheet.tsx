import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { OverlayStack, type CardMorphHost } from '@/Components/primitives/OverlayStack'
import { FooterPill } from '@/Components/primitives/FooterPill'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { PartyPicker, partyLabel, type Party } from './PartyPicker'
import { useClinicMedics } from '../../Hooks/useClinicMedics'
import { useAuthStore } from '../../stores/useAuthStore'

interface DD1750SheetProps {
  isOpen: boolean
  onClose: () => void
  /** Fires with the two chosen names; the host generates the PDF. */
  onCreate: (opts: { packedBy?: string; reviewedBy?: string }) => void
  /** Scopes the overlay to the property drawer (desktop); float+stack on mobile. */
  zIndex?: number
  /** Morph into the host's detail card (desktop) or bottom sheet (mobile) instead of opening an overlay. */
  cardHost?: CardMorphHost
}

/** Format a roster member (or profile) as "RANK LAST FIRST". */
function memberName(m: { rank?: string; lastName?: string; firstName?: string }): string {
  return [m.rank, m.lastName, m.firstName].filter(Boolean).join(' ').trim()
}

export function DD1750Sheet({ isOpen, onClose, onCreate, zIndex, cardHost }: DD1750SheetProps) {
  const { medics } = useClinicMedics()
  const profile = useAuthStore((s) => s.profile)
  const selfName = memberName({ rank: profile.rank, lastName: profile.lastName, firstName: profile.firstName })

  const [packedBy, setPackedBy] = useState<Party | null>(null)
  const [reviewedBy, setReviewedBy] = useState<Party | null>(null)

  // Default "packed by" to the current user; clear both on each open. Name-only
  // (external kind) — the DD 1750 persists just the display string, so the self
  // default carries no roster identity (matches the old string-picker behavior).
  useEffect(() => {
    if (isOpen) {
      setPackedBy(selfName ? { kind: 'external', name: selfName } : null)
      setReviewedBy(null)
    }
  }, [isOpen, selfName])

  // Cluster roster for the picker — a party is a member (checkmark) OR an off-roster
  // name typed into the primitive input. Only partyLabel() is persisted.
  const members = medics
    .map((m) => ({ id: m.id, displayName: memberName(m) }))
    .filter((m) => m.displayName.length > 0)
    .sort((a, b) => a.displayName.localeCompare(b.displayName))

  const create = () => {
    onCreate({ packedBy: partyLabel(packedBy) || undefined, reviewedBy: partyLabel(reviewedBy) || undefined })
    onClose()
  }

  const body = (
    <div className="divide-y divide-tertiary/8">
      <PartyPicker
        members={members}
        value={packedBy}
        onChange={setPackedBy}
        placeholder="Packed by"
        externalPlaceholder="Off-roster name…"
      />
      <PartyPicker
        members={members}
        value={reviewedBy}
        onChange={setReviewedBy}
        placeholder="Reviewed by"
        externalPlaceholder="Off-roster name…"
      />
    </div>
  )

  const screens = {
    pick: {
      title: 'DD 1750',
      rightFooter: (
        <FooterPill side="right">
          <PillButton icon={Check} iconSize={16} accent="success" onClick={create} label="Create" />
        </FooterPill>
      ),
      render: () => body,
    },
  }

  return (
    <OverlayStack
      isOpen={isOpen}
      onClose={onClose}
      zIndex={zIndex}
      cardHost={cardHost}
      initial={{ key: 'pick' }}
      screens={screens}
      maxWidth={360}
      previewMaxHeight="60dvh"
    />
  )
}
