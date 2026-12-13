import { SkeletonRows } from '@/Components/primitives/Skeleton'
import { useState, useEffect, useCallback } from 'react'
import { clusterLabel } from '../../../Utilities/clusterLabel'
import { Plus, Pencil, UserMinus, KeyRound } from 'lucide-react'
import { Sheet } from '@/Components/primitives/Sheet'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { PaneCard } from '@/Components/primitives/PaneCard'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { RowMoreButton } from '@/Components/primitives/ListItemRow'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { clinicMemberName } from './supervisorHelpers'
import { AddMemberPopover } from '../../ClinicAdmin/AddMemberPopover'
import { MemberEditPopover } from '../../ClinicAdmin/MemberEditPopover'
import type { MemberEditAction } from '../../ClinicAdmin/MemberEditPopover'
import {
  listClinicMembers,
  removeClinicMember,
  type ClinicMember,
  type MemberProfileData,
} from '../../../lib/supervisorService'

function toFallbackProfile(m: ClinicMember): MemberProfileData {
  return {
    firstName: m.first_name,
    lastName: m.last_name,
    middleInitial: m.middle_initial,
    credential: m.credential,
    component: null,
    rank: m.rank,
    uic: m.uic,
    roles: ['medic'],
    email: m.email,
    homeClinicId: null,
    homeClinicName: null,
  }
}

export function ChildClinicRosterBody({
  clinicId,
  currentUserId,
  reloadToken,
}: {
  clinicId: string
  currentUserId: string | null
  reloadToken?: number
}) {
  const [members, setMembers] = useState<ClinicMember[]>([])
  const [loading, setLoading] = useState(true)
  const [removeTarget, setRemoveTarget] = useState<ClinicMember | null>(null)
  const [removing, setRemoving] = useState(false)
  const [editTarget, setEditTarget] = useState<ClinicMember | null>(null)
  const [editAction, setEditAction] = useState<MemberEditAction | undefined>(undefined)
  const [menu, setMenu] = useState<{ rect: DOMRect; member: ClinicMember } | null>(null)

  const refresh = useCallback(async () => {
    const res = await listClinicMembers(clinicId)
    if (res.success) setMembers(res.members)
    setLoading(false)
  }, [clinicId])

  useEffect(() => {
    let alive = true
    void (async () => {
      const res = await listClinicMembers(clinicId)
      if (!alive) return
      if (res.success) setMembers(res.members)
      setLoading(false)
    })()
    return () => { alive = false }
  }, [clinicId, reloadToken])

  const handleRemove = useCallback(async () => {
    if (!removeTarget) return
    setRemoving(true)
    const res = await removeClinicMember(clinicId, removeTarget.id)
    setRemoving(false)
    if (res.success) {
      setMembers((prev) => prev.filter((m) => m.id !== removeTarget.id))
      setRemoveTarget(null)
    }
  }, [removeTarget, clinicId])

  const roster = loading ? (
    <SkeletonRows count={4} variant="text" />
  ) : members.length === 0 ? (
    <p className="text-sm text-tertiary py-8 text-center">No members assigned.</p>
  ) : (
    <div>
      {members.map((m) => (
        <div
          key={m.id}
          data-list-row
          className="w-full flex items-center gap-3 px-4 py-3 hover:bg-secondary/5 transition-all"
        >
          <button
            type="button"
            onClick={() => setEditTarget(m)}
            className="flex-1 min-w-0 text-left active:scale-[0.99] transition-transform"
          >
            <p className="text-sm text-primary truncate">{clinicMemberName(m)}</p>
            <p className="text-[9pt] text-tertiary truncate">{m.email}</p>
          </button>
          <RowMoreButton onMore={(rect) => setMenu({ rect, member: m })} />
        </div>
      ))}
    </div>
  )

  const popovers = (
    <>
      <AnchoredMenu
        isOpen={!!menu}
        anchorRect={menu?.rect ?? null}
        layout="list"
        align="right"
        items={menu ? [
          { key: 'edit', label: 'Edit', icon: Pencil, onAction: () => { setEditAction('edit'); setEditTarget(menu.member) } },
          { key: 'reset', label: 'Reset password', icon: KeyRound, onAction: () => { setEditAction('reset'); setEditTarget(menu.member) } },
          ...(menu.member.id === currentUserId ? [] : [{
            key: 'remove',
            label: 'Remove from cluster',
            icon: UserMinus,
            destructive: true,
            onAction: () => setRemoveTarget(menu.member),
          }]),
        ] : []}
        onClose={() => setMenu(null)}
      />

      <ConfirmDialog
        visible={!!removeTarget}
        title={removeTarget ? `Remove ${clinicMemberName(removeTarget)}?` : ''}
        subtitle="They will be unassigned from this cluster."
        confirmLabel="Remove"
        variant="danger"
        processing={removing}
        onConfirm={handleRemove}
        onCancel={() => setRemoveTarget(null)}
        zIndex={1300}
      />

      <MemberEditPopover
        isOpen={!!editTarget}
        memberId={editTarget?.id ?? null}
        initialAction={editAction}
        clinicId={clinicId}
        fallbackProfile={editTarget ? toFallbackProfile(editTarget) : undefined}
        hideClusterActions
        onClose={() => { setEditTarget(null); setEditAction(undefined) }}
        onChanged={refresh}
      />
    </>
  )

  return (
    <div className="px-4 pb-6 pt-3">
      {roster}
      {popovers}
    </div>
  )
}

export function ChildClinicRosterSheet({
  clinicId,
  clinicName,
  currentUserId,
  onClose,
}: {
  clinicId: string
  clinicName: string
  currentUserId: string | null
  onClose: () => void
}) {
  const [addOpen, setAddOpen] = useState(false)
  const [reloadToken, setReloadToken] = useState(0)
  return (
    <Sheet
      isOpen
      onClose={onClose}
      title={clusterLabel(clinicId, clinicName)}
      maxHeight={60}
      backdrop="dismiss"
      zIndex={1250}
      actions={
        <PillButton icon={Plus} onClick={() => setAddOpen(true)} label="Add member" />
      }
    >
      <ChildClinicRosterBody
        clinicId={clinicId}
        currentUserId={currentUserId}
        reloadToken={reloadToken}
      />
      <AddMemberPopover
        isOpen={addOpen}
        clinicId={clinicId}
        onClose={() => setAddOpen(false)}
        onAdded={() => {
          setAddOpen(false)
          setReloadToken((t) => t + 1)
        }}
      />
    </Sheet>
  )
}

export function ChildClinicRosterCard({
  isOpen,
  clinicId,
  clinicName,
  currentUserId,
  onClose,
}: {
  isOpen: boolean
  clinicId: string
  clinicName: string
  currentUserId: string | null
  onClose: () => void
}) {
  const [addOpen, setAddOpen] = useState(false)
  const [reloadToken, setReloadToken] = useState(0)
  return (
    <PaneCard
      isOpen={isOpen}
      onClose={onClose}
      title={clusterLabel(clinicId, clinicName)}
      actions={
        <PillButton icon={Plus} iconSize={18} onClick={() => setAddOpen(true)} label="Add member" />
      }
    >
      <ChildClinicRosterBody
        key={clinicId}
        clinicId={clinicId}
        currentUserId={currentUserId}
        reloadToken={reloadToken}
      />
      <AddMemberPopover
        isOpen={addOpen}
        clinicId={clinicId}
        onClose={() => setAddOpen(false)}
        onAdded={() => {
          setAddOpen(false)
          setReloadToken((t) => t + 1)
        }}
      />
    </PaneCard>
  )
}
