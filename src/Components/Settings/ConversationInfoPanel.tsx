import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { X, LogOut, Plus, Star, Pencil, Check, UserPlus, Trash2, MoreHorizontal } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { UserAvatar } from './UserAvatar'
import { getDisplayName } from '../../Utilities/nameUtils'
import { type StackNav, type StackScreen } from '@/Components/stackNav'
import { FooterPill } from '@/Components/primitives/FooterPill'
import { PaneStack } from '@/Components/primitives/PaneStack'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { OverlayHeaderMenu } from '@/Components/primitives/OverlayHeaderMenu'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { TextInput } from '@/Components/primitives/FormInputs'
import { INSET } from '@/Components/primitives/rowDensity'
import type { ContextMenuAction, ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { useIsMobile } from '../../Hooks/useIsMobile'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { useOffRosterAdd } from '../Messages/useOffRosterAdd'
import { SharedMediaGrid } from '../Messages/SharedMediaGrid'
import { AttachmentViewer } from '../Messages/AttachmentViewer'
import { displayGroupName, type GroupInfo, type GroupMember } from '../../lib/signal/groupTypes'
import type { ClinicMedic } from '../../Types/SupervisorTestTypes'
import type { DecryptedSignalMessage } from '../../lib/signal/transportTypes'

type ActionResult = { ok: boolean; error?: string }

interface DirectPeer {
  userId: string
  name: string
  sub?: string | null
  avatarId?: string | null
  firstName?: string | null
  lastName?: string | null
}

interface DirectAction {
  label: string
  confirmTitle: string
  confirmSubtitle?: string
  confirmLabel: string
  onConfirm: () => void
}

interface ConversationInfoPanelProps {
  isOpen: boolean
  onClose: () => void
  messages: DecryptedSignalMessage[]
  onJumpToMessage?: (messageId: string) => void
  peer?: DirectPeer
  directAction?: DirectAction
  group?: GroupInfo
  userId?: string
  medics?: ClinicMedic[]
  onLeave?: (groupId: string) => Promise<void>
  onRename?: (groupId: string, name: string) => Promise<void>
  onAddMember?: (groupId: string, userId: string) => Promise<void>
  onRemoveMember?: (groupId: string, userId: string) => Promise<void>
  onPromoteMember?: (groupId: string, userId: string) => Promise<ActionResult>
  onDemoteMember?: (groupId: string, userId: string) => Promise<ActionResult>
  onPurge?: (groupId: string) => Promise<ActionResult>
  fetchMembers?: (groupId: string) => Promise<GroupMember[]>
}


function getMemberName(member: GroupMember): string {
  const parts: string[] = []
  if (member.rank) parts.push(member.rank)
  if (member.lastName) {
    let name = member.lastName
    if (member.firstName) name += `, ${member.firstName.charAt(0)}.`
    parts.push(name)
  }
  return parts.join(' ') || 'Unknown'
}

export function ConversationInfoPanel({
  isOpen,
  onClose,
  messages,
  onJumpToMessage,
  peer,
  directAction,
  group,
  userId,
  medics = [],
  onLeave,
  onRename,
  onAddMember,
  onRemoveMember,
  onPromoteMember,
  onDemoteMember,
  onPurge,
  fetchMembers,
}: ConversationInfoPanelProps) {
  const [members, setMembers] = useState<GroupMember[]>([])
  const [groupEditing, setGroupEditing] = useState(false)
  const [nameText, setNameText] = useState(group?.name ?? '')
  const [actionError, setActionError] = useState<string | null>(null)
  const [confirmPurge, setConfirmPurge] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [confirmDirect, setConfirmDirect] = useState(false)
  const [pendingRemove, setPendingRemove] = useState<string | null>(null)
  const [viewerMessageId, setViewerMessageId] = useState<string | null>(null)
  const isMobile = useIsMobile()

  const navRef = useRef<StackNav | null>(null)

  const isPrimary = members.some(m => m.userId === userId && m.role === 'admin')
  const primaryCount = members.filter(m => m.role === 'admin').length
  const memberIds = useMemo(() => new Set(members.map(m => m.userId)), [members])

  const handleAddMember = useCallback(async (memberId: string) => {
    if (!group || !onAddMember || !fetchMembers) return
    await onAddMember(group.groupId, memberId)
    setMembers(await fetchMembers(group.groupId))
  }, [group, onAddMember, fetchMembers])

  const offRoster = useOffRosterAdd({
    navRef,
    onFound: (medic) => { handleAddMember(medic.id) },
    isPresent: (id) => memberIds.has(id),
    presentMessage: 'Already in group',
    methodsTitle: 'Add member',
  })

  const groupId = group?.groupId
  useEffect(() => {
    if (!isOpen) return
    setActionError(null)
    setConfirmPurge(false)
    setConfirmDirect(false)
    setGroupEditing(false)
    offRoster.reset()
    if (groupId && fetchMembers) fetchMembers(groupId).then(setMembers)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, groupId, fetchMembers])

  const handleRename = useCallback(async () => {
    if (!group || !onRename) return
    if (displayGroupName(group.name) !== group.name) return
    const trimmed = nameText.trim()
    if (trimmed && trimmed !== group.name) {
      await onRename(group.groupId, trimmed)
    }
  }, [nameText, group, onRename])

  const enterGroupEdit = useCallback(() => {
    if (!group) return
    setNameText(displayGroupName(group.name))
    setActionError(null)
    setGroupEditing(true)
  }, [group])

  const exitGroupEdit = useCallback(() => {
    setGroupEditing(false)
    offRoster.reset()
    setActionError(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleRemoveMember = useCallback(async (memberId: string) => {
    if (!group || !onRemoveMember || !fetchMembers) return
    await onRemoveMember(group.groupId, memberId)
    setMembers(await fetchMembers(group.groupId))
  }, [group, onRemoveMember, fetchMembers])

  const handlePromote = useCallback(async (memberId: string) => {
    if (!group || !onPromoteMember || !fetchMembers) return
    setActionError(null)
    const res = await onPromoteMember(group.groupId, memberId)
    if (!res.ok) { setActionError(res.error ?? 'Could not promote'); return }
    setMembers(await fetchMembers(group.groupId))
  }, [group, onPromoteMember, fetchMembers])

  const handleDemote = useCallback(async (memberId: string) => {
    if (!group || !onDemoteMember || !fetchMembers) return
    setActionError(null)
    const res = await onDemoteMember(group.groupId, memberId)
    if (!res.ok) { setActionError(res.error ?? 'Could not demote'); return }
    setMembers(await fetchMembers(group.groupId))
  }, [group, onDemoteMember, fetchMembers])

  const handlePurge = useCallback(async () => {
    if (!group || !onPurge) return
    setActionError(null)
    const res = await onPurge(group.groupId)
    if (!res.ok) { setActionError(res.error ?? 'Could not purge'); setConfirmPurge(false) }
  }, [group, onPurge])

  const openAddFlow = useCallback(() => {
    navRef.current?.push('add')
  }, [])

  const nonMemberMedics = medics.filter(m => !memberIds.has(m.id))

  const jumpTo = useCallback((messageId: string) => {
    onJumpToMessage?.(messageId)
    onClose()
  }, [onJumpToMessage, onClose])

  const viewerMessage = isOpen && viewerMessageId ? messages.find(m => m.id === viewerMessageId) ?? null : null

  const rootTitle = group ? 'Group Info' : (peer?.name ?? 'Info')

  const leftActions: (ContextMenuAction & { icon: LucideIcon })[] = group
    ? (groupEditing
        ? [{
            key: 'add',
            label: 'Add member',
            icon: Plus,
            closesOnAction: false,
            onAction: openAddFlow,
          }]
        : [
            ...(isPrimary ? [{
              key: 'purge',
              label: 'Purge group',
              icon: Trash2,
              variant: 'danger' as const,
              closesOnAction: false,
              onAction: () => setConfirmPurge(true),
            }] : []),
            {
              key: 'leave',
              label: 'Leave',
              icon: LogOut,
              variant: 'danger' as const,
              closesOnAction: false,
              onAction: () => setConfirmLeave(true),
            },
          ])
    : directAction
      ? [{
          key: 'direct',
          label: directAction.label,
          icon: Trash2,
          variant: 'danger' as const,
          closesOnAction: false,
          onAction: () => setConfirmDirect(true),
        }]
      : []

  const leftFooterNode = leftActions.length > 0 ? (
    <FooterPill>
      {leftActions.map(a => (
        <ActionButton key={a.key} icon={a.icon} label={a.label} variant={a.variant} onClick={a.onAction} />
      ))}
    </FooterPill>
  ) : undefined
  const groupEditPill = group && isPrimary ? (
    <HeaderPill>
      <PillButton
        icon={MoreHorizontal}
        label={groupEditing ? 'Stop editing' : 'Edit group'}
        onClick={groupEditing ? exitGroupEdit : enterGroupEdit}
      />
    </HeaderPill>
  ) : undefined

  const nameDirty = !!group && groupEditing
    && displayGroupName(group.name) === group.name
    && nameText.trim().length > 0
    && nameText.trim() !== group.name

  const donePill = nameDirty ? (
    <HeaderPill>
      <PillButton
        icon={Check}
        label="Done"
        accent="success"
        onClick={async () => { await handleRename(); exitGroupEdit() }}
      />
    </HeaderPill>
  ) : undefined

  const sheetMenuItems: ContextMenuItem[] = group
    ? [
        ...(groupEditing
          ? [
              { key: 'add', label: 'Add member', icon: Plus, onAction: openAddFlow },
              { key: 'stop', label: 'Stop editing', icon: Pencil, onAction: exitGroupEdit },
            ]
          : isPrimary
            ? [{ key: 'edit', label: 'Edit', icon: Pencil, onAction: enterGroupEdit }]
            : []),
        ...(isPrimary
          ? [{ key: 'purge', label: 'Purge group', icon: Trash2, destructive: true, onAction: () => setConfirmPurge(true) }]
          : []),
        { key: 'leave', label: 'Leave', icon: LogOut, destructive: true, onAction: () => setConfirmLeave(true) },
      ]
    : directAction
      ? [{ key: 'direct', label: directAction.label, icon: Trash2, destructive: true, onAction: () => setConfirmDirect(true) }]
      : []
  const sheetHeaderMenu = sheetMenuItems.length > 0
    ? <OverlayHeaderMenu items={sheetMenuItems} align="left" />
    : undefined

  const renderAddRoster = (filter: string) => {
    const q = filter.trim().toLowerCase()
    const list = q
      ? nonMemberMedics.filter(m =>
          m.firstName?.toLowerCase().includes(q) ||
          m.lastName?.toLowerCase().includes(q) ||
          m.rank?.toLowerCase().includes(q) ||
          [m.rank, m.lastName].filter(Boolean).join(' ').toLowerCase().includes(q)
        )
      : nonMemberMedics
    return (
      <div className="py-1">
        {list.map(medic => (
          <button
            key={medic.id}
            onClick={() => handleAddMember(medic.id)}
            className={`flex items-center w-full ${INSET} py-2.5 gap-3 text-left hover:bg-themewhite2 active:scale-95 transition-all`}
          >
            <UserAvatar avatarId={medic.avatarId} avatarBlob={medic.avatarBlob} userId={medic.id} firstName={medic.firstName} lastName={medic.lastName} className="w-8 h-8" />
            <span className="flex-1 text-sm text-primary truncate">{getDisplayName(medic)}</span>
          </button>
        ))}
        {list.length === 0 && (
          <p className="text-[10pt] text-tertiary text-center py-6">
            {q ? 'No contacts found' : 'Everyone in the cluster is already in the group'}
          </p>
        )}
      </div>
    )
  }

  const mediaSection = <SharedMediaGrid messages={messages} onSelect={setViewerMessageId} />

  const directIdentity = peer?.sub ? (
    <p className={`${INSET} pt-3 pb-1 text-[10pt] text-tertiary truncate`}>{peer.sub}</p>
  ) : null

  const groupGovernance = group && (
    <>
      {groupEditing ? (
        <TextInput
          value={nameText}
          onChange={setNameText}
          onKeyDown={e => { if (e.key === 'Enter') { handleRename(); e.currentTarget.blur() } }}
          placeholder="Group name"
          ariaLabel="Group name"
        />
      ) : (
        <div className={`${INSET} py-3`}>
          <p className="text-base font-medium text-primary">{displayGroupName(group.name)}</p>
        </div>
      )}

      <div className={INSET}>
        <div className="mb-2">
          <p className="text-[10pt] text-tertiary">{members.length} members</p>
        </div>

        {actionError && (
          <p className="mb-2 text-[10pt] text-themeredred">{actionError}</p>
        )}

        {members.map(member => (
          <div key={member.userId} className="flex items-center gap-3 py-2">
            <UserAvatar
              avatarId={member.avatarId}
              firstName={member.firstName}
              lastName={member.lastName}
              className="w-9 h-9"
            />
            <div className="flex-1 min-w-0">
              <p className="text-sm text-primary truncate">{getMemberName(member)}</p>
              {member.role === 'admin' && (
                <span className="text-[9pt] text-themeblue2 font-medium">Primary</span>
              )}
            </div>
            {groupEditing && isPrimary && (
              <div className="flex items-center gap-1 shrink-0">
                {member.role === 'admin' ? (
                  primaryCount > 1 ? (
                    <button
                      onClick={() => handleDemote(member.userId)}
                      title="Remove primary"
                      className="p-1.5 rounded-full hover:bg-primary/5 active:scale-95 transition-all"
                    >
                      <Star size={15} className="text-themeblue2 fill-themeblue2" />
                    </button>
                  ) : (
                    <span className="p-1.5" title="Last primary">
                      <Star size={15} className="text-themeblue2 fill-themeblue2" />
                    </span>
                  )
                ) : (
                  <button
                    onClick={() => handlePromote(member.userId)}
                    title="Make primary"
                    className="p-1.5 rounded-full hover:bg-themeblue2/10 active:scale-95 transition-all"
                  >
                    <Star size={15} className="text-tertiary" />
                  </button>
                )}
                {member.userId !== userId && (
                  <button
                    onClick={() => setPendingRemove(member.userId)}
                    title="Remove from group"
                    className="p-1.5 rounded-full hover:bg-themeredred/10 active:scale-95 transition-all"
                  >
                    <X size={15} className="text-red-400" />
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  )

  const rootBody = (
    <div className="pb-2">
      {group ? groupGovernance : directIdentity}
      {mediaSection}
      {group && (
        <>
          <ConfirmDialog
            visible={confirmPurge}
            title="Purge this group?"
            subtitle="Deletes the conversation and all its messages for everyone. This can't be undone."
            confirmLabel="Purge"
            variant="danger"
            onConfirm={handlePurge}
            onCancel={() => setConfirmPurge(false)}
          />

          <ConfirmDialog
            visible={confirmLeave}
            title="Leave this group?"
            subtitle="You'll stop receiving its messages. Rejoining needs another member to add you back."
            confirmLabel="Leave"
            variant="danger"
            onConfirm={() => { setConfirmLeave(false); if (onLeave) onLeave(group.groupId) }}
            onCancel={() => setConfirmLeave(false)}
          />

          <ConfirmDialog
            visible={!!pendingRemove}
            title="Remove this member?"
            subtitle="They lose access to the group and its messages."
            confirmLabel="Remove"
            variant="danger"
            onConfirm={() => { const id = pendingRemove; setPendingRemove(null); if (id) handleRemoveMember(id) }}
            onCancel={() => setPendingRemove(null)}
          />
        </>
      )}

      {directAction && (
        <ConfirmDialog
          visible={confirmDirect}
          title={directAction.confirmTitle}
          subtitle={directAction.confirmSubtitle}
          confirmLabel={directAction.confirmLabel}
          variant="danger"
          onConfirm={() => { setConfirmDirect(false); directAction.onConfirm() }}
          onCancel={() => setConfirmDirect(false)}
        />
      )}
    </div>
  )

  const screens: Record<string, StackScreen> = {
    root: isMobile
      ? { title: rootTitle, flush: true, headerLeft: sheetHeaderMenu, headerActions: donePill, render: () => rootBody }
      : { title: rootTitle, flush: true, headerLeft: groupEditPill, headerActions: donePill, footer: leftFooterNode, render: () => rootBody },
    add: {
      title: 'Add member',
      flush: true,
      searchPlaceholder: 'Filter roster…',
      footer: (_p, nav) => (
        <FooterPill>
          <ActionButton icon={UserPlus} label="Off-roster" onClick={() => offRoster.openMethods(nav)} />
        </FooterPill>
      ),
      render: (_p, _nav, filter) => renderAddRoster(filter),
    },
    ...offRoster.screens,
  }

  return (
    <>
      <PaneStack
        isOpen={isOpen}
        onClose={onClose}
        initial={{ key: 'root' }}
        screens={screens}
        navRef={navRef}
        maxHeight={60}
        zIndex={1200}
      />
      {viewerMessage && (
        <AttachmentViewer
          message={viewerMessage}
          onClose={() => setViewerMessageId(null)}
          onShowInChat={onJumpToMessage ? () => { setViewerMessageId(null); jumpTo(viewerMessage.id) } : undefined}
        />
      )}
    </>
  )
}
