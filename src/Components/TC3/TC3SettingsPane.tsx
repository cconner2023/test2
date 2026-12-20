import { memo, useEffect, useRef } from 'react'
import { ArrowUp, Check, Mic, RotateCcw, Square, X } from 'lucide-react'
import { PaneSurface } from '@/Components/primitives/PaneCard'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { ListItemRow } from '@/Components/primitives/ListItemRow'
import { HEADER_INSET } from '@/Components/primitives/rowDensity'
import { FieldCell } from '@/Components/primitives/FieldCell'
import { FillBar } from '@/Components/primitives/FillBar'
import { SelectedCheck } from '@/Components/primitives/SelectedCheck'
import { useDictation } from '../../lib/dictation/useDictation'
import type { Proposal } from '../../lib/dictation/types'

const STATUS_TEXT: Record<string, string> = {
  idle: 'Tap the mic to record, or type a report and send it.',
  recording: 'Listening. Tap stop when done.',
  transcribing: 'Transcribing on device',
  extracting: 'Reading the report',
  review: 'Check each item, then add it to the card.',
}

const mb = (n: number) => `${Math.round(n / 1048576)} MB`

function ProposalRow({ p, on, onToggle }: { p: Proposal; on: boolean; onToggle: () => void }) {
  const selected = on && p.placeable
  return (
    <ListItemRow
      onClick={p.placeable ? onToggle : undefined}
      className={`${HEADER_INSET} py-2.5 transition-colors ${p.placeable ? 'active:bg-black/[0.06]' : 'cursor-default'} ${selected ? 'bg-themeblue3/8' : ''}`}
      center={<p className="text-[10pt] text-secondary truncate">{[p.label, p.detail].filter(Boolean).join(' · ')}</p>}
      right={selected ? <SelectedCheck /> : <div className="w-3.5 h-3.5 shrink-0" />}
    />
  )
}

export const TC3SettingsPane = memo(function TC3SettingsPane({ isOpen, onClose, title = 'TC3 settings' }: { isOpen: boolean; onClose: () => void; title?: string }) {
  const d = useDictation()
  const busy = d.status === 'transcribing' || d.status === 'extracting'
  const recording = d.status === 'recording'
  const selected = d.proposals.filter((p) => d.checked.has(p.id) && p.placeable).length
  const hasContent = d.proposals.length > 0 || !!d.transcript
  const canSend = !!d.transcript.trim()
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [d.transcript])

  const send = () => {
    if (canSend) void d.extract(d.transcript)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      send()
    }
  }

  const handleClose = () => {
    if (recording) d.cancel()
    d.reset()
    onClose()
  }

  const handleApply = () => {
    d.apply()
    d.reset()
    onClose()
  }

  return (
    <PaneSurface
      isOpen={isOpen}
      onClose={handleClose}
      title={title}
      width={420}
      maxHeight={90}
      desktopZIndex={60}
      leading={hasContent ? (
        <HeaderPill>
          <PillButton icon={RotateCcw} iconSize={18} onClick={d.reset} label="Clear" />
        </HeaderPill>
      ) : undefined}
      actions={selected > 0 ? (
        <PillButton icon={Check} iconSize={18} accent="success" onClick={handleApply} label={`Add ${selected} to card`} />
      ) : undefined}
      loading={busy && !d.load}
    >
      <div className="px-3 pt-1">
        <div className="flex items-end gap-2">
          <div className="chat-input-bar relative flex flex-1 items-center rounded-[22px] border border-themeblue3/20 shadow-xs bg-themewhite
              focus-within:border-themeblue1/40 focus-within:bg-themewhite2 transition-all duration-300">
            <textarea
              ref={inputRef}
              rows={1}
              value={d.transcript}
              onChange={(e) => d.setTranscript(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={recording ? STATUS_TEXT.recording : 'Type or record what you did'}
              disabled={busy || recording}
              className="w-full bg-transparent outline-none text-[12pt] text-tertiary px-3.5 py-2.5
                  rounded-[22px] min-w-0 placeholder:text-tertiary resize-none leading-snug max-h-40"
            />
          </div>
          {recording && (
            <button
              type="button"
              onClick={d.cancel}
              aria-label="Cancel"
              className="w-10 h-10 rounded-full bg-themewhite2/90 dark:bg-themewhite3/90 flex items-center justify-center active:scale-95 transition-all shrink-0"
            >
              <X size={18} className="text-tertiary" />
            </button>
          )}
          {recording ? (
            <button
              type="button"
              onClick={() => d.stop()}
              aria-label="Stop dictation"
              className="animate-spring-in w-10 h-10 rounded-full bg-themeredred flex items-center justify-center active:scale-95 transition-all shrink-0"
            >
              <Square size={16} className="text-white" />
            </button>
          ) : canSend ? (
            <button
              type="button"
              onClick={send}
              aria-label="Extract"
              className="animate-spring-in w-10 h-10 rounded-full bg-themeblue3 flex items-center justify-center active:scale-95 transition-all shrink-0"
            >
              <ArrowUp size={18} className="text-white" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => d.start()}
              aria-label="Start dictation"
              className="w-10 h-10 rounded-full bg-themewhite2/90 dark:bg-themewhite3/90 flex items-center justify-center active:scale-95 transition-all shrink-0"
            >
              <Mic size={18} className="text-tertiary" />
            </button>
          )}
        </div>
        <p className="text-[9pt] text-tertiary px-3.5 pt-1.5 mb-5">{STATUS_TEXT[d.status]}</p>
        {d.load && (
          <div className="mb-5">
            <FieldCell label="Speech model">
              <FillBar
                percent={Math.round((d.load.loaded / Math.max(1, d.load.total)) * 100)}
                value={`${mb(d.load.loaded)} / ${mb(d.load.total)}`}
                threshold={0}
              />
            </FieldCell>
          </div>
        )}
      </div>
      {d.proposals.length > 0 && (
        <div className="mb-5">
          {d.proposals.map((p) => (
            <ProposalRow key={p.id} p={p} on={d.checked.has(p.id)} onToggle={() => d.toggle(p.id)} />
          ))}
        </div>
      )}
    </PaneSurface>
  )
})
