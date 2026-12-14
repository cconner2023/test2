import { useState, useEffect, useCallback, useRef } from 'react'
import {
  Check, Inbox, Dices, Plus, CalendarPlus, Headset, MessageSquare, Send,
} from 'lucide-react'
import { useAuth } from '../../Hooks/useAuth'
import { useSubClusters } from '../../Hooks/useSubClusters'
import { EmptyState } from '@/Components/primitives/EmptyState'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { PaneStack } from '@/Components/primitives/PaneStack'
import type { StackScreen } from '@/Components/stackNav'
import { TextInput } from '@/Components/primitives/FormInputs'
import { validatePasswordComplexity } from '../../lib/constants'
import { generatePassphrase } from '../../lib/intakePassphrase'
import {
  mintIntakeLine,
  listIntakeLines,
  type IntakeLine,
  type IntakeLineScope,
} from '../../lib/eventIntakeService'
import {
  setLineOncallEnabled,
  setLineMessageEnabled,
  setLineIntakeEnabled,
  setLineOutboundEnabled,
} from '../../lib/oncallService'
import { getWarmLines, setWarmLines } from '../../lib/messagingSettingsWarm'
import { PageSectionHeader } from '@/Components/primitives/Section'
import { INSET } from '@/Components/primitives/rowDensity'
import { SectionMenu } from '@/Components/primitives/SectionMenu'
import { SettingsToggleRow } from './SettingsToggleRow'
import { IntakeLineCard } from './IntakeLineCard'
import { IntakeLineScopeEditor } from './IntakeLineScopeEditor'

interface IntakeMintSectionProps {
  clinicId: string
  onLinesChanged?: () => void
}

interface MintChannels {
  intake: boolean
  oncall: boolean
  message: boolean
  outbound: boolean
}

const DEFAULT_CHANNELS: MintChannels = { intake: true, oncall: false, message: false, outbound: false }

export function IntakeMintSection({ clinicId, onLinesChanged }: IntakeMintSectionProps) {
  const { isSupervisorRole } = useAuth()
  const { subClusters } = useSubClusters()

  const [lines, setLines] = useState<IntakeLine[]>(() => getWarmLines(clinicId) ?? [])
  const [loading, setLoading] = useState(() => getWarmLines(clinicId) === undefined)
  const [busy, setBusy] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [channelError, setChannelError] = useState<string | null>(null)

  const [mintOpen, setMintOpen] = useState(false)
  const [mintName, setMintName] = useState('')
  const [mintPass1, setMintPass1] = useState('')
  const [mintPass2, setMintPass2] = useState('')
  const [mintChannels, setMintChannels] = useState<MintChannels>(DEFAULT_CHANNELS)
  const mintScope = useRef<IntakeLineScope>({ scopeMode: 'sub_clusters', subClusters: [], members: [] })

  const refresh = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const res = await listIntakeLines(clinicId)
      if (res.ok) {
        setLines(res.data)
        setWarmLines(clinicId, res.data)
        setLoadError(null)
        onLinesChanged?.()
      } else {
        setLoadError(res.error)
        setLines([])
      }
    } finally {
      if (!silent) setLoading(false)
    }
  }, [clinicId, onLinesChanged])

  useEffect(() => {
    const warm = getWarmLines(clinicId)
    if (warm !== undefined) setLines(warm ?? [])
    void refresh(warm !== undefined)
  }, [refresh, clinicId])

  const patchLine = useCallback((id: string, patch: Partial<IntakeLine>) => {
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)))
  }, [])

  const openMint = useCallback((name: string) => {
    setFormError(null)
    setChannelError(null)
    setMintName(name)
    setMintPass1('')
    setMintPass2('')
    setMintChannels(DEFAULT_CHANNELS)
    mintScope.current = { scopeMode: 'sub_clusters', subClusters: [], members: [] }
    setMintOpen(true)
  }, [])

  const applyChannels = useCallback(async (lineId: string) => {
    const jobs: Promise<{ ok: boolean }>[] = []
    if (!mintChannels.intake) jobs.push(setLineIntakeEnabled(lineId, false))
    if (mintChannels.oncall) jobs.push(setLineOncallEnabled(lineId, true))
    if (mintChannels.message) jobs.push(setLineMessageEnabled(lineId, true))
    if (mintChannels.outbound) jobs.push(setLineOutboundEnabled(lineId, true))
    const results = await Promise.all(jobs)
    return results.every((r) => r.ok)
  }, [mintChannels])

  const closeMint = useCallback(() => { if (!busy) { setMintOpen(false); setFormError(null) } }, [busy])

  const fillMint = useCallback(() => {
    const p = generatePassphrase()
    setMintPass1(p); setMintPass2(p); setFormError(null)
  }, [])

  const onMintConfirm = useCallback(async () => {
    setBusy(true)
    try {
      if (mintName.trim().length === 0) { setFormError('Name the line'); return }
      const complaint = validatePasswordComplexity(mintPass1)
      if (complaint) { setFormError(complaint); return }
      if (mintPass1 !== mintPass2) { setFormError('Passphrases do not match'); return }
      const res = await mintIntakeLine(clinicId, {
        name: mintName.trim(),
        passphrase: mintPass1,
        scope: mintScope.current,
      })
      if (!res.ok) { setFormError(res.error); return }
      const applied = await applyChannels(res.data.id)
      setFormError(null)
      setChannelError(applied ? null : 'The line exists. One channel or more did not save. Set them in Edit.')
      setMintOpen(false)
      await refresh()
    } finally {
      setBusy(false)
    }
  }, [mintName, mintPass1, mintPass2, clinicId, refresh, applyChannels])

  const mintScreens: Record<string, StackScreen> = {
    mint: {
      title: 'Mint a line',
      flush: true,
      headerActions: mintName.trim().length > 0 && !busy ? (
        <PillButton icon={Check} label="Mint" accent="success" onClick={onMintConfirm} />
      ) : undefined,
      render: () => (
        <div>
          <div className={INSET}>
            <PageSectionHeader>Name</PageSectionHeader>
          </div>
          <TextInput
            value={mintName}
            onChange={setMintName}
            placeholder="SD phone"
            ariaLabel="Line name"
          />

          <div className={`mt-4 ${INSET}`}>
            <PageSectionHeader
              action={<PillButton icon={Dices} label="Random" compact onClick={fillMint} />}
            >
              Passphrase
            </PageSectionHeader>
          </div>
          <div className="space-y-2">
            <TextInput
              value={mintPass1}
              onChange={setMintPass1}
              placeholder="Passphrase"
              ariaLabel="Passphrase"
              hint={mintPass1.length > 0 ? validatePasswordComplexity(mintPass1) : null}
            />
            <TextInput
              value={mintPass2}
              onChange={setMintPass2}
              placeholder="Confirm passphrase"
              ariaLabel="Confirm passphrase"
              hint={mintPass2.length > 0 && mintPass1 !== mintPass2 ? 'Passphrases do not match' : null}
            />
          </div>

          <div className={`mt-4 ${INSET}`}>
            <PageSectionHeader>Channels</PageSectionHeader>
          </div>
          <div className={INSET}>
          <div className="rounded-xl bg-themewhite2 overflow-hidden">
            <SettingsToggleRow
              icon={CalendarPlus}
              label="Event requests"
              subtitle={mintChannels.intake
                ? 'Outside parties can request event coverage'
                : 'Outside parties cannot submit event requests'}
              checked={mintChannels.intake}
              onChange={() => setMintChannels((c) => ({ ...c, intake: !c.intake }))}
              activeColor="text-themeblue3"
              activeBg="bg-themeblue3/15"
            />

            <SettingsToggleRow
              icon={Headset}
              label="Calls"
              subtitle={mintChannels.oncall
                ? 'Outside callers can ring whoever is on duty'
                : 'Outside callers cannot request a live call'}
              checked={mintChannels.oncall}
              onChange={() => setMintChannels((c) => ({ ...c, oncall: !c.oncall }))}
              divided
              activeColor="text-themeblue3"
              activeBg="bg-themeblue3/15"
            />

            <SettingsToggleRow
              icon={MessageSquare}
              label="Text messaging"
              subtitle={mintChannels.message
                ? 'Outside senders can drop a sealed one-way note to this line'
                : 'Outside senders cannot message this line'}
              checked={mintChannels.message}
              onChange={() => setMintChannels((c) => ({ ...c, message: !c.message }))}
              divided
              activeColor="text-themeblue3"
              activeBg="bg-themeblue3/15"
            />

            <SettingsToggleRow
              icon={Send}
              label="Outbound contact"
              subtitle={mintChannels.outbound
                ? 'Members can email a secure 1:1 invite to an outside recipient'
                : 'Members cannot start outbound outside contact'}
              checked={mintChannels.outbound}
              onChange={() => setMintChannels((c) => ({ ...c, outbound: !c.outbound }))}
              divided
              activeColor="text-themeblue3"
              activeBg="bg-themeblue3/15"
            />
          </div>
          </div>

          <div className={`mt-4 ${INSET}`}>
            <PageSectionHeader>Routing</PageSectionHeader>
          </div>
          <div className={INSET}>
          <div className="-mx-3">
            <IntakeLineScopeEditor
              initial={mintScope.current}
              subClusters={subClusters}
              onChange={(next) => { mintScope.current = next }}
            />
          </div>
          </div>
          {formError && <p className={`${INSET} text-[10pt] text-themeredred pt-2`}>{formError}</p>}
        </div>
      ),
    },
  }

  if (!isSupervisorRole) return null
  if (loading) return null

  return (
    <section>
      <PageSectionHeader
        action={lines.length > 0 ? (
          <SectionMenu
            label="Outside contact actions"
            items={[{ key: 'add', label: 'Add line', icon: Plus, onAction: () => openMint('') }]}
          />
        ) : undefined}
      >
        Outside contact
      </PageSectionHeader>

      {lines.length === 0 && (
        <>
          {loadError && <p className="text-[10pt] text-tertiary px-1 pb-2">{loadError}</p>}
          {!loadError && (
            <EmptyState
              title="No outside-contact lines"
              action={{
                icon: Inbox,
                label: 'Mint a line',
                onClick: () => openMint('Main'),
              }}
            />
          )}
        </>
      )}

      {lines.length > 0 && (
        <div>
          <div className="space-y-3">
            {lines.map((line) => (
              <IntakeLineCard
                key={line.id}
                line={line}
                subClusters={subClusters}
                onPatch={patchLine}
                onChanged={() => void refresh(true)}
                onRemoved={() => void refresh()}
              />
            ))}
          </div>
        </div>
      )}

      {loadError && lines.length > 0 && (
        <p className="text-[10pt] text-themeredred mt-2">{loadError}</p>
      )}

      {channelError && (
        <p className="text-[10pt] text-themeredred mt-2">{channelError}</p>
      )}

      <PaneStack
        isOpen={mintOpen}
        onClose={closeMint}
        initial={{ key: 'mint' }}
        screens={mintScreens}
        loading={busy}
      />
    </section>
  )
}
