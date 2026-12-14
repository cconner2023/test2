import { SkeletonRows } from '@/Components/primitives/Skeleton'
import { useState, useCallback, useEffect } from 'react'
import { Radio, ChevronRight, RefreshCw } from 'lucide-react'
import { PaneStack } from '@/Components/primitives/PaneStack'
import type { StackScreen } from '@/Components/stackNav'
import { SettingsRow } from './SettingsToggleRow'
import { ToggleSwitch } from './ToggleSwitch'
import { useClinicMedics } from '../../Hooks/useClinicMedics'
import {
  getLineOncallRoster,
  toggleOncallPresence,
  type LineOncallRoster,
} from '../../lib/oncallService'

interface Props {
  credentialId: string
  label: string
  memberCount: number
  oncallCount: number
  divided?: boolean
  indent?: boolean
  onChanged?: () => void
}

export function LineOncallRow({
  credentialId, label, memberCount, oncallCount, divided, indent, onChanged,
}: Props) {
  const { medics } = useClinicMedics()

  const [isOpen, setIsOpen] = useState(false)
  const [roster, setRoster] = useState<LineOncallRoster | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const shownOn = roster ? roster.oncallIds.length : oncallCount
  const shownTotal = roster ? roster.memberIds.length : memberCount

  const load = useCallback(async () => {
    const res = await getLineOncallRoster(credentialId)
    if (res.ok) { setRoster(res.data); setError(null) }
    else setError(res.error)
  }, [credentialId])

  useEffect(() => { setRoster(null) }, [credentialId])

  const open = useCallback(() => {
    setError(null)
    setIsOpen(true)
    void load()
  }, [load])

  const toggleMember = useCallback(async (memberId: string) => {
    if (!roster || pending) return
    const isOn = roster.oncallIds.includes(memberId)
    setPending(memberId)
    setRoster((prev) => prev && ({
      ...prev,
      oncallIds: isOn
        ? prev.oncallIds.filter((id) => id !== memberId)
        : [...prev.oncallIds, memberId],
    }))
    const res = await toggleOncallPresence(roster.clinicId, memberId, !isOn)
    if (!res.ok) await load()
    else onChanged?.()
    setPending(null)
  }, [roster, pending, load, onChanged])

  const rosterScreens: Record<string, StackScreen> = {
    roster: {
      title: label,
      render: () => (
        <div className="py-2">
          {error && <p className="text-[10pt] text-themeredred px-1 pb-2">{error}</p>}

          {roster == null && !error && (
            <SkeletonRows count={3} variant="text" divided={false} className="-mx-3" />
          )}

          {roster != null && roster.memberIds.length === 0 && (
            <p className="text-[10pt] text-tertiary py-4 text-center">
              This line addresses no one — edit its routing first.
            </p>
          )}

          {roster?.memberIds.map((id) => {
            const member = medics.find((m) => m.id === id)
            const isOn = roster.oncallIds.includes(id)
            return (
              <div key={id} className="flex items-center gap-3 py-2 px-2">
                <div className="flex-1 min-w-0">
                  <p className="text-[10pt] font-medium truncate text-primary">
                    {member
                      ? `${member.rank ? `${member.rank} ` : ''}${member.lastName}, ${member.firstName}${member.middleInitial ? ` ${member.middleInitial}.` : ''}`
                      : 'Cluster member'}
                  </p>
                  {member?.credential && (
                    <p className="text-[9pt] text-tertiary truncate">{member.credential}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void toggleMember(id)}
                  disabled={pending === id}
                  aria-label={isOn ? 'On duty' : 'Off duty'}
                  className="shrink-0 active:scale-95 transition-all"
                >
                  {pending === id
                    ? <RefreshCw size={16} className="animate-spin text-tertiary" />
                    : <ToggleSwitch checked={isOn} />}
                </button>
              </div>
            )
          })}
        </div>
      ),
    },
  }

  return (
    <>
      <SettingsRow
        icon={Radio}
        label={label}
        subtitle={shownTotal === 0
          ? 'No one in scope'
          : `${shownOn} of ${shownTotal} on duty`}
        on={shownOn > 0}
        onColor="text-themegreen"
        onBg="bg-themegreen/15"
        onClick={open}
        divided={divided}
        indent={indent}
        trailing={<ChevronRight size={16} className="text-tertiary shrink-0" />}
      />

      <PaneStack
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        initial={{ key: 'roster' }}
        screens={rosterScreens}
      />
    </>
  )
}
