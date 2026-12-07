import { useRef, useCallback, useState, useMemo } from 'react'
import { Check, CheckCheck, X, Reply, Forward, Trash2, Clock, Play, Pause, CalendarPlus, ChevronRight, MoreHorizontal, ScanLine } from 'lucide-react'
import { GESTURE_THRESHOLDS } from '../../Utilities/GestureUtils'
import type { DecryptedSignalMessage } from '../../lib/signal/transportTypes'
import { ReactionChips, hasReactions, type ReactionCode } from '../Messages/ReactionGlyphs'
import { ThreadAffordance } from '../Messages/ThreadAffordance'
import { IntakeRequestCard } from '../Messages/IntakeRequestCard'
import { OncallCallCard } from '../Messages/OncallCallCard'
import { FileAttachmentBubble } from '../Messages/FileAttachmentBubble'
import { ImageLightbox } from '../Messages/ImageLightbox'
import { OutsideMessageCard } from '../Messages/OutsideMessageCard'
import { OutsideSessionCard } from '../Messages/OutsideSessionCard'
import { OutsideEntityCard } from '../Messages/OutsideEntityCard'
import type { LucideIcon } from 'lucide-react'
import { detectFirstDate } from '../../Utilities/dateDetect'
import { formatAudioDuration } from '../../Utilities/voiceUtils'
import { detectEncodedNote } from '../../Utilities/noteDecode'
import { calendarArgsForMessage } from '../../Utilities/messageCalendar'
import { useDecodeSharedNote } from '../../Hooks/useDecodeSharedNote'
import { useDecryptedAttachment } from '../../Hooks/useDecryptedAttachment'
import { useNavigationStore } from '../../stores/useNavigationStore'
import { useAuthStore } from '../../stores/useAuthStore'
import { resolveSwipeActions, type SwipeBinding, type SwipeAction } from '../../Utilities/swipeActions'
export type { SwipeAction }

const SWIPE_ICON: Record<Exclude<SwipeBinding, 'off'>, { icon: LucideIcon; danger?: boolean }> = {
  reply: { icon: Reply },
  forward: { icon: Forward },
  delete: { icon: Trash2, danger: true },
  menu: { icon: MoreHorizontal },
}

interface MessageBubbleProps {
  message: DecryptedSignalMessage
  isOwn: boolean
  avatar?: React.ReactNode
  onLongPress?: (message: DecryptedSignalMessage, x: number, y: number, rect?: DOMRect, cloneHtml?: string) => void
  onSwipeAction?: (message: DecryptedSignalMessage, action: SwipeAction) => void
  isEditing?: boolean
  editText?: string
  onEditTextChange?: (text: string) => void
  onSaveEdit?: () => void
  onCancelEdit?: () => void
  threadReplyCount?: number
  threadLastReplyAt?: string
  onOpenThread?: (rootMessageId: string) => void
  senderName?: string
  intakeActionable?: boolean
  conversationId?: string
  conversationIsGroup?: boolean
  conversationPeerName?: string | null
  highlighted?: boolean
  onReact?: (message: DecryptedSignalMessage, emoji: ReactionCode) => void
  myUserId?: string
  onSendInApp?: (file: File, label: string) => void
}

function formatTime(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

const SWIPE_THRESHOLD = 80
const SWIPE_MAX = 120
const TRUNCATE_THRESHOLD = 280

export function MessageBubble({
  message,
  isOwn,
  avatar,
  onLongPress,
  onSwipeAction,
  isEditing,
  editText,
  onEditTextChange,
  onSaveEdit,
  onCancelEdit,
  threadReplyCount,
  threadLastReplyAt,
  onOpenThread,
  senderName,
  intakeActionable = true,
  conversationId,
  conversationIsGroup = false,
  conversationPeerName,
  highlighted = false,
  onReact,
  myUserId,
  onSendInApp,
}: MessageBubbleProps) {
  const touchRef = useRef<{
    startX: number
    startY: number
    swiping: boolean
    dirDecided: boolean
  } | null>(null)
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const longPressFiredRef = useRef(false)
  const rowRef = useRef<HTMLDivElement>(null)
  const snapRef = useRef<{ rect?: DOMRect; html?: string }>({})
  const leftIconRef = useRef<HTMLDivElement>(null)
  const rightIconRef = useRef<HTMLDivElement>(null)
  const [showFullImage, setShowFullImage] = useState(false)
  const decodeSharedNote = useDecodeSharedNote()
  const [tapped, setTapped] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const audioRef = useRef<HTMLAudioElement>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [playProgress, setPlayProgress] = useState(0)

  const requestNewCalendarEvent = useNavigationStore(s => s.requestNewCalendarEvent)
  const isDevRole = useAuthStore(s => s.isDevRole)

  const sharedObject = (() => {
    const c = message.content
    if (c?.type === 'shared_ref') {
      const typeLabel = c.refKind === 'calendar-event' ? 'Event' : c.refKind === 'property-item' ? 'Property' : 'Map'
      return { typeLabel, name: c.label, detail: c.subLabel ?? null }
    }
    if (c?.type === 'shared_bundle') {
      const typeLabel = c.bundleKind === 'note-blocks' ? 'Template'
        : c.bundleKind === 'calendar-event' ? 'Event'
        : c.bundleKind === 'property-item' ? 'Property'
        : 'Map'
      return { typeLabel, name: c.label, detail: c.subLabel ?? null }
    }
    return null
  })()

  const detectedDate = useMemo(() => {
    if (!isDevRole) return null
    if (message.content && message.content.type !== 'text') return null
    return detectFirstDate(message.plaintext ?? '')
  }, [isDevRole, message.content, message.plaintext])

  const handleAddToCalendar = useCallback((e: React.MouseEvent) => {
    e.stopPropagation()
    if (!detectedDate) return
    requestNewCalendarEvent(
      ...calendarArgsForMessage(message.plaintext ?? '', detectedDate, {
        conversationId,
        conversationIsGroup,
        conversationPeerName,
        messageId: message.id,
      }),
    )
  }, [detectedDate, message.plaintext, message.id, requestNewCalendarEvent, conversationId, conversationIsGroup, conversationPeerName])

  const decodedNote = useMemo(() => {
    if (message.content && message.content.type !== 'text') return null
    return detectEncodedNote(message.plaintext ?? '')
  }, [message.content, message.plaintext])

  const handleDecode = useCallback((e: React.MouseEvent) => {
    e.stopPropagation()
    if (decodedNote) decodeSharedNote(decodedNote.token)
  }, [decodedNote, decodeSharedNote])

  const affordances: { key: string; icon: LucideIcon; title: string; onClick: (e: React.MouseEvent) => void }[] = []
  if (detectedDate && !isEditing) {
    affordances.push({ key: 'calendar', icon: CalendarPlus, title: `Add to calendar — ${detectedDate.date.toLocaleDateString()}`, onClick: handleAddToCalendar })
  }
  if (decodedNote && !isEditing) {
    affordances.push({ key: 'decode', icon: ScanLine, title: 'Decode note', onClick: handleDecode })
  }

  const renderAffordances = (side: 'left' | 'right') =>
    affordances.length > 0 ? (
      <div className={`shrink-0 self-center flex items-center gap-1 ${side === 'left' ? 'mr-1.5' : 'ml-1.5'}`}>
        {affordances.map(a => {
          const Icon = a.icon
          return (
            <button
              key={a.key}
              onClick={a.onClick}
              title={a.title}
              aria-label={a.title}
              className="w-7 h-7 rounded-full bg-themeblue3 text-white shadow-sm
                         flex items-center justify-center active:scale-95 transition-all"
            >
              <Icon size={14} />
            </button>
          )
        })}
      </div>
    ) : null

  const swipeEnabled = !isEditing

  const swipePrefs = useAuthStore(s => s.profile?.swipeActions)
  const resolved = resolveSwipeActions(swipePrefs)
  const gate = (b: SwipeBinding): SwipeBinding => (b === 'delete' && !isOwn ? 'off' : b)
  const ltrBinding = gate(resolved.ltr)
  const rtlBinding = gate(resolved.rtl)
  const ltrEnabled = swipeEnabled && ltrBinding !== 'off'
  const rtlEnabled = swipeEnabled && rtlBinding !== 'off'

  if (message.messageType === 'request-accepted') return null

  if (message.content?.type === 'intake_request') {
    return (
      <IntakeRequestCard
        message={message}
        content={message.content}
        isOwn={isOwn}
        avatar={avatar}
        senderName={senderName}
        actionable={intakeActionable}
      />
    )
  }

  if (message.content?.type === 'oncall_call') {
    return (
      <OncallCallCard
        content={message.content}
        createdAt={message.createdAt}
        onLongPress={(x, y, rect, html) => onLongPress?.(message, x, y, rect, html)}
        messageId={message.id}
      />
    )
  }

  if (message.content?.type === 'outside_message') {
    return (
      <OutsideMessageCard
        content={message.content}
        createdAt={message.createdAt}
        onLongPress={(x, y, rect, html) => onLongPress?.(message, x, y, rect, html)}
        messageId={message.id}
      />
    )
  }

  if (message.content?.type === 'outside_session') {
    return (
      <OutsideSessionCard
        content={message.content}
        createdAt={message.createdAt}
        onLongPress={(x, y, rect, html) => onLongPress?.(message, x, y, rect, html)}
        messageId={message.id}
      />
    )
  }
  if (message.content?.type === 'outside_session_update') return null

  if (message.content?.type === 'outside_entity') {
    return (
      <OutsideEntityCard
        content={message.content}
        onLongPress={(x, y, rect, html) => onLongPress?.(message, x, y, rect, html)}
        messageId={message.id}
      />
    )
  }


  const imageContent = message.content?.type === 'image' ? message.content : null
  const isImage = !!imageContent
  const voiceContent = message.content?.type === 'voice' ? message.content : null
  const isVoice = !!voiceContent
  const fileContent = message.content?.type === 'file' ? message.content : null

  const { url: fullImageUrl, blob: fullImageBlob, loading: imageLoading, gone: imageGone, failed: imageFailed, retry: retryImage } = useDecryptedAttachment(
    imageContent?.path,
    imageContent?.key,
    imageContent?.store,
  )
  const { url: audioUrl, loading: audioLoading, gone: audioGone, failed: audioFailed, retry: retryAudio } = useDecryptedAttachment(
    voiceContent?.path,
    voiceContent?.key,
    voiceContent?.store,
  )


  const snapTo = useCallback((x: number) => {
    const el = rowRef.current
    if (!el) return
    el.style.transition = 'transform 200ms ease-out'
    el.style.transform = `translateX(${x}px)`
  }, [])

  const updateIcons = useCallback((dx: number) => {
    if (leftIconRef.current) {
      const progress = Math.min(1, Math.max(0, dx) / SWIPE_THRESHOLD)
      leftIconRef.current.style.opacity = String(progress)
      leftIconRef.current.style.transform = `translateY(-50%) scale(${progress})`
    }
    if (rightIconRef.current) {
      const progress = Math.min(1, Math.max(0, -dx) / SWIPE_THRESHOLD)
      rightIconRef.current.style.opacity = String(progress)
      rightIconRef.current.style.transform = `translateY(-50%) scale(${progress})`
    }
  }, [])

  const resetIcons = useCallback(() => {
    const reset = (ref: React.RefObject<HTMLDivElement | null>) => {
      if (!ref.current) return
      ref.current.style.transition = 'opacity 200ms ease-out, transform 200ms ease-out'
      ref.current.style.opacity = '0'
      ref.current.style.transform = 'translateY(-50%) scale(0)'
      setTimeout(() => { if (ref.current) ref.current.style.transition = 'none' }, 200)
    }
    reset(leftIconRef)
    reset(rightIconRef)
  }, [])

  const captureBubble = useCallback((): { rect?: DOMRect; html?: string } => {
    const el = rowRef.current
    if (!el) return {}
    return {
      rect: el.getBoundingClientRect(),
      html: el.outerHTML.replace('scale-[0.92] brightness-90', ''),
    }
  }, [])

  const handleOpenMenu = useCallback((e: React.MouseEvent) => {
    e.stopPropagation()
    if (longPressFiredRef.current) return
    const snap = captureBubble()
    const r = snap.rect ?? (e.currentTarget as HTMLElement).getBoundingClientRect()
    onLongPress?.(message, r.left + r.width / 2, r.top + r.height / 2, snap.rect, snap.html)
  }, [message, onLongPress, captureBubble])

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    const t = e.touches[0]

    if (t.clientX < GESTURE_THRESHOLDS.EDGE_ZONE) return

    const snap = captureBubble()
    snapRef.current = snap
    touchRef.current = { startX: t.clientX, startY: t.clientY, swiping: false, dirDecided: false }
    longPressFiredRef.current = false
    setTapped(true)

    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current)
    longPressTimerRef.current = setTimeout(() => {
      longPressFiredRef.current = true
      setTapped(false)
      onLongPress?.(message, t.clientX, t.clientY, snap.rect, snap.html)
    }, 500)
  }, [message, onLongPress, captureBubble])

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    const state = touchRef.current
    if (!state) return
    const t = e.touches[0]
    const dx = t.clientX - state.startX
    const dy = t.clientY - state.startY

    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current)
        longPressTimerRef.current = null
      }
    }

    if (!state.dirDecided) {
      if (Math.abs(dx) < GESTURE_THRESHOLDS.DIRECTION_LOCK && Math.abs(dy) < GESTURE_THRESHOLDS.DIRECTION_LOCK) return
      state.dirDecided = true
      if (Math.abs(dy) > Math.abs(dx)) { touchRef.current = null; return }
      if (!swipeEnabled) { touchRef.current = null; return }
      state.swiping = true
    }
    if (!state.swiping) return

    let offset: number
    if (dx > 0) {
      offset = ltrEnabled ? Math.min(SWIPE_MAX, dx) : Math.min(12, dx * 0.1)
    } else {
      offset = rtlEnabled ? Math.max(-SWIPE_MAX, dx) : Math.max(-12, dx * 0.1)
    }

    const el = rowRef.current
    if (el) {
      el.style.transition = 'none'
      el.style.transform = `translateX(${offset}px)`
    }
    updateIcons(offset)
  }, [swipeEnabled, ltrEnabled, rtlEnabled, updateIcons])

  const fireSwipe = useCallback((binding: SwipeBinding) => {
    if (binding === 'off') return
    if (binding === 'menu') {
      const { rect, html } = snapRef.current
      const cx = rect ? rect.left + rect.width / 2 : 0
      const cy = rect ? rect.top + rect.height / 2 : 0
      onLongPress?.(message, cx, cy, rect, html)
      return
    }
    onSwipeAction?.(message, binding)
  }, [message, onLongPress, onSwipeAction])

  const handleTouchEnd = useCallback((e: React.TouchEvent) => {
    setTapped(false)
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }

    if (longPressFiredRef.current) { touchRef.current = null; return }

    const state = touchRef.current
    if (!state || !state.swiping) { touchRef.current = null; return }
    touchRef.current = null

    const dx = e.changedTouches[0].clientX - state.startX

    if (dx > SWIPE_THRESHOLD && ltrEnabled) fireSwipe(ltrBinding)
    else if (dx < -SWIPE_THRESHOLD && rtlEnabled) fireSwipe(rtlBinding)

    snapTo(0)
    resetIcons()
  }, [snapTo, resetIcons, fireSwipe, ltrEnabled, rtlEnabled, ltrBinding, rtlBinding])

  const handleTouchCancel = useCallback(() => {
    setTapped(false)
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }
    touchRef.current = null
    snapTo(0)
    resetIcons()
  }, [snapTo, resetIcons])

  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    const snap = captureBubble()
    onLongPress?.(message, e.clientX, e.clientY, snap.rect, snap.html)
  }, [message, onLongPress, captureBubble])

  const handleEllipsesClick = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const snap = captureBubble()
    const r = snap.rect ?? (e.currentTarget as HTMLElement).getBoundingClientRect()
    onLongPress?.(message, r.left + r.width / 2, r.top + r.height / 2, snap.rect, snap.html)
  }, [message, onLongPress, captureBubble])

  const handleImageTap = useCallback((e: React.MouseEvent) => {
    e.stopPropagation()
    if (longPressFiredRef.current) return
    if (fullImageUrl) { setShowFullImage(true); return }
    if (imageFailed) retryImage()
  }, [fullImageUrl, imageFailed, retryImage])


  const renderContent = () => {
    if (sharedObject) {
      return (
        <button
          onClick={handleOpenMenu}
          className="w-full flex items-center gap-2.5 text-left min-w-[170px] max-w-[240px]"
        >
          <div className="min-w-0 flex-1">
            <p className={`text-[8pt] font-semibold uppercase tracking-wider ${isOwn ? 'text-white/55' : 'text-themeblue3'}`}>
              {sharedObject.typeLabel}
            </p>
            <p className={`text-sm font-medium truncate ${isOwn ? 'text-white' : 'text-primary'}`}>
              {sharedObject.name}
            </p>
            {sharedObject.detail && (
              <p className={`text-[9pt] truncate ${isOwn ? 'text-white/70' : 'text-tertiary'}`}>
                {sharedObject.detail}
              </p>
            )}
          </div>
          <ChevronRight size={16} className={`shrink-0 self-center ${isOwn ? 'text-white/60' : 'text-tertiary'}`} />
        </button>
      )
    }

    if (isEditing && !isImage) {
      return (
        <div className="flex flex-col gap-1.5">
          <input
            type="text"
            value={editText ?? ''}
            onChange={e => onEditTextChange?.(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') onSaveEdit?.()
              if (e.key === 'Escape') onCancelEdit?.()
            }}
            onClick={e => e.stopPropagation()}
            autoFocus
            className="w-full bg-white/20 rounded-lg px-2 py-1 text-sm outline-none
                       placeholder:text-white/40"
          />
          <div className="flex items-center gap-1.5 justify-end">
            <button
              onClick={e => { e.stopPropagation(); onCancelEdit?.() }}
              className="p-1 rounded-full hover:bg-white/20 transition-colors"
            >
              <X size={14} />
            </button>
            <button
              onClick={e => { e.stopPropagation(); onSaveEdit?.() }}
              className="p-1 rounded-full hover:bg-white/20 transition-colors"
            >
              <Check size={14} />
            </button>
          </div>
        </div>
      )
    }

    if (isImage && imageContent) {
      const maxW = 180
      const scale = Math.min(1, maxW / imageContent.width)
      const displayW = Math.round(imageContent.width * scale)
      const displayH = Math.round(imageContent.height * scale)

      return (
        <div
          className="relative overflow-hidden rounded-xl cursor-pointer"
          style={{ width: displayW, height: displayH }}
          onClick={handleImageTap}
        >
          {imageContent.thumbnail && !fullImageUrl && (
            <img
              src={imageContent.thumbnail}
              alt=""
              className="absolute inset-0 w-full h-full object-cover blur-sm"
            />
          )}

          {fullImageUrl ? (
            <img
              src={fullImageUrl}
              alt=""
              className="w-full h-full object-cover"
            />
          ) : imageLoading ? (
            <div className="absolute inset-0 flex items-center justify-center bg-black/10">
              <svg className="w-5 h-5 animate-spin text-white/70" style={{ animationDuration: '2s' }} viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
                <g transform="translate(20,20)">
                  <rect x="-3" y="-11" width="6" height="22" rx="1.5" fill="currentColor" />
                  <rect x="-3" y="-11" width="6" height="22" rx="1.5" fill="currentColor" transform="rotate(60)" />
                  <rect x="-3" y="-11" width="6" height="22" rx="1.5" fill="currentColor" transform="rotate(120)" />
                </g>
              </svg>
            </div>
          ) : imageGone ? (
            <div className="absolute inset-0 flex items-center justify-center bg-black/30">
              <span className="text-[9pt] text-white">No longer available</span>
            </div>
          ) : imageFailed ? (
            <div className="absolute inset-0 flex items-center justify-center bg-black/30 px-2">
              <span className="text-[9pt] text-white text-center">Couldn’t load. Tap to retry.</span>
            </div>
          ) : null}
        </div>
      )
    }

    if (fileContent) {
      return (
        <div onClickCapture={e => { if (longPressFiredRef.current) { e.stopPropagation(); e.preventDefault() } }}>
          <FileAttachmentBubble content={fileContent} isOwn={isOwn} />
        </div>
      )
    }

    if (isVoice && voiceContent && audioGone) {
      return (
        <span className={`text-[10pt] italic ${isOwn ? 'text-white/70' : 'text-tertiary'}`}>
          Voice message no longer available
        </span>
      )
    }

    if (isVoice && voiceContent) {
      const waveform = voiceContent.waveform ?? []
      const totalBars = waveform.length || 48

      const handlePlayPause = (e: React.MouseEvent) => {
        e.stopPropagation()
        if (audioFailed) { retryAudio(); return }
        const audio = audioRef.current
        if (!audio) return
        if (isPlaying) {
          audio.pause()
        } else {
          audio.play()
        }
      }

      return (
        <div className="flex items-center gap-2.5 min-w-[200px]" onClick={e => e.stopPropagation()}>
          {audioUrl && (
            <audio
              ref={audioRef}
              src={audioUrl}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onEnded={() => { setIsPlaying(false); setPlayProgress(0) }}
              onTimeUpdate={() => {
                const audio = audioRef.current
                if (audio && audio.duration) {
                  setPlayProgress(audio.currentTime / audio.duration)
                }
              }}
            />
          )}

          <button
            onClick={handlePlayPause}
            disabled={!audioUrl && !audioFailed}
            className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 active:scale-95 transition-all
                       ${isOwn ? 'bg-white/20' : 'bg-themeblue2/10'}
                       ${!audioUrl ? 'opacity-40' : ''}`}
          >
            {audioLoading ? (
              <div className={`w-3.5 h-3.5 rounded-full border-2 border-t-transparent animate-spin
                             ${isOwn ? 'border-white/60' : 'border-themeblue2/60'}`} />
            ) : isPlaying ? (
              <Pause size={14} className={isOwn ? 'text-white' : 'text-themeblue2'} />
            ) : (
              <Play size={14} className={`${isOwn ? 'text-white' : 'text-themeblue2'} ml-0.5`} />
            )}
          </button>

          <div className="flex-1 flex items-center gap-px h-6">
            {waveform.map((amp, i) => {
              const filled = i / totalBars < playProgress
              return (
                <div
                  key={i}
                  className={`flex-1 rounded-full transition-colors duration-150
                             ${filled
                               ? (isOwn ? 'bg-white' : 'bg-themeblue2')
                               : (isOwn ? 'bg-white/30' : 'bg-primary/15')
                             }`}
                  style={{ height: `${Math.max(12, amp * 100)}%` }}
                />
              )
            })}
          </div>

          <span className={`text-[9pt] tabular-nums shrink-0 ${isOwn ? 'text-white/70' : 'text-tertiary'}`}>
            {audioFailed ? 'Retry' : formatAudioDuration(isPlaying && audioRef.current ? audioRef.current.currentTime : voiceContent.duration)}
          </span>
        </div>
      )
    }

    const fullText = message.plaintext ?? ''
    const shouldTruncate = fullText.length > TRUNCATE_THRESHOLD
    const displayText = !expanded && shouldTruncate
      ? fullText.slice(0, TRUNCATE_THRESHOLD).trimEnd() + '…'
      : fullText
    return (
      <>
        <p className="text-sm whitespace-pre-wrap break-words">{displayText}</p>
        {shouldTruncate && (
          <button
            onClick={e => { e.stopPropagation(); setExpanded(v => !v) }}
            className={`text-[9pt] font-semibold mt-1 ${isOwn ? 'text-white/85 hover:text-white' : 'text-themeblue2 hover:text-themeblue3'} transition-colors`}
          >
            {expanded ? 'Show less' : 'Show more'}
          </button>
        )}
      </>
    )
  }

  return (
    <>
      <div className={`group flex ${isOwn ? 'justify-end' : 'justify-start'} items-center px-1 ${onReact && hasReactions(message.reactions) ? 'mt-4 mb-1.5' : 'mb-1.5'}`}>
        {isOwn && onLongPress && (
          <button
            onClick={handleEllipsesClick}
            aria-label="Message actions"
            className="hidden md:flex shrink-0 mr-1.5 w-7 h-7 rounded-full hover:bg-primary/10
                       items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
          >
            <MoreHorizontal size={14} className="text-tertiary" />
          </button>
        )}

        {isOwn && renderAffordances('left')}

        <div
          className="relative max-w-[65%]"
          style={{ touchAction: 'pan-y' }}
        >
          {ltrEnabled && (() => {
            const meta = SWIPE_ICON[ltrBinding]
            const Icon = meta.icon
            return (
              <div
                ref={leftIconRef}
                className={`absolute left-0 top-1/2 z-0 w-7 h-7 rounded-full flex items-center justify-center md:hidden pointer-events-none ${meta.danger ? 'bg-themeredred/15' : 'bg-themeblue2/15'}`}
                style={{ opacity: 0, transform: 'translateY(-50%) scale(0)', transition: 'none' }}
              >
                <Icon size={14} className={meta.danger ? 'text-themeredred' : 'text-themeblue2'} />
              </div>
            )
          })()}
          {rtlEnabled && (() => {
            const meta = SWIPE_ICON[rtlBinding]
            const Icon = meta.icon
            return (
              <div
                ref={rightIconRef}
                className={`absolute right-0 top-1/2 z-0 w-7 h-7 rounded-full flex items-center justify-center md:hidden pointer-events-none ${meta.danger ? 'bg-themeredred/15' : 'bg-themeblue2/15'}`}
                style={{ opacity: 0, transform: 'translateY(-50%) scale(0)', transition: 'none' }}
              >
                <Icon size={14} className={meta.danger ? 'text-themeredred' : 'text-themeblue2'} />
              </div>
            )
          })()}

          <div
            ref={rowRef}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={handleTouchCancel}
            onContextMenu={handleContextMenu}
            className="relative z-[1] select-none"
          >
            <div
              className={`relative rounded-2xl ${isImage && !isVoice ? 'p-1.5' : 'px-3.5 py-2'}
                         ${isOwn ? 'bg-themeblue3 text-white rounded-br-md' : 'bg-themewhite2 text-primary rounded-bl-md'}
                         ${highlighted ? 'ring-2 ring-themeblue3/60 ring-offset-1' : ''}
                         ${tapped ? 'scale-[0.92] brightness-90' : ''} transition-all duration-150 ease-out`}
            >
              {!isOwn && senderName && (
                <div className={`flex items-center gap-1.5 ${isImage && !isVoice ? 'px-1 pt-1' : ''} pb-1.5 mb-1.5 border-b border-current/10`}>
                  {avatar && <div className="shrink-0">{avatar}</div>}
                  <span className="text-[9pt] font-semibold text-themeblue2 truncate">{senderName}</span>
                </div>
              )}
              {renderContent()}
              <div className={`flex items-center gap-1 mt-0.5 ${isImage && !isVoice ? 'px-1.5' : ''} ${isOwn ? 'text-white/60' : 'text-tertiary'}`}>
                <p className="text-[9pt]">{formatTime(message.createdAt)}</p>
                {isOwn && message.messageType === 'request' && (
                  <span className="text-[9pt] italic">Pending</span>
                )}
                {isOwn && message.messageType !== 'request' && message.status === 'sending' && (
                  <Clock size={10} className="opacity-60" />
                )}
                {isOwn && message.messageType !== 'request' && message.status === 'delivered' && (
                  <span className="flex items-center gap-0.5">
                    <CheckCheck size={10} className="opacity-60" />
                    {message.groupId && (message.deliveredTo?.length ?? 0) > 0 && (
                      <span className="text-[8pt] leading-none opacity-60">{message.deliveredTo!.length}</span>
                    )}
                  </span>
                )}
                {isOwn && message.messageType !== 'request' && message.status !== 'sending' && message.status !== 'delivered' && (
                  <Check size={10} className="opacity-60" />
                )}
              </div>

              {onReact && (
                <ReactionChips
                  reactions={message.reactions}
                  myUserId={myUserId}
                  onToggle={code => onReact(message, code)}
                />
              )}
            </div>

            <ThreadAffordance
              count={threadReplyCount ?? 0}
              lastReplyAt={threadLastReplyAt}
              isOwn={isOwn}
              onOpen={() => onOpenThread?.(message.originId ?? message.id)}
            />
          </div>
        </div>

        {!isOwn && renderAffordances('right')}

        {!isOwn && onLongPress && (
          <button
            onClick={handleEllipsesClick}
            aria-label="Message actions"
            className="hidden md:flex shrink-0 ml-1.5 w-7 h-7 rounded-full hover:bg-primary/10
                       items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
          >
            <MoreHorizontal size={14} className="text-tertiary" />
          </button>
        )}
      </div>

      {showFullImage && fullImageUrl && (
        <ImageLightbox
          url={fullImageUrl}
          blob={fullImageBlob}
          onClose={() => setShowFullImage(false)}
          onSendInApp={onSendInApp}
        />
      )}

    </>
  )
}
