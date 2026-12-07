import { useState, useRef, useEffect, useCallback, memo, useImperativeHandle, forwardRef, useMemo } from 'react'
import { clusterLabel } from '../../Utilities/clusterLabel'
import type { ReactNode } from 'react'
import { Trash2, Headset, Play, MessageSquare, ChevronRight, ChevronDown, Pin, Check, Send, Users } from 'lucide-react'
import { useSpring, animated } from '@react-spring/web'
import { MobilePageHeader, ConversationTitlePill, ConversationActionsReserve } from '@/Components/primitives/MobilePageHeader'
import { CardMorphSheet } from '@/Components/primitives/CardMorphSheet'
import { useHeldWhileOpen } from '../../Hooks/useHeldWhileOpen'
import { ConversationIntroCard } from '../Messages/ConversationIntroCard'
import { RailSearchRow } from '@/Components/primitives/RailSearchRow'
import { DesktopRail } from '@/Components/primitives/DesktopRail'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { useClinicMedics } from '../../Hooks/useClinicMedics'
import { useMessagesContext } from '../../Hooks/MessagesContext'
import { useMessagingStore } from '../../stores/useMessagingStore'
import { useAuthStore } from '../../stores/useAuthStore'
import type { RequestStatus } from '../../Hooks/useMessages'
import { ContactListItem } from './ContactListItem'
import { GroupListItem } from './GroupListItem'
import { getDisplayName } from '../../Utilities/nameUtils'
import { ConversationInfoPanel } from './ConversationInfoPanel'
import { UserAvatar } from './UserAvatar'
import { SkeletonSections } from '@/Components/primitives/Skeleton'
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import { ProvisionalDeviceModal } from './ProvisionalDeviceModal'
import { useAuth } from '../../Hooks/useAuth'
import { useCallActions } from '../../Hooks/CallContext'
import { useAvatar } from '../../Utilities/AvatarContext'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { useClinicGroupedMedics } from '../../Hooks/useClinicGroupedMedics'
import { useSubClusters } from '../../Hooks/useSubClusters'
import { usePeerAvailability, type UnavailableReason } from '../../Hooks/usePeerAvailability'
import { ChatDetailView, type ParticipantStatus } from '../ChatDetailView'
import { OutsideEntityConversation, type DraftPayload } from '../Messages/OutsideEntityConversation'
import { PaneStack } from '@/Components/primitives/PaneStack'
import type { StackNav } from '@/Components/stackNav'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { useLongPress } from '../../Hooks/useLongPress'
import { useIsMobile } from '../../Hooks/useIsMobile'
import type { ClinicMedic } from '../../Types/SupervisorTestTypes'
import type { DecryptedSignalMessage } from '../../lib/signal/transportTypes'
import type { MessageContent } from '../../lib/signal/messageContent'
import { displayGroupName, type GroupInfo, type GroupMember } from '../../lib/signal/groupTypes'
import { useContactPicker, type ContactPickerTarget } from '../Messages/useContactPicker'
import { TextInput } from '@/Components/primitives/FormInputs'
import { emitErrorToast } from '../../lib/errorFeedback'
import { createOutboundOutsideEntity, sendOutsideEntityReply, sendOutsideEntityAttachment, isMilEmail, MIL_UNSUPPORTED_MESSAGE } from '../../lib/outsideEntityService'
import { getAllOutsideEntityChannels, migrateLegacyChannelKeys, type OutsideEntityChannel } from '../../lib/outsideEntityChannelStore'
import { saveMessage } from '../../lib/signal/messageStore'
import { useOutboundAllowed } from '../../Hooks/useOutboundAllowed'
import { fileOutsideEntityAnchor } from '../../lib/outsideEntityThread'
import { SYSTEM_USER_ID } from '../../lib/signal/systemIdentity'
import { isSystemMessage, isOutsideOriginCard } from '../../Hooks/useAdminSystemConversations'
import { lastActivityMessage, activityPreview } from '../../Utilities/conversationActivity'
import { CallsPane } from './CallsPane'
import { useCallHistory, type CallHistoryEntry } from '../../Hooks/useCallHistory'
import { ListGroupLabel } from '@/Components/primitives/Section'
import { serverNowIso } from '../../lib/serverClock'

export type MessagesView = 'messages' | 'messages-chat' | 'messages-group-chat'

export type MessagingLens = 'chat' | 'calls'

const HQ_GROUP_ID = '__hq__'

export interface MessagesPanelHandle {
  openNew: () => void
  showGroupInfo: () => void
  showOutsideInfo: () => void
}

interface MessagesPanelProps {
  view: MessagesView
  selectedPeerId: string | null
  selectedGroupId: string | null
  onSelectPeer: (medic: ClinicMedic) => void
  onSelectGroup: (group: GroupInfo) => void
  onBack?: () => void
  searchQuery: string
  onSearchClear: () => void
  onSearchChange: (value: string) => void
  onOpenSettings?: () => void
  lens?: MessagingLens
  onLensChange?: (lens: MessagingLens) => void
  scrollToMessageId?: string | null
  onScrollConsumed?: () => void
  registerThreadBack?: (closer: (() => boolean) | null) => void
}


type PreviewTarget = {
  key: string
  type: 'contact' | 'group'
  medic?: ClinicMedic
  group?: GroupInfo
  hasConversation: boolean
  isPinned: boolean
}

const conversationFace = (id: string) =>
  document.querySelector<HTMLElement>(`[data-conv-face="${CSS.escape(id)}"]`)

function MobileConversationSheet({ open, faceId, onClose, children }: {
  open: boolean
  faceId: string | null
  onClose: () => void
  children: ReactNode
}) {
  const heldId = useHeldWhileOpen(open, faceId)
  const heldContent = useHeldWhileOpen(open, children)
  return (
    <CardMorphSheet faceId={heldId} face={conversationFace} open={open} onClose={onClose} label="Conversation">
      {(content) => <div className={`flex-1 min-h-0 flex flex-col ${content}`}>{heldContent}</div>}
    </CardMorphSheet>
  )
}

function LongPressRow({ children, onLongPress: onLongPressCb, onClick, faceKey }: {
  children: React.ReactNode
  onLongPress: (rect: DOMRect) => void
  onClick: () => void
  faceKey?: string
}) {
  const rowRef = useRef<HTMLDivElement>(null)
  const firedRef = useRef(false)

  const handleLongPress = useCallback(() => {
    firedRef.current = true
    if (rowRef.current) onLongPressCb(rowRef.current.getBoundingClientRect())
  }, [onLongPressCb])

  const { isPressing, ...longPressHandlers } = useLongPress(handleLongPress, { delay: 400 })

  const handleClick = useCallback(() => {
    if (firedRef.current) { firedRef.current = false; return }
    onClick()
  }, [onClick])

  return (
    <div
      ref={rowRef}
      data-conv-face={faceKey}
      {...longPressHandlers}
      onClick={handleClick}
      onContextMenu={e => { e.preventDefault(); if (rowRef.current) onLongPressCb(rowRef.current.getBoundingClientRect()) }}
      style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none', userSelect: 'none', touchAction: 'manipulation' }}
      className={`select-none transition-opacity duration-100 ${isPressing ? 'opacity-60' : ''}`}
    >
      {children}
    </div>
  )
}

function buildMenuItems(
  target: PreviewTarget,
  handlers: { onOpen: () => void; onTogglePin: () => void; onDelete: () => void },
): ContextMenuItem[] {
  const items: ContextMenuItem[] = [
    { key: 'open', label: target.hasConversation ? 'Open' : 'Message', icon: MessageSquare, onAction: handlers.onOpen },
  ]
  if (target.hasConversation) {
    items.push(
      { key: 'pin', label: target.isPinned ? 'Unpin' : 'Pin', icon: Pin, onAction: handlers.onTogglePin },
      { key: 'delete', label: 'Delete', icon: Trash2, onAction: handlers.onDelete, destructive: true },
    )
  }
  return items
}


type ConversationEntry = {
  key: string
  type: 'contact' | 'group'
  lastMessageTime: string
  medic?: ClinicMedic
  group?: GroupInfo
}

interface ConversationPaneProps {
  medics: ClinicMedic[]
  groups: Record<string, GroupInfo>
  conversations: Record<string, DecryptedSignalMessage[]>
  unreadCounts: Record<string, number>
  unavailableIds: Map<string, UnavailableReason>
  onSelectPeer: (medic: ClinicMedic) => void
  onSelectGroup: (group: GroupInfo) => void
  deleteConversation: (conversationKey: string) => void
  loading?: boolean
  searchQuery: string
  onSearchClear: () => void
}

function ConversationPane({
  medics,
  groups,
  conversations,
  unreadCounts,
  unavailableIds,
  onSelectPeer,
  onSelectGroup,
  deleteConversation,
  loading,
  searchQuery,
  onSearchClear,
}: ConversationPaneProps) {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const signalReady = useAuthStore(s => s.signalReady)
  const { currentAvatar } = useAvatar()
  const { ownClinicMedics, nearbyByClinic, nearbyClinicNames } = useClinicGroupedMedics(medics)
  const { subClusters } = useSubClusters()
  const isMobile = useIsMobile()
  const pinnedKeysArr = useMessagingStore(s => s.pinnedConversationKeys)
  const pinnedKeys = useMemo(() => new Set(pinnedKeysArr), [pinnedKeysArr])
  const togglePinConversation = useMessagingStore(s => s.togglePinConversation)
  const [liftedMenu, setLiftedMenu] = useState<{ rect: DOMRect; row: ReactNode; items: ContextMenuItem[] } | null>(null)
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set())
  const toggleGroupCollapse = useCallback((id: string) => {
    setCollapsedGroups(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])
  const seededCollapseRef = useRef<Set<string>>(new Set())
  useEffect(() => {
    const unseeded = nearbyClinicNames
      .map(name => `clinic:${name}`)
      .filter(id => !seededCollapseRef.current.has(id))
    if (unseeded.length === 0) return
    unseeded.forEach(id => seededCollapseRef.current.add(id))
    setCollapsedGroups(prev => {
      const next = new Set(prev)
      unseeded.forEach(id => next.add(id))
      return next
    })
  }, [nearbyClinicNames])
  const [pendingDelete, setPendingDelete] = useState<PreviewTarget | null>(null)
  const firstLoad = !!loading && medics.length === 0 && Object.keys(groups).length === 0

  const closeMenu = useCallback(() => setLiftedMenu(null), [])

  const menuItemsFor = useCallback((target: PreviewTarget): ContextMenuItem[] => buildMenuItems(target, {
    onOpen: () => {
      if (target.type === 'group' && target.group) onSelectGroup(target.group)
      else if (target.type === 'contact' && target.medic) onSelectPeer(target.medic)
    },
    onTogglePin: () => togglePinConversation(target.key),
    onDelete: () => setPendingDelete(target),
  }), [onSelectGroup, onSelectPeer, togglePinConversation])

  const openMenu = useCallback((rect: DOMRect, row: ReactNode, target: PreviewTarget) => {
    setLiftedMenu({ rect, row, items: menuItemsFor(target) })
  }, [menuItemsFor])

  const renderContactRow = useCallback((medic: ClinicMedic) => {
    const item = <ContactListItem medic={medic} unreadCount={0} unavailable={unavailableIds.has(medic.id)} unavailableReason={unavailableIds.get(medic.id)} onClick={() => {}} />
    const target: PreviewTarget = { key: medic.id, type: 'contact', medic, hasConversation: false, isPinned: false }
    return isMobile ? (
      <LongPressRow
        key={medic.id}
        faceKey={medic.id}
        onClick={() => onSelectPeer(medic)}
        onLongPress={(rect) => openMenu(rect, item, target)}
      >
        {item}
      </LongPressRow>
    ) : (
      <ContactListItem
        key={medic.id}
        medic={medic}
        unreadCount={0}
        unavailable={unavailableIds.has(medic.id)}
        unavailableReason={unavailableIds.get(medic.id)}
        onClick={() => onSelectPeer(medic)}
      />
    )
  }, [isMobile, unavailableIds, onSelectPeer, openMenu])

  const renderRosterGroup = useCallback((id: string, name: string, groupMedics: ClinicMedic[]) => {
    if (groupMedics.length === 0) return null
    const collapsed = collapsedGroups.has(id)
    return (
      <div key={id}>
        <button
          onClick={() => toggleGroupCollapse(id)}
          className="w-full flex items-center gap-2 py-2 px-4 bg-secondary/5 border-y border-primary/5 text-left active:scale-[0.99] transition-transform"
          aria-label={collapsed ? `Expand ${name}` : `Collapse ${name}`}
        >
          {collapsed ? <ChevronRight size={14} className="text-tertiary shrink-0" /> : <ChevronDown size={14} className="text-tertiary shrink-0" />}
          <span className="text-[9pt] font-medium text-tertiary uppercase tracking-wide truncate flex-1">{name}</span>
        </button>
        {!collapsed && groupMedics.map(renderContactRow)}
      </div>
    )
  }, [collapsedGroups, toggleGroupCollapse, renderContactRow])

  const selfMedic: ClinicMedic | null = userId
    ? { id: userId, firstName: null, lastName: 'Notes', middleInitial: null, rank: null, credential: null, avatarId: currentAvatar.id }
    : null

  const sortedGroups = Object.values(groups).filter(g => !g.systemType)
    .sort((a, b) => displayGroupName(a.name).localeCompare(displayGroupName(b.name)))

  const activeConversationIds = useMemo(() => {
    const ids = new Set<string>()
    for (const [key, msgs] of Object.entries(conversations)) {
      if (key === userId || groups[key]) continue
      const hasVisible = msgs.some(m => m.messageType !== 'request-accepted' && !m.threadId)
      if (hasVisible) ids.add(key)
    }
    return ids
  }, [conversations, userId, groups])

  const recentEntries = useMemo(() => {
    const entries: ConversationEntry[] = []
    const medicMap = new Map(medics.map(m => [m.id, m]))
    for (const [key, msgs] of Object.entries(conversations)) {
      if (key === userId) continue
      const lastMsg = lastActivityMessage(msgs)
      if (!lastMsg) continue
      const lastTime = lastMsg.createdAt
      if (groups[key]) {
        entries.push({ key, type: 'group', lastMessageTime: lastTime, group: groups[key] })
      } else {
        const medic = medicMap.get(key) ?? {
          id: key, firstName: null, lastName: 'Unknown', middleInitial: null,
          rank: null, credential: null, avatarId: null,
        }
        entries.push({ key, type: 'contact', lastMessageTime: lastTime, medic })
      }
    }
    entries.sort((a, b) => {
      const aPin = pinnedKeys.has(a.key) ? 1 : 0
      const bPin = pinnedKeys.has(b.key) ? 1 : 0
      if (aPin !== bPin) return bPin - aPin
      return b.lastMessageTime.localeCompare(a.lastMessageTime)
    })
    return entries
  }, [conversations, medics, groups, userId, pinnedKeys])

  const ownFiltered = useMemo(
    () => ownClinicMedics.filter(m => m.id !== userId && !activeConversationIds.has(m.id)),
    [ownClinicMedics, userId, activeConversationIds],
  )
  const ownGroups = useMemo(() => {
    const knownSubIds = new Set(subClusters.map(s => s.id))
    const order: { id: string; name: string }[] = [
      { id: HQ_GROUP_ID, name: 'HQ / Unassigned' },
      ...subClusters.map(s => ({ id: s.id, name: s.name })),
    ]
    const buckets = new Map<string, ClinicMedic[]>(order.map(g => [g.id, []]))
    for (const m of ownFiltered) {
      const key = m.subClusterId && knownSubIds.has(m.subClusterId) ? m.subClusterId : HQ_GROUP_ID
      buckets.get(key)!.push(m)
    }
    return order.map(g => ({ ...g, medics: buckets.get(g.id)! })).filter(g => g.medics.length > 0)
  }, [ownFiltered, subClusters])
  const ownGrouped = subClusters.length > 0

  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return null
    const q = searchQuery.toLowerCase()
    const allMedics = selfMedic ? [selfMedic as typeof medics[0], ...medics] : medics
    const matchedMedics = allMedics.filter(m =>
      m.firstName?.toLowerCase().includes(q) ||
      m.lastName?.toLowerCase().includes(q) ||
      m.rank?.toLowerCase().includes(q) ||
      m.credential?.toLowerCase().includes(q) ||
      m.clinicName?.toLowerCase().includes(q) ||
      (!!m.clinicName && clusterLabel(m.clinicId, m.clinicName).toLowerCase().includes(q)) ||
      [m.rank, m.lastName].filter(Boolean).join(' ').toLowerCase().includes(q)
    )
    const matchedGroups = Object.values(groups).filter(g => !g.systemType && displayGroupName(g.name).toLowerCase().includes(q))

    const alreadyMatched = new Set<string>([
      ...matchedMedics.map(m => m.id),
      ...matchedGroups.map(g => g.groupId),
    ])
    const medicMap = new Map(medics.map(m => [m.id, m]))
    if (selfMedic) medicMap.set(selfMedic.id, selfMedic as typeof medics[0])
    const messageMatches: { conversationKey: string; type: 'contact' | 'group'; medic?: typeof medics[0]; group?: typeof groups[string]; matchedText: string }[] = []
    for (const [key, msgs] of Object.entries(conversations)) {
      if (alreadyMatched.has(key)) continue
      for (const msg of msgs) {
        if (msg.threadId || msg.messageType === 'request-accepted') continue
        if (msg.plaintext?.toLowerCase().includes(q)) {
          messageMatches.push({
            conversationKey: key,
            type: groups[key] ? 'group' : 'contact',
            medic: medicMap.get(key),
            group: groups[key],
            matchedText: msg.plaintext,
          })
          break
        }
      }
    }
    return { medics: matchedMedics, groups: matchedGroups, messages: messageMatches }
  }, [searchQuery, medics, groups, conversations, selfMedic])

  if (firstLoad) {
    return (
      <div className="flex flex-col">
        {!signalReady && <ErrorDisplay type="sync" strip message="Setting up encryption…" />}
        <SkeletonSections sections={[2, 4]} variant="avatar" className="pt-3" />
      </div>
    )
  }

  return (
    <div className="flex flex-col">
      {!signalReady && <ErrorDisplay type="sync" strip message="Setting up encryption…" />}
      <div className="pt-1 pb-28 md:pb-10">
        {searchResults ? (
          <div>
            {searchResults.groups.length > 0 && (
              <>
                <ListGroupLabel>Groups</ListGroupLabel>
                {searchResults.groups.map(group => (
                  <GroupListItem
                    key={group.groupId}
                    group={group}
                    lastMessage={activityPreview(lastActivityMessage(conversations[group.groupId]))}
                    unreadCount={unreadCounts[group.groupId] ?? 0}
                    onClick={() => { onSearchClear(); onSelectGroup(group) }}
                  />
                ))}
              </>
            )}
            {searchResults.medics.length > 0 && (
              <>
                <ListGroupLabel>Contacts</ListGroupLabel>
                {searchResults.medics.map(medic => (
                  <ContactListItem
                    key={medic.id}
                    medic={medic}
                    lastMessage={activityPreview(lastActivityMessage(conversations[medic.id]))}
                    unreadCount={unreadCounts[medic.id] ?? 0}
                    unavailable={unavailableIds.has(medic.id)}
                    unavailableReason={unavailableIds.get(medic.id)}
                    onClick={() => { onSearchClear(); onSelectPeer(medic) }}
                  />
                ))}
              </>
            )}
            {searchResults.messages.length > 0 && (
              <>
                <ListGroupLabel>Messages</ListGroupLabel>
                {searchResults.messages.map(match => {
                  if (match.type === 'group' && match.group) {
                    return (
                      <GroupListItem
                        key={match.conversationKey}
                        group={match.group}
                        lastMessage={match.matchedText}
                        unreadCount={unreadCounts[match.conversationKey] ?? 0}
                        onClick={() => { onSearchClear(); onSelectGroup(match.group!) }}
                      />
                    )
                  }
                  if (match.medic) {
                    return (
                      <ContactListItem
                        key={match.conversationKey}
                        medic={match.medic}
                        lastMessage={match.matchedText}
                        unreadCount={unreadCounts[match.conversationKey] ?? 0}
                        unavailable={unavailableIds.has(match.conversationKey)}
                        unavailableReason={unavailableIds.get(match.conversationKey)}
                        onClick={() => { onSearchClear(); onSelectPeer(match.medic!) }}
                      />
                    )
                  }
                  return null
                })}
              </>
            )}
            {searchResults.groups.length === 0
             && searchResults.medics.length === 0
             && searchResults.messages.length === 0 && (
              <p className="text-[10pt] text-tertiary px-3 py-4 text-center">
                No results in your conversations. Use New Message to find anyone on the Medical Operations app.
              </p>
            )}
          </div>
        ) : (
          <>
            {selfMedic && (() => {
              const selfTarget: PreviewTarget = { key: userId!, type: 'contact', medic: selfMedic, hasConversation: !!conversations[userId!]?.length, isPinned: false }
              const selfItem = <ContactListItem medic={selfMedic} lastMessage={activityPreview(lastActivityMessage(conversations[userId!]))} unreadCount={0} onClick={() => {}} />
              const selfRow = selfTarget.hasConversation
                ? <ContactListItem medic={selfMedic} lastMessage={activityPreview(lastActivityMessage(conversations[userId!]))} unreadCount={0} onClick={() => {}} onMore={(rect) => openMenu(rect, selfItem, selfTarget)} />
                : selfItem
              return (
                <div>
                  {isMobile ? (
                    <LongPressRow
                      faceKey={selfMedic.id}
                      onClick={() => onSelectPeer(selfMedic)}
                      onLongPress={(rect) => openMenu(rect, selfItem, selfTarget)}
                    >
                      {selfRow}
                    </LongPressRow>
                  ) : (
                    <div
                      onClick={() => onSelectPeer(selfMedic)}
                      onContextMenu={(e) => { e.preventDefault(); openMenu(e.currentTarget.getBoundingClientRect(), selfItem, selfTarget) }}
                      style={{ cursor: 'pointer' }}
                    >
                      {selfRow}
                    </div>
                  )}
                </div>
              )
            })()}
            {recentEntries.length > 0 && (
              <>
                <ListGroupLabel>Recent</ListGroupLabel>
                {recentEntries.map(entry => {
                  const msgs = conversations[entry.key]
                  const lastMsg = lastActivityMessage(msgs)
                  const isPinned = pinnedKeys.has(entry.key)

                  const handleTap = () => {
                    if (entry.type === 'group' && entry.group) onSelectGroup(entry.group)
                    else if (entry.type === 'contact' && entry.medic) onSelectPeer(entry.medic)
                  }

                  const renderItem = (onMore?: (rect: DOMRect) => void) => entry.type === 'group' && entry.group ? (
                    <GroupListItem
                      group={entry.group}
                      lastMessage={activityPreview(lastMsg)}
                      unreadCount={unreadCounts[entry.key] ?? 0}
                      onClick={() => {}}
                      onMore={onMore}
                    />
                  ) : entry.type === 'contact' && entry.medic ? (
                    <ContactListItem
                      medic={entry.medic}
                      lastMessage={activityPreview(lastMsg)}
                      unreadCount={unreadCounts[entry.key] ?? 0}
                      unavailable={unavailableIds.has(entry.key)}
                      unavailableReason={unavailableIds.get(entry.key)}
                      onClick={() => {}}
                      onMore={onMore}
                    />
                  ) : null

                  const listItem = renderItem()
                  if (!listItem) return null

                  const entryTarget: PreviewTarget = { key: entry.key, type: entry.type, medic: entry.medic, group: entry.group, hasConversation: true, isPinned }
                  const rowItem = renderItem((rect) => openMenu(rect, listItem, entryTarget))

                  return isMobile ? (
                    <LongPressRow
                      key={entry.key}
                      faceKey={entry.key}
                      onClick={handleTap}
                      onLongPress={(rect) => openMenu(rect, listItem, entryTarget)}
                    >
                      {rowItem}
                    </LongPressRow>
                  ) : (
                    <div
                      key={entry.key}
                      onClick={handleTap}
                      onContextMenu={(e) => { e.preventDefault(); openMenu(e.currentTarget.getBoundingClientRect(), listItem, entryTarget) }}
                      style={{ cursor: 'pointer' }}
                    >
                      {rowItem}
                    </div>
                  )
                })}
              </>
            )}

            <div>
              <div className="mx-3 my-2 border-b border-primary/10" />

              {ownFiltered.length > 0 && (
                <>
                  <ListGroupLabel>My Cluster</ListGroupLabel>
                  {ownGrouped
                    ? ownGroups.map(g => renderRosterGroup(g.id, g.name, g.medics))
                    : ownFiltered.map(renderContactRow)}
                </>
              )}

              {nearbyClinicNames.map(clinicName => {
                const filtered = nearbyByClinic[clinicName].filter(m => !activeConversationIds.has(m.id))
                if (filtered.length === 0) return null
                return renderRosterGroup(`clinic:${clinicName}`, clinicName, filtered)
              })}
            </div>

            {(() => {
              const filtered = sortedGroups.filter(g => {
                const msgs = conversations[g.groupId]
                const hasVisible = msgs?.some(m => m.messageType !== 'request-accepted' && !m.threadId)
                return !hasVisible
              })
              return filtered.length > 0 ? (
                <>
                  <div className="mx-3 my-2 border-b border-primary/10" />
                  <ListGroupLabel>Groups</ListGroupLabel>
                  {filtered.map(group => {
                    const item = <GroupListItem group={group} unreadCount={0} onClick={() => {}} />
                    const target: PreviewTarget = { key: group.groupId, type: 'group', group, hasConversation: false, isPinned: false }
                    return isMobile ? (
                      <LongPressRow
                        key={group.groupId}
                        faceKey={group.groupId}
                        onClick={() => onSelectGroup(group)}
                        onLongPress={(rect) => openMenu(rect, item, target)}
                      >
                        {item}
                      </LongPressRow>
                    ) : (
                      <GroupListItem
                        key={group.groupId}
                        group={group}
                        unreadCount={0}
                        onClick={() => onSelectGroup(group)}
                      />
                    )
                  })}
                </>
              ) : null
            })()}
          </>
        )}
      </div>

      <AnchoredMenu
        isOpen={!!liftedMenu}
        anchorRect={liftedMenu?.rect ?? null}
        row={liftedMenu?.row}
        items={liftedMenu?.items ?? []}
        onClose={closeMenu}
        layout="list"
      />

      <ConfirmDialog
        visible={!!pendingDelete}
        title="Delete this conversation?"
        confirmLabel="Delete"
        variant="danger"
        onConfirm={() => {
          if (pendingDelete) deleteConversation(pendingDelete.key)
          setPendingDelete(null)
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  )
}


function ChatDetail({
  peerId,
  conversations,
  medics,
  sendMessage,
  sendImage,
  sendStructured,
  sendVoice,
  sending,
  markAsRead,
  fetchHistory,
  requestStatus,
  acceptRequest,
  editMessage,
  deleteMessages,
  deleteConversation,
  onBack,
  onStartCall,
  onStartVideoCall,
  peerName,
  peerAvatarId,
  peerFirstName,
  peerLastName,
  unavailableIds,
  scrollToMessageId,
  onScrollConsumed,
  registerThreadBack,
}: {
  peerId: string
  conversations: Record<string, DecryptedSignalMessage[]>
  medics: ClinicMedic[]
  sendMessage: (peerId: string, text: string, threadId?: string) => Promise<boolean>
  sendImage: (peerId: string, file: File, opts?: { original?: boolean; threadId?: string }) => Promise<boolean>
  sendStructured: (peerId: string, content: MessageContent, originId: string, preview: string, opts?: { threadId?: string }) => Promise<boolean>
  sendVoice: (peerId: string, recording: any, opts?: { threadId?: string }) => Promise<boolean>
  sending: boolean
  markAsRead: (peerId: string) => void
  fetchHistory: (peerId: string) => Promise<void>
  requestStatus: RequestStatus
  acceptRequest: (peerId: string) => Promise<void>
  editMessage: (peerId: string, messageId: string, newText: string) => void
  deleteMessages: (peerId: string, messageIds: string[]) => void
  deleteConversation: (conversationKey: string) => void
  onBack?: () => void
  onStartCall?: () => void
  onStartVideoCall?: () => void
  peerName?: string
  peerAvatarId?: string | null
  peerFirstName?: string | null
  peerLastName?: string | null
  unavailableIds: Map<string, UnavailableReason>
  scrollToMessageId?: string | null
  onScrollConsumed?: () => void
  registerThreadBack?: (closer: (() => boolean) | null) => void
}) {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const isSelf = peerId === userId
  const [showInfo, setShowInfo] = useState(false)
  const [mediaJumpId, setMediaJumpId] = useState<string | null>(null)

  const participants = useMemo<ParticipantStatus[]>(() => {
    if (isSelf) return []
    return [{
      userId: peerId,
      displayName: peerName ?? 'Unknown',
      available: !unavailableIds.has(peerId),
      reason: unavailableIds.get(peerId),
    }]
  }, [peerId, peerName, unavailableIds, isSelf])

  const resolveAvatar = useCallback((_msg: DecryptedSignalMessage, isOwn: boolean, sizeClass = 'w-7 h-7') => {
    if (isOwn) return undefined
    return <UserAvatar avatarId={peerAvatarId} firstName={peerFirstName} lastName={peerLastName} className={sizeClass} />
  }, [peerAvatarId, peerFirstName, peerLastName])

  const canCall = !isSelf && (requestStatus === 'accepted' || requestStatus === 'none') && (onStartCall || onStartVideoCall)

  const peer = medics.find(m => m.id === peerId)
  const title = isSelf ? 'Notes' : peerName ?? 'Chat'
  const openInfo = () => setShowInfo(true)
  const peerAvatar = (className: string) => (
    <UserAvatar avatarId={peerAvatarId} firstName={peerFirstName} lastName={peerLastName} avatarBlob={peer?.avatarBlob} userId={peerId} className={className} />
  )

  const mobileHeader = (
    <MobilePageHeader
      className="md:hidden"
      onBack={onBack}
      title={<ConversationTitlePill avatar={peerAvatar('w-8 h-8')} title={title} onClick={openInfo} />}
      actions={canCall ? (
        <HeaderPill>
          {onStartVideoCall && (
            <PillButton icon={Play} onClick={onStartVideoCall} label="Video call" />
          )}
          {onStartCall && (
            <PillButton icon={Headset} onClick={onStartCall} label="Voice call" />
          )}
        </HeaderPill>
      ) : <ConversationActionsReserve />}
    />
  )

  const threadHeader = ({ onBack: popThread, sender, avatar }: { onBack: () => void; sender: string; avatar: ReactNode }) => (
    <MobilePageHeader
      className="md:hidden"
      onBack={popThread}
      title={<ConversationTitlePill avatar={avatar} title={`${sender} · thread`} />}
      actions={<ConversationActionsReserve />}
    />
  )

  const introCard = (
    <ConversationIntroCard
      avatar={peerAvatar('w-14 h-14')}
      title={isSelf ? title : peer ? [peer.rank, peer.firstName, peer.lastName].filter(Boolean).join(' ') || title : title}
      subtitle={isSelf ? 'Your messages to yourself' : [peer?.credential, peer?.clinicName].filter(Boolean).join(' · ')}
      onInfo={openInfo}
    />
  )

  return (
    <ChatDetailView
      conversationId={peerId}
      conversations={conversations}
      medics={medics}
      sendMessage={sendMessage}
      sendImage={sendImage}
      sendStructured={sendStructured}
      sendVoice={sendVoice}
      editMessage={editMessage}
      deleteMessages={deleteMessages}
      markAsRead={markAsRead}
      fetchHistory={fetchHistory}
      sending={sending}
      onBack={onBack}
      participants={participants}
      resolveAvatar={resolveAvatar}
      requestFlow={isSelf ? undefined : {
        status: requestStatus,
        peerName,
        onAccept: () => acceptRequest(peerId),
        onDecline: () => {
          deleteConversation(peerId)
          onBack?.()
        },
      }}
      isSelfChat={isSelf}
      showForward
      emptyText={isSelf ? 'Write a note...' : 'No messages'}
      introCard={introCard}
      mobileHeader={mobileHeader}
      threadHeader={threadHeader}
      desktopHeader={null}
      registerThreadBack={registerThreadBack}
      conversationIsGroup={false}
      conversationPeerName={peerName}
      scrollToMessageId={mediaJumpId ?? scrollToMessageId}
      onScrollConsumed={() => { setMediaJumpId(null); onScrollConsumed?.() }}
    >
      <ConversationInfoPanel
        isOpen={showInfo}
        onClose={() => setShowInfo(false)}
        messages={conversations[peerId] ?? []}
        onJumpToMessage={setMediaJumpId}
        peer={{
          userId: peerId,
          name: title,
          avatarId: peerAvatarId,
          firstName: peerFirstName,
          lastName: peerLastName,
        }}
      />
    </ChatDetailView>
  )
}


function GroupChatDetail({
  groupId,
  group,
  conversations,
  medics,
  sendGroupMessage,
  sendGroupImage,
  sendGroupStructured,
  sendGroupVoice,
  sending,
  markAsRead,
  fetchGroupHistory,
  editMessage,
  deleteMessages,
  onBack,
  leaveGroup,
  renameGroup,
  addGroupMember,
  removeGroupMember,
  promoteGroupMember,
  demoteGroupMember,
  purgeGroup,
  fetchGroupMembers,
  unavailableIds,
  showGroupInfo,
  onShowGroupInfo,
  scrollToMessageId,
  onScrollConsumed,
  registerThreadBack,
}: {
  groupId: string
  group: GroupInfo
  conversations: Record<string, DecryptedSignalMessage[]>
  medics: ClinicMedic[]
  sendGroupMessage: (groupId: string, text: string, threadId?: string) => Promise<boolean>
  sendGroupImage: (groupId: string, file: File, opts?: { original?: boolean; threadId?: string }) => Promise<boolean>
  sendGroupStructured: (groupId: string, content: MessageContent, originId: string, preview: string, opts?: { threadId?: string }) => Promise<boolean>
  sendGroupVoice: (groupId: string, recording: any, opts?: { threadId?: string }) => Promise<boolean>
  sending: boolean
  markAsRead: (peerId: string) => void
  fetchGroupHistory: (groupId: string) => Promise<void>
  editMessage: (peerId: string, messageId: string, newText: string) => void
  deleteMessages: (peerId: string, messageIds: string[]) => void
  onBack?: () => void
  leaveGroup: (groupId: string) => Promise<void>
  renameGroup: (groupId: string, name: string) => Promise<void>
  addGroupMember: (groupId: string, userId: string) => Promise<void>
  removeGroupMember: (groupId: string, userId: string) => Promise<void>
  promoteGroupMember: (groupId: string, userId: string) => Promise<{ ok: boolean; error?: string }>
  demoteGroupMember: (groupId: string, userId: string) => Promise<{ ok: boolean; error?: string }>
  purgeGroup: (groupId: string) => Promise<{ ok: boolean; error?: string }>
  fetchGroupMembers: (groupId: string) => Promise<GroupMember[]>
  unavailableIds: Map<string, UnavailableReason>
  showGroupInfo: boolean
  onShowGroupInfo: (show: boolean) => void
  scrollToMessageId?: string | null
  onScrollConsumed?: () => void
  registerThreadBack?: (closer: (() => boolean) | null) => void
}) {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const [membersCache, setMembersCache] = useState<GroupMember[]>([])
  const [mediaJumpId, setMediaJumpId] = useState<string | null>(null)

  useEffect(() => {
    fetchGroupMembers(groupId).then(setMembersCache)
  }, [groupId, fetchGroupMembers])

  const senderNameMap = useMemo(() => {
    const map: Record<string, string> = {}
    for (const m of membersCache) {
      const parts: string[] = []
      if (m.rank) parts.push(m.rank)
      if (m.lastName) parts.push(m.lastName)
      map[m.userId] = parts.join(' ') || m.firstName || 'Unknown'
    }
    return map
  }, [membersCache])

  const participants = useMemo<ParticipantStatus[]>(() => {
    return membersCache
      .filter(m => m.userId !== userId)
      .map(m => ({
        userId: m.userId,
        displayName: senderNameMap[m.userId] ?? 'Unknown',
        available: !unavailableIds.has(m.userId),
        reason: unavailableIds.get(m.userId),
      }))
  }, [membersCache, userId, senderNameMap, unavailableIds])

  const resolveAvatar = useCallback((msg: DecryptedSignalMessage, isOwn: boolean, sizeClass = 'w-7 h-7') => {
    if (isOwn) return undefined
    const senderMedic = medics.find(m => m.id === msg.senderId)
    const senderMember = membersCache.find(m => m.userId === msg.senderId)
    return (
      <UserAvatar
        avatarId={senderMedic?.avatarId ?? senderMember?.avatarId}
        firstName={senderMedic?.firstName ?? senderMember?.firstName}
        lastName={senderMedic?.lastName ?? senderMember?.lastName}
        className={sizeClass}
      />
    )
  }, [medics, membersCache])

  const resolveSenderName = useCallback((msg: DecryptedSignalMessage) => {
    if (msg.senderId === userId) return undefined
    return senderNameMap[msg.senderId]
  }, [senderNameMap, userId])

  const handleLeave = useCallback(async (gid: string) => {
    await leaveGroup(gid)
    onBack?.()
  }, [leaveGroup, onBack])

  const handlePurge = useCallback(async (gid: string) => {
    const res = await purgeGroup(gid)
    if (res.ok) onBack?.()
    return res
  }, [purgeGroup, onBack])

  const groupTitle = displayGroupName(group.name)
  const groupAvatar = (iconClassName: string) => (
    <div className="w-full h-full rounded-full bg-themeblue3/15 text-themeblue3 flex items-center justify-center">
      <Users className={iconClassName} />
    </div>
  )

  const mobileHeader = (
    <MobilePageHeader
      className="md:hidden"
      onBack={onBack}
      title={<ConversationTitlePill avatar={groupAvatar('w-4 h-4')} title={groupTitle} onClick={() => onShowGroupInfo(true)} />}
      actions={<ConversationActionsReserve />}
    />
  )

  const threadHeader = ({ onBack: popThread }: { onBack: () => void }) => (
    <MobilePageHeader
      className="md:hidden"
      onBack={popThread}
      title={<ConversationTitlePill avatar={groupAvatar('w-4 h-4')} title={`${groupTitle} · thread`} />}
      actions={<ConversationActionsReserve />}
    />
  )

  const introCard = (
    <ConversationIntroCard
      avatar={<div className="w-14 h-14">{groupAvatar('w-7 h-7')}</div>}
      title={groupTitle}
      subtitle={`${group.memberCount} ${group.memberCount === 1 ? 'member' : 'members'}`}
      onInfo={() => onShowGroupInfo(true)}
    />
  )

  return (
    <ChatDetailView
      conversationId={groupId}
      conversations={conversations}
      medics={medics}
      sendMessage={sendGroupMessage}
      sendImage={sendGroupImage}
      sendStructured={sendGroupStructured}
      sendVoice={sendGroupVoice}
      editMessage={editMessage}
      deleteMessages={deleteMessages}
      markAsRead={markAsRead}
      fetchHistory={fetchGroupHistory}
      sending={sending}
      onBack={onBack}
      participants={participants}
      resolveAvatar={resolveAvatar}
      resolveSenderName={resolveSenderName}
      emptyText="No messages"
      introCard={introCard}
      mobileHeader={mobileHeader}
      threadHeader={threadHeader}
      desktopHeader={null}
      registerThreadBack={registerThreadBack}
      conversationIsGroup={true}
      conversationPeerName={displayGroupName(group.name)}
      scrollToMessageId={mediaJumpId ?? scrollToMessageId}
      onScrollConsumed={() => { setMediaJumpId(null); onScrollConsumed?.() }}
    >
      <ConversationInfoPanel
        isOpen={showGroupInfo}
        onClose={() => onShowGroupInfo(false)}
        messages={conversations[groupId] ?? []}
        onJumpToMessage={setMediaJumpId}
        group={group}
        userId={userId}
        medics={medics}
        onLeave={handleLeave}
        onRename={renameGroup}
        onAddMember={addGroupMember}
        onRemoveMember={removeGroupMember}
        onPromoteMember={promoteGroupMember}
        onDemoteMember={demoteGroupMember}
        onPurge={handlePurge}
        fetchMembers={fetchGroupMembers}
      />
    </ChatDetailView>
  )
}


export const MessagesPanel = memo(forwardRef<MessagesPanelHandle, MessagesPanelProps>(function MessagesPanel({ view, selectedPeerId, selectedGroupId, onSelectPeer, onSelectGroup, onBack, searchQuery, onSearchClear, onSearchChange, onOpenSettings, lens = 'chat', onLensChange, scrollToMessageId, onScrollConsumed, registerThreadBack }, ref) {
  const messagesCtx = useMessagesContext()
  const { medics, loading } = useClinicMedics()
  const callActions = useCallActions()
  const isMobile = useIsMobile()
  const [showNewMsg, setShowNewMsg] = useState(false)
  const [showGroupInfo, setShowGroupInfo] = useState(false)
  const [showOutsideInfo, setShowOutsideInfo] = useState(false)
  useEffect(() => { setShowOutsideInfo(false) }, [selectedPeerId])
  const outboundClinicId = useAuthStore(s => s.clinicId)
  const clusterName = ((useAuthStore(s => s.profile.clinicName) ?? '').trim()) || 'Medical section'
  const [outEmail, setOutEmail] = useState('')
  const [outError, setOutError] = useState<string | null>(null)
  const resetOutbound = useCallback(() => { setOutEmail(''); setOutError(null) }, [])
  const [outDraft, setOutDraft] = useState<ClinicMedic | null>(null)
  const selectedPeerRef = useRef(selectedPeerId)
  selectedPeerRef.current = selectedPeerId
  useEffect(() => {
    if (outDraft && selectedPeerId !== outDraft.id) setOutDraft(null)
  }, [outDraft, selectedPeerId])
  const outMil = isMilEmail(outEmail)
  const outboundAllowed = useOutboundAllowed(showNewMsg)
  const stackNavRef = useRef<StackNav | null>(null)

  useImperativeHandle(ref, () => ({
    openNew: () => setShowNewMsg(true),
    showGroupInfo: () => setShowGroupInfo(true),
    showOutsideInfo: () => setShowOutsideInfo(true),
  }), [])

  const rawConversations = useMessagingStore(s => s.conversations)
  const unreadCounts = useMessagingStore(s => s.unreadCounts)
  const groups = useMessagingStore(s => s.groups)
  const sendingMap = useMessagingStore(s => s.sendingMap)
  const isDevRole = useAuthStore(s => s.isDevRole)
  const currentUserId = useAuthStore(s => s.user?.id ?? null)

  const conversations = useMemo(() => {
    if (!isDevRole) return rawConversations
    const out: Record<string, typeof rawConversations[string]> = {}
    for (const [key, msgs] of Object.entries(rawConversations)) {
      if (key === SYSTEM_USER_ID) { out[key] = msgs; continue }
      const filtered = msgs.filter(m => !isSystemMessage(m) || isOutsideOriginCard(m))
      if (filtered.length > 0) out[key] = filtered
    }
    return out
  }, [rawConversations, isDevRole])

  const peerProfiles = useMessagingStore(s => s.peerProfiles)

  const peerExtras = useMemo(() => {
    const peerList = Object.values(peerProfiles)
    if (peerList.length === 0) return []
    const have = new Set(medics.map(m => m.id))
    const hasVisibleMessage = (msgs: DecryptedSignalMessage[] | undefined) =>
      !!msgs?.some(m => m.messageType !== 'request-accepted' && !m.threadId)
    return peerList.filter(m =>
      !have.has(m.id) && (
        hasVisibleMessage(conversations[m.id]) ||
        m.id === selectedPeerId
      ),
    )
  }, [medics, peerProfiles, conversations, selectedPeerId])

  const allMedics = useMemo(() => {
    const extras = outDraft ? [...peerExtras, outDraft] : peerExtras
    return extras.length === 0 ? medics : [...medics, ...extras]
  }, [medics, peerExtras, outDraft])

  const medicIds = useMemo(() => allMedics.map(m => m.id), [allMedics])
  const unavailableIds = usePeerAvailability(medicIds)

  const callHistory = useCallHistory(allMedics)
  const handleRedial = useCallback((entry: CallHistoryEntry) => {
    callActions?.startCall({ userId: entry.peerId, displayName: getDisplayName(entry.peer) })
  }, [callActions])

  const handlePick = useCallback((target: ContactPickerTarget) => {
    setShowNewMsg(false)
    if (target.kind === 'group') onSelectGroup(target.group)
    else if (target.kind === 'contact') onSelectPeer(target.medic)
  }, [onSelectGroup, onSelectPeer])

  const picker = useContactPicker({
    navRef: stackNavRef,
    title: 'New Message',
    extraPeers: peerExtras,
    includeGroups: true,
    allowCreateGroup: true,
    onPick: handlePick,
    onGroupCreated: () => setShowNewMsg(false),
    ...(outboundAllowed
      ? {
          extraFooter: (nav: StackNav) => (
            <ActionButton icon={Send} label="Email" onClick={() => { resetOutbound(); nav.push('outbound') }} />
          ),
        }
      : {}),
  })

  const [outsideChannels, setOutsideChannels] = useState<Record<string, OutsideEntityChannel>>({})
  const refreshOutsideChannels = useCallback(async () => {
    const list = await getAllOutsideEntityChannels().catch(() => [])
    setOutsideChannels(Object.fromEntries(list.map(c => [c.entity_id, c])))
  }, [])
  useEffect(() => {
    void migrateLegacyChannelKeys(useMessagingStore.getState().conversations)
      .catch(() => 0)
      .then(refreshOutsideChannels)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshOutsideChannels])

  const ctxDeleteConversation = messagesCtx?.deleteConversation
  const deleteOutsideConversation = useCallback((key: string) => {
    if (!ctxDeleteConversation) return
    void Promise.resolve(ctxDeleteConversation(key)).then(refreshOutsideChannels)
  }, [ctxDeleteConversation, refreshOutsideChannels])

  const handleOpenOutbound = useCallback(() => {
    const email = outEmail.trim().toLowerCase()
    if (!email.includes('@')) return
    if (isMilEmail(email)) { setOutError(MIL_UNSUPPORTED_MESSAGE); return }
    const draft: ClinicMedic = {
      id: `outbound-draft-${crypto.randomUUID()}`,
      firstName: email,
      lastName: null, middleInitial: null, rank: null, credential: null, avatarId: null,
      outsideFromLabel: clusterName,
    }
    setOutDraft(draft)
    resetOutbound()
    setShowNewMsg(false)
    picker.reset()
    onSelectPeer(draft)
  }, [outEmail, clusterName, resetOutbound, picker, onSelectPeer])

  const draftMintRef = useRef(new Map<string, Promise<{ channel: OutsideEntityChannel } | { error: string }>>())
  const mintDraft = useCallback((draftId: string, email: string) => {
    const existing = draftMintRef.current.get(draftId)
    if (existing) return existing
    const run = (async (): Promise<{ channel: OutsideEntityChannel } | { error: string }> => {
      if (!outboundClinicId || !currentUserId) return { error: 'Could not send.' }
      const res = await createOutboundOutsideEntity({ clinicId: outboundClinicId, recipientEmail: email, fromLabel: clusterName })
      if (!res.ok) return { error: res.error ?? 'Could not send.' }
      const { content, channel } = res.data
      setOutsideChannels(prev => ({ ...prev, [channel.entity_id]: channel }))
      const profile = fileOutsideEntityAnchor(content, currentUserId, clusterName)
      if (selectedPeerRef.current === draftId) onSelectPeer(profile)
      setOutDraft(null)
      return { channel }
    })()
    draftMintRef.current.set(draftId, run)
    void run.then(r => { if ('error' in r) draftMintRef.current.delete(draftId) })
    return run
  }, [outboundClinicId, currentUserId, clusterName, onSelectPeer])

  const handleDraftSend = useCallback(async (draftId: string, email: string, payload: DraftPayload): Promise<string | null> => {
    if (!currentUserId) return 'Could not send.'
    const store = useMessagingStore.getState()
    const localId = `local-${crypto.randomUUID()}`
    const now = serverNowIso()
    const optimistic: DecryptedSignalMessage = {
      id: localId,
      senderId: currentUserId,
      recipientId: draftId,
      plaintext: 'text' in payload ? payload.text : payload.preview,
      content: 'text' in payload ? { type: 'text', text: payload.text } : payload.content,
      messageType: 'message',
      createdAt: now,
      readAt: now,
      status: 'sending',
      originId: localId,
    }
    store.addMessage(optimistic)

    const minted = await mintDraft(draftId, email)
    store.removeOptimisticMessage(draftId, localId)
    if ('error' in minted) return minted.error
    const { channel } = minted
    store.addMessage({ ...optimistic, recipientId: channel.entity_id })

    const sent = 'text' in payload
      ? await sendOutsideEntityReply(channel, payload.text)
      : await sendOutsideEntityAttachment(channel, payload.content)
    store.removeOptimisticMessage(channel.entity_id, localId)
    if (!sent.ok) {
      emitErrorToast('Couldn’t send', sent.error ?? 'The message did not send. Try again.')
      return null
    }
    const final: DecryptedSignalMessage = {
      ...optimistic,
      id: sent.data.id,
      recipientId: channel.entity_id,
      createdAt: sent.data.created_at || now,
      status: 'sent',
      originId: sent.data.id,
    }
    store.addMessage(final)
    void saveMessage(final, currentUserId).catch(() => {})
    return null
  }, [currentUserId, mintDraft])

  const prevViewRef = useRef(view)
  const [contentSpring, contentApi] = useSpring(() => ({ opacity: 1, config: { tension: 300, friction: 26 } }))

  useEffect(() => {
    const prev = prevViewRef.current
    prevViewRef.current = view
    if (prev === view) return

    const changed = prev !== view
    if (changed) {
      contentApi.start({ opacity: 1, from: { opacity: 0 }, config: { tension: 300, friction: 26 } })
    }
  }, [view, contentApi])

  if (!messagesCtx) {
    return (
      <div className="flex items-center justify-center py-12">
        <p className="text-sm text-tertiary">Sign in to use messages.</p>
      </div>
    )
  }

  const {
    sendMessage, sendImage, sendStructured, sendVoice,
    markAsRead, fetchHistory, acceptRequest, editMessage, deleteMessages,
    deleteConversation,
    getRequestStatusForPeer, sendGroupMessage, sendGroupImage, sendGroupStructured, sendGroupVoice,
    leaveGroup, renameGroup, addGroupMember, removeGroupMember,
    promoteGroupMember, demoteGroupMember, purgeGroup,
    fetchGroupMembers, fetchGroupHistory,
  } = messagesCtx

  const activeSending = selectedPeerId
    ? (sendingMap[selectedPeerId] ?? false)
    : selectedGroupId
      ? (sendingMap[selectedGroupId] ?? false)
      : false

  let mainContent: React.ReactNode

  if (view === 'messages-group-chat' && selectedGroupId && groups[selectedGroupId]) {
    mainContent = (
      <GroupChatDetail
        groupId={selectedGroupId}
        group={groups[selectedGroupId]}
        conversations={conversations}
        medics={allMedics}
        sendGroupMessage={sendGroupMessage}
        sendGroupImage={sendGroupImage}
        sendGroupStructured={sendGroupStructured}
        sendGroupVoice={sendGroupVoice}
        sending={activeSending}
        markAsRead={markAsRead}
        fetchGroupHistory={fetchGroupHistory}
        editMessage={editMessage}
        deleteMessages={deleteMessages}
        onBack={onBack}
        leaveGroup={leaveGroup}
        renameGroup={renameGroup}
        addGroupMember={addGroupMember}
        removeGroupMember={removeGroupMember}
        promoteGroupMember={promoteGroupMember}
        demoteGroupMember={demoteGroupMember}
        purgeGroup={purgeGroup}
        fetchGroupMembers={fetchGroupMembers}
        unavailableIds={unavailableIds}
        showGroupInfo={showGroupInfo}
        onShowGroupInfo={setShowGroupInfo}
        scrollToMessageId={scrollToMessageId}
        onScrollConsumed={onScrollConsumed}
        registerThreadBack={registerThreadBack}
      />
    )
  } else if (view === 'messages-chat' && selectedPeerId) {
    const outsideChannel = outsideChannels[selectedPeerId]
    const draftOpen = outDraft?.id === selectedPeerId
    const peer = allMedics.find(m => m.id === selectedPeerId)
    const peerName = peer
      ? [peer.rank, peer.lastName].filter(Boolean).join(' ') || peer.firstName || undefined
      : undefined

    mainContent = outsideChannel || draftOpen ? (
      <OutsideEntityConversation
        key={selectedPeerId}
        channel={outsideChannel ?? null}
        draft={draftOpen && outDraft ? { id: outDraft.id, email: outDraft.firstName ?? '', send: (p) => handleDraftSend(outDraft.id, outDraft.firstName ?? '', p) } : undefined}
        clusterName={outsideChannel?.from_label || peer?.outsideFromLabel || clusterName}
        conversations={conversations}
        medics={allMedics}
        sendMessage={sendMessage}
        editMessage={editMessage}
        deleteMessages={deleteMessages}
        fetchHistory={fetchHistory}
        deleteConversation={deleteOutsideConversation}
        markAsRead={markAsRead}
        showInfo={showOutsideInfo}
        onShowInfo={setShowOutsideInfo}
        scrollToMessageId={scrollToMessageId}
        onScrollConsumed={onScrollConsumed}
        registerThreadBack={registerThreadBack}
        onBack={onBack}
      />
    ) : (
      <ChatDetail
        peerId={selectedPeerId}
        conversations={conversations}
        medics={allMedics}
        sendMessage={sendMessage}
        sendImage={sendImage}
        sendStructured={sendStructured}
        sendVoice={sendVoice}
        sending={activeSending}
        markAsRead={markAsRead}
        fetchHistory={fetchHistory}
        requestStatus={getRequestStatusForPeer(selectedPeerId)}
        acceptRequest={acceptRequest}
        editMessage={editMessage}
        deleteMessages={deleteMessages}
        deleteConversation={deleteConversation}
        onBack={onBack}
        onStartCall={callActions ? () => callActions.startCall({ userId: selectedPeerId, displayName: peerName ?? 'Unknown' }) : undefined}
        onStartVideoCall={callActions ? () => callActions.startVideoCall({ userId: selectedPeerId, displayName: peerName ?? 'Unknown' }) : undefined}
        peerName={peerName}
        peerAvatarId={peer?.avatarId}
        peerFirstName={peer?.firstName}
        peerLastName={peer?.lastName}
        unavailableIds={unavailableIds}
        scrollToMessageId={scrollToMessageId}
        onScrollConsumed={onScrollConsumed}
        registerThreadBack={registerThreadBack}
      />
    )
  } else {
    mainContent = (
      <div className="hidden md:flex items-center justify-center h-full">
        <div className="text-center">
          <MessageSquare className="w-10 h-10 text-tertiary mx-auto mb-3" />
          <p className="text-sm text-tertiary">Message nearby medical assets</p>
        </div>
      </div>
    )
  }

  const conversationPaneProps: ConversationPaneProps = {
    medics: allMedics,
    groups,
    conversations,
    unreadCounts,
    unavailableIds,
    onSelectPeer,
    onSelectGroup,
    deleteConversation,
    loading,
    searchQuery,
    onSearchClear,
  }

  const renderPane = () =>
    lens === 'calls'
      ? <CallsPane entries={callHistory} onRedial={handleRedial} searchQuery={searchQuery} />
      : <ConversationPane {...conversationPaneProps} />

  return (
    <div className="flex h-full relative">
      {isMobile && (
        <div className="w-full h-full overflow-y-auto overscroll-y-contain pt-2">
          {renderPane()}
        </div>
      )}
      <DesktopRail mdOnly className="overflow-hidden">
        <RailSearchRow
          value={searchQuery}
          onChange={onSearchChange}
          placeholder="Search..."
          onSettings={onOpenSettings}
          settingsLabel="Messaging settings"
        />
        {onLensChange && (
          <div className="shrink-0 border-b border-primary/10 pb-1">
            {(['chat', 'calls'] as const).map(l => (
              <button
                key={l}
                onClick={() => onLensChange(l)}
                className={`w-full flex items-center gap-3 py-2.5 px-4 text-left transition-colors active:scale-95 ${
                  lens === l
                    ? 'bg-themeblue3/8 border-l-2 border-l-themeblue3'
                    : 'hover:bg-secondary/5'
                }`}
              >
                <span className="text-[10pt] font-medium text-primary truncate flex-1">{l === 'chat' ? 'Chat' : 'Calls'}</span>
                {lens === l && <Check size={14} className="text-themeblue2 shrink-0" />}
              </button>
            ))}
          </div>
        )}
        <div className="flex-1 min-h-0 overflow-y-auto">
          {renderPane()}
        </div>
      </DesktopRail>

      {isMobile ? (
        <MobileConversationSheet
          open={view !== 'messages' && !!(selectedGroupId ?? selectedPeerId)}
          faceId={selectedGroupId ?? selectedPeerId}
          onClose={() => onBack?.()}
        >
          {mainContent}
        </MobileConversationSheet>
      ) : (
        <div className="flex-1 min-w-0 h-full overflow-hidden">
          <animated.div
            className="h-full w-full"
            style={{ opacity: contentSpring.opacity }}
          >
            {mainContent}
          </animated.div>
        </div>
      )}

      <PaneStack
        isOpen={showNewMsg}
        onClose={() => { setShowNewMsg(false); picker.reset(); resetOutbound() }}
        initial={{ key: 'main' }}
        navRef={stackNavRef}
        screens={{
          ...picker.screens,

          outbound: {
            title: 'Email Contact',
            onBack: (nav) => { resetOutbound(); nav.pop() },
            headerActions: outEmail.trim().includes('@') && !outMil
              ? <PillButton icon={Send} iconSize={18} accent="success" label="Open" onClick={handleOpenOutbound} />
              : undefined,
            render: () => (
              <div className="px-1 py-1">
                <TextInput
                  label="Email"
                  value={outEmail}
                  onChange={(v) => { setOutEmail(v); if (outError) setOutError(null) }}
                  placeholder="name@example.com"
                  type="email"
                  inputMode="email"
                  hint={outMil ? MIL_UNSUPPORTED_MESSAGE : outError}
                />
              </div>
            ),
          },
        }}
      />

      <ProvisionalDeviceModal />
    </div>
  )
}))
