import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { PaneStack } from '@/Components/primitives/PaneStack'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { TextArea } from '@/Components/primitives/FormInputs'
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import { INSET } from '@/Components/primitives/rowDensity'
import { fail, succeed } from '../../lib/result'
import { useRunAction } from '../../Hooks/useRunAction'

interface SystemMessageComposePopoverProps {
  isOpen: boolean
  title: string
  onClose: () => void
  onSend: (text: string) => Promise<boolean>
}

export function SystemMessageComposePopover({ isOpen, title, onClose, onSend }: SystemMessageComposePopoverProps) {
  const [text, setText] = useState('')
  const { busy, error, setError, run } = useRunAction()

  useEffect(() => {
    if (isOpen) return
    setText('')
    setError(null)
  }, [isOpen, setError])

  const trimmed = text.trim()

  const send = async () => {
    const sent = await run(async () => (await onSend(trimmed) ? succeed() : fail('The message was not sent. Try again.')))
    if (sent) onClose()
  }

  return (
    <PaneStack
      isOpen={isOpen}
      onClose={onClose}
      initial={{ key: 'compose' }}
      width={360}
      loading={busy}
      screens={{
        compose: {
          title,
          flush: true,
          headerActions: trimmed && !busy ? (
            <PillButton icon={Check} label="Send" accent="success" onClick={() => void send()} />
          ) : undefined,
          render: () => (
            <>
              <TextArea value={text} onChange={setText} placeholder="Type a system message…" maxLength={500} autoGrow />
              {error && <div className={`${INSET} py-3`}><ErrorDisplay message={error} /></div>}
            </>
          ),
        },
      }}
    />
  )
}
