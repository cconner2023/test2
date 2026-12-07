import { useState, useEffect, useCallback, useRef } from 'react'
import { Check, Inbox, Dices, Plus } from 'lucide-react'
import { ActionPill } from '@/Components/primitives/ActionPill'
import { useAuth } from '../../Hooks/useAuth'
import { useSubClusters } from '../../Hooks/useSubClusters'
import { FooterPill } from '@/Components/primitives/FooterPill'
import { EmptyState } from '@/Components/primitives/EmptyState'
import { ActionButton } from '@/Components/primitives/ActionButton'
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
import { getWarmLines, setWarmLines } from '../../lib/messagingSettingsWarm'
import { PageSectionHeader } from '@/Components/primitives/Section'
import { IntakeLineCard } from './IntakeLineCard'
import { IntakeLineScopeEditor } from './IntakeLineScopeEditor'

interface IntakeMintSectionProps {
  clinicId: string
  onLinesChanged?: () => void
}

export function IntakeMintSection({ clinicId, onLinesChanged }: IntakeMintSectionProps) {
  const { isSupervisorRole } = useAuth()
  const { subClusters } = useSubClusters()

  const [lines, setLines] = useState<IntakeLine[]>(() => getWarmLines(clinicId) ?? [])
  const [loading, setLoading] = useState(() => getWarmLines(clinicId) === undefined)
  const [busy, setBusy] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  const [mintOpen, setMintOpen] = useState(false)
  const [mintName, setMintName] = useState('')
  const [mintPass1, setMintPass1] = useState('')
  const [mintPass2, setMintPass2] = useState('')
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
    setMintName(name)
    setMintPass1('')
    setMintPass2('')
    mintScope.current = { scopeMode: 'sub_clusters', subClusters: [], members: [] }
    setMintOpen(true)
  }, [])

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
      setFormError(null)
      setMintOpen(false)
      await refresh()
    } finally {
      setBusy(false)
    }
  }, [mintName, mintPass1, mintPass2, clinicId, refresh])

  const mintScreens: Record<string, StackScreen> = {
    mint: {
      title: 'Mint a line',
      footer: (
        <FooterPill>
          <ActionButton icon={Dices} label="Random" onClick={fillMint} />
        </FooterPill>
      ),
      headerActions: mintName.trim().length > 0 && !busy ? (
        <PillButton icon={Check} label="Mint" accent="success" onClick={onMintConfirm} />
      ) : undefined,
      render: () => (
        <div className="pb-2">
          <div className="px-3 pt-2">
            <PageSectionHeader>Name</PageSectionHeader>
            <TextInput
              value={mintName}
              onChange={setMintName}
              placeholder="SD phone"
              ariaLabel="Line name"
            />
          </div>

          <div className="px-3 pt-4">
            <PageSectionHeader>Passphrase</PageSectionHeader>
          </div>
          <div className="px-3 space-y-2">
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

          <div className="px-3 pt-4">
            <PageSectionHeader>Routing</PageSectionHeader>
          </div>
          <IntakeLineScopeEditor
            initial={mintScope.current}
            subClusters={subClusters}
            onChange={(next) => { mintScope.current = next }}
          />
          {formError && <p className="text-[10pt] text-themeredred px-4 pb-2">{formError}</p>}
        </div>
      ),
    },
  }

  if (!isSupervisorRole) return null
  if (loading) return null

  return (
    <section>
      <PageSectionHeader>Outside contact</PageSectionHeader>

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
        <div className="relative">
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
          <ActionPill shadow="sm" placement="overlay">
            <ActionButton icon={Plus} label="Add line" onClick={() => openMint('')} />
          </ActionPill>
        </div>
      )}

      {loadError && lines.length > 0 && (
        <p className="text-[10pt] text-themeredred mt-2">{loadError}</p>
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
