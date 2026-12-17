import { useEffect, useState } from 'react'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { TimerLine } from '@/Components/primitives/TimerLine'
import { useAuthStore } from '../stores/useAuthStore'
import { useCalendarStore } from '../stores/useCalendarStore'

const RUN_MS = 8000
const RUN_TO = 90
const FINISH_MS = 300
const ROW_H = 40
const CARD_W = 216

const useSyncDone = () => {
  const signedIn = useAuthStore(s => !!s.user)
  const replayed = useCalendarStore(s => s.vaultReplayDone)
  return replayed || !signedIn
}

function SyncRow({ label }: { label: string }) {
  const done = useSyncDone()
  return (
    <div role="status" className="relative flex items-center px-4" style={{ height: ROW_H }}>
      <span className="text-[10pt] text-primary truncate flex-1">{label}</span>
      <TimerLine
        ms={done ? FINISH_MS : RUN_MS}
        to={done ? 100 : RUN_TO}
        easing="ease-out"
        bar="bg-themeblue3"
      />
    </div>
  )
}

export function useSyncNotice(isVisible: boolean) {
  const done = useSyncDone()
  const [showing, setShowing] = useState(!done)
  useEffect(() => {
    if (!done) { setShowing(true); return }
    const t = setTimeout(() => setShowing(false), FINISH_MS)
    return () => clearTimeout(t)
  }, [done])
  return { isOpen: isVisible && showing, onClose: () => setShowing(false) }
}

interface SyncNoticeProps {
  isOpen: boolean
  onClose: () => void
  label: string
}

export function SyncNotice({ isOpen, onClose, label }: SyncNoticeProps) {
  return (
    <AnchoredMenu
      isOpen={isOpen}
      items={[]}
      rootContent={{ height: ROW_H, width: CARD_W, node: <SyncRow label={label} /> }}
      onClose={onClose}
      layout="list"
      centered
      modal={false}
    />
  )
}
