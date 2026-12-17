import { useCallback, useEffect, useState } from 'react'
import { Check, Lightbulb, Lock, Pencil, Plus, Trash2, Users, X } from 'lucide-react'
import { useAuthStore } from '../../stores/useAuthStore'
import {
  fetchAllCycles,
  fetchCycleData,
  fetchVoters,
  createCycle,
  closeCycle,
  deleteCycle,
  addCandidate,
  deleteCandidate,
  updateCandidate,
  type FeatureVoteCycle,
  type FeatureVoteCandidate,
  type VoteTally,
  type CandidateVoter,
} from '../../lib/featureVotingService'
import { fail, succeed, type ServiceResult } from '../../lib/result'
import { useConfirmAction } from '../../Hooks/useConfirmAction'
import { useRunAction } from '../../Hooks/useRunAction'
import { useHeldWhileOpen } from '../../Hooks/useHeldWhileOpen'
import { EmptyState } from '@/Components/primitives/EmptyState'
import { SkeletonRows, SkeletonSections } from '@/Components/primitives/Skeleton'
import { INSET } from '@/Components/primitives/rowDensity'
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import { ListItemRow, RowMoreButton } from '@/Components/primitives/ListItemRow'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { PaneSurface } from '@/Components/primitives/PaneCard'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { TextInput } from '@/Components/primitives/FormInputs'
import { SectionHeader } from '@/Components/primitives/Section'
import { SectionMenu } from '@/Components/primitives/SectionMenu'

const MAX_OPTIONS_PER_CYCLE = 3
const MAX_PAST_CYCLES = 10

type CycleData = { candidates: FeatureVoteCandidate[]; tally: VoteTally }
type Pane = { kind: 'cycle' } | { kind: 'add'; cycleId: string } | { kind: 'option'; candidate: FeatureVoteCandidate }

const votesIn = (data: CycleData | undefined) => Object.values(data?.tally ?? {}).reduce((sum, n) => sum + n, 0)
const voteLabel = (n: number) => `${n} vote${n === 1 ? '' : 's'}`

function PaneError({ message }: { message: string | null }) {
  return message ? <div className={`${INSET} py-3`}><ErrorDisplay message={message} /></div> : null
}

export function AdminFeatureVotesSection() {
  const userId = useAuthStore(s => s.user?.id)
  const isDevRole = useAuthStore(s => s.isDevRole)

  const [cycles, setCycles] = useState<FeatureVoteCycle[]>([])
  const [cycleData, setCycleData] = useState<Record<string, CycleData>>({})
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [pane, setPane] = useState<Pane | null>(null)
  const [pastMenu, setPastMenu] = useState<{ cycle: FeatureVoteCycle; rect: DOMRect } | null>(null)

  const load = useCallback(async () => {
    const result = await fetchAllCycles()
    if (!result.ok) {
      setLoadError(result.error)
      setLoading(false)
      return
    }
    const shown = [
      ...result.data.filter(c => c.closedAt == null),
      ...result.data.filter(c => c.closedAt != null).slice(0, MAX_PAST_CYCLES),
    ]
    const reads = await Promise.all(shown.map(async c => ({ id: c.id, result: await fetchCycleData(c.id, c.closedAt != null) })))
    const next: Record<string, CycleData> = {}
    for (const r of reads) if (r.result.ok) next[r.id] = r.result.data
    setCycles(shown)
    setCycleData(prev => ({ ...prev, ...next }))
    setLoadError(reads.some(r => !r.result.ok) ? 'Some vote counts did not load.' : null)
    setLoading(false)
  }, [])

  useEffect(() => { if (isDevRole) void load() }, [isDevRole, load])

  const closing = useConfirmAction<FeatureVoteCycle>({
    title: c => `Close ${c.title}?`,
    subtitle: 'No new votes can be cast after closing. Options and votes are preserved.',
    confirmLabel: 'Close',
    variant: 'warning',
    run: c => closeCycle(c.id),
    onDone: () => void load(),
  })
  const removal = useConfirmAction<FeatureVoteCycle>({
    title: c => `Delete ${c.title}?`,
    subtitle: 'Permanent. All options and votes will be deleted.',
    confirmLabel: 'Delete',
    run: c => deleteCycle(c.id),
    onDone: () => void load(),
  })

  if (!isDevRole) {
    return (
      <div className={`${INSET} py-8`}>
        <EmptyState
          variant="gate"
          icon={<Lock size={28} />}
          title="Dev role required"
          subtitle="Feature voting administration is restricted to developers."
        />
      </div>
    )
  }

  if (loading) {
    return <div className={`${INSET} py-4`}><SkeletonSections sections={[1, 4]} variant="text" /></div>
  }

  const active = cycles.filter(c => c.closedAt == null)
  const past = cycles.filter(c => c.closedAt != null)
  const closePane = () => setPane(null)

  return (
    <div className="pt-4 pb-24 space-y-5">
      {loadError && <div className={INSET}><ErrorDisplay message={loadError} /></div>}

      {active.length === 0 && (
        <div className={INSET}>
          <SectionHeader>Active cycle</SectionHeader>
          <EmptyState title="No active cycle" action={{ icon: Plus, label: 'New cycle', onClick: () => setPane({ kind: 'cycle' }) }} />
        </div>
      )}

      {active.map(cycle => {
        const data = cycleData[cycle.id]
        const candidates = data?.candidates ?? []
        const total = votesIn(data)
        return (
          <section key={cycle.id}>
            <div className={INSET}>
              <SectionHeader
                action={
                  <SectionMenu
                    label="Cycle actions"
                    items={[
                      ...(data && candidates.length < MAX_OPTIONS_PER_CYCLE
                        ? [{ key: 'add', label: 'Add option', icon: Plus, onAction: () => setPane({ kind: 'add', cycleId: cycle.id }) }]
                        : []),
                      { key: 'close', label: 'Close cycle', icon: Lock, onAction: () => closing.request(cycle) },
                      { key: 'delete', label: 'Delete cycle', icon: Trash2, destructive: true, onAction: () => removal.request(cycle) },
                    ]}
                  />
                }
              >
                {cycle.title}
              </SectionHeader>
              {cycle.description && <p className="text-[9pt] text-tertiary mb-2 line-clamp-1">{cycle.description}</p>}
            </div>
            {data && candidates.length === 0 && <EmptyState title="No options yet" bordered={false} />}
            {candidates.map(c => {
              const votes = data?.tally[c.id] ?? 0
              const pct = total > 0 ? Math.round((votes / total) * 100) : 0
              return (
                <div key={c.id} className="relative">
                  <div className="absolute inset-y-0 left-0 bg-themeblue2/10 pointer-events-none" style={{ width: `${pct}%` }} aria-hidden="true" />
                  <ListItemRow
                    onClick={() => setPane({ kind: 'option', candidate: c })}
                    className={`relative ${INSET} py-3 hover:bg-themeblue2/5 transition-colors active:scale-95`}
                    center={
                      <>
                        <p className="text-sm font-medium text-primary">{c.title}</p>
                        {c.description && <p className="text-[9pt] text-tertiary mt-0.5">{c.description}</p>}
                        {c.sourceSuggestionId && (
                          <p className="text-[9pt] text-themeyellow mt-0.5 flex items-center gap-1">
                            <Lightbulb size={10} /> From a user suggestion
                          </p>
                        )}
                      </>
                    }
                    right={
                      <div className="text-right shrink-0">
                        <p className="text-sm font-semibold text-primary">{pct}%</p>
                        <p className="text-[9pt] text-tertiary flex items-center justify-end gap-1"><Users size={10} /> {votes}</p>
                      </div>
                    }
                  />
                </div>
              )
            })}
          </section>
        )
      })}

      {past.length > 0 && (
        <section>
          <div className={INSET}><SectionHeader>Past cycles</SectionHeader></div>
          {past.map(c => (
            <ListItemRow
              key={c.id}
              as="div"
              className={`${INSET} py-2.5`}
              left={<Lock size={12} className="text-tertiary shrink-0" />}
              center={<p className="text-sm text-primary truncate">{c.title}</p>}
              right={
                <>
                  <span className="text-[9pt] text-tertiary shrink-0">{cycleData[c.id] ? voteLabel(votesIn(cycleData[c.id])) : ''}</span>
                  <RowMoreButton onMore={rect => setPastMenu({ cycle: c, rect })} />
                </>
              }
            />
          ))}
        </section>
      )}

      {pastMenu && (
        <AnchoredMenu
          isOpen
          layout="list"
          anchorRect={pastMenu.rect}
          items={[{ key: 'delete', label: 'Delete cycle', icon: Trash2, destructive: true, onAction: () => removal.request(pastMenu.cycle) }]}
          onClose={() => setPastMenu(null)}
        />
      )}

      <NewCyclePane isOpen={pane?.kind === 'cycle'} userId={userId} onClose={closePane} onChanged={load} />
      <AddOptionPane
        cycleId={pane?.kind === 'add' ? pane.cycleId : null}
        sortOrder={pane?.kind === 'add' ? cycleData[pane.cycleId]?.candidates.length ?? 0 : 0}
        onClose={closePane}
        onChanged={load}
      />
      <OptionPane candidate={pane?.kind === 'option' ? pane.candidate : null} onClose={closePane} onChanged={load} />

      {closing.dialog}
      {removal.dialog}
    </div>
  )
}

function NewCyclePane({ isOpen, userId, onClose, onChanged }: {
  isOpen: boolean
  userId: string | undefined
  onClose: () => void
  onChanged: () => Promise<void>
}) {
  const [title, setTitle] = useState('')
  const [options, setOptions] = useState<string[]>([''])
  const { busy, error, setError, run } = useRunAction()

  useEffect(() => {
    if (!isOpen) return
    setTitle('')
    setOptions([''])
    setError(null)
  }, [isOpen, setError])

  const filled = options.map(o => o.trim()).filter(Boolean)
  const canSave = !busy && !!userId && !!title.trim() && filled.length > 0

  const create = async (createdBy: string): Promise<ServiceResult> => {
    const created = await createCycle({ title: title.trim(), createdBy })
    if (!created.success) return created
    for (let i = 0; i < filled.length; i++) {
      const added = await addCandidate({ cycleId: created.cycle.id, title: filled[i], sortOrder: i })
      if (added.success) continue
      const undone = await deleteCycle(created.cycle.id)
      return fail(undone.success
        ? `No cycle was created. Option "${filled[i]}" failed: ${added.error}`
        : `The cycle exists, but option "${filled[i]}" failed: ${added.error}. Close this pane and add the option there.`)
    }
    return succeed()
  }

  const save = async () => {
    if (!userId) return
    const done = await run(() => create(userId))
    await onChanged()
    if (done) onClose()
  }

  return (
    <PaneSurface
      isOpen={isOpen}
      loading={busy}
      onClose={onClose}
      title="New cycle"
      width={340}
      actions={canSave ? <PillButton icon={Check} label="Open cycle" accent="success" onClick={() => void save()} /> : undefined}
    >
      <PaneError message={error} />
      <TextInput value={title} onChange={setTitle} placeholder="Cycle title" maxLength={120} />
      {options.map((option, index) => {
        const canAdd = index === options.length - 1 && options.length < MAX_OPTIONS_PER_CYCLE && !!option.trim()
        return (
          <div key={index} className="flex items-center border-b border-primary/6 last:border-b-0">
            <div className="flex-1 min-w-0">
              <TextInput
                value={option}
                onChange={v => setOptions(prev => prev.map((o, i) => (i === index ? v : o)))}
                placeholder={options.length > 1 ? `Feature ${index + 1}` : 'Feature'}
                maxLength={280}
              />
            </div>
            {canAdd ? (
              <button
                type="button"
                onClick={() => setOptions(prev => [...prev, ''])}
                className="shrink-0 w-8 h-8 mr-2 flex items-center justify-center rounded-full bg-themeblue3 text-white active:scale-95 transition-all"
                aria-label="Add option"
              >
                <Plus size={14} />
              </button>
            ) : options.length > 1 && (
              <button
                type="button"
                onClick={() => setOptions(prev => prev.filter((_, i) => i !== index))}
                className="shrink-0 w-8 h-8 mr-2 flex items-center justify-center rounded-full text-tertiary hover:bg-tertiary/10 active:scale-95 transition-all"
                aria-label="Remove option"
              >
                <X size={14} />
              </button>
            )}
          </div>
        )
      })}
    </PaneSurface>
  )
}

function AddOptionPane({ cycleId, sortOrder, onClose, onChanged }: {
  cycleId: string | null
  sortOrder: number
  onClose: () => void
  onChanged: () => Promise<void>
}) {
  const [title, setTitle] = useState('')
  const { busy, error, setError, run } = useRunAction()

  useEffect(() => {
    if (!cycleId) return
    setTitle('')
    setError(null)
  }, [cycleId, setError])

  const save = async () => {
    if (!cycleId || !await run(() => addCandidate({ cycleId, title: title.trim(), sortOrder }))) return
    await onChanged()
    onClose()
  }

  return (
    <PaneSurface
      isOpen={cycleId !== null}
      loading={busy}
      onClose={onClose}
      title="Add option"
      width={340}
      actions={!busy && title.trim() ? <PillButton icon={Check} label="Add option" accent="success" onClick={() => void save()} /> : undefined}
    >
      <PaneError message={error} />
      <TextInput value={title} onChange={setTitle} placeholder="Feature option" maxLength={280} />
    </PaneSurface>
  )
}

function OptionPane({ candidate, onClose, onChanged }: {
  candidate: FeatureVoteCandidate | null
  onClose: () => void
  onChanged: () => Promise<void>
}) {
  const shown = useHeldWhileOpen(candidate !== null, candidate)
  const [voters, setVoters] = useState<CandidateVoter[] | null>(null)
  const [voterError, setVoterError] = useState<string | null>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const { busy, error, setError, run } = useRunAction()
  const removal = useConfirmAction<FeatureVoteCandidate>({
    title: c => `Delete ${c.title}?`,
    subtitle: 'Permanent. Existing votes for this option will be removed.',
    confirmLabel: 'Delete',
    run: c => deleteCandidate(c.id),
    onDone: () => {
      onClose()
      void onChanged()
    },
  })

  useEffect(() => {
    if (!candidate) return
    let cancelled = false
    setVoters(null)
    setVoterError(null)
    setDraft(null)
    setError(null)
    void fetchVoters(candidate.cycleId).then(result => {
      if (cancelled) return
      if (result.ok) setVoters(result.data[candidate.id] ?? [])
      else setVoterError(result.error)
    })
    return () => { cancelled = true }
  }, [candidate, setError])

  const save = async () => {
    if (!candidate || !draft?.trim()) return
    if (!await run(() => updateCandidate(candidate.id, { title: draft.trim() }))) return
    await onChanged()
    onClose()
  }

  const canSave = !busy && !!draft?.trim() && draft.trim() !== candidate?.title

  return (
    <>
      <PaneSurface
        isOpen={candidate !== null}
        onClose={onClose}
        onBack={draft !== null ? () => setDraft(null) : undefined}
        loading={busy}
        title={shown?.title ?? ''}
        width={340}
        maxHeight={50}
        rightContent={draft === null && candidate ? (
          <HeaderPill>
            <PillButton icon={Trash2} label="Delete option" variant="danger" onClick={() => removal.request(candidate)} />
          </HeaderPill>
        ) : undefined}
        actions={draft === null
          ? <PillButton icon={Pencil} label="Edit option" onClick={() => setDraft(shown?.title ?? '')} />
          : canSave ? <PillButton icon={Check} label="Save" accent="success" onClick={() => void save()} /> : undefined}
      >
        <PaneError message={error ?? voterError} />
        {draft !== null ? (
          <TextInput value={draft} onChange={setDraft} placeholder="Option title" maxLength={280} />
        ) : voters === null ? (
          !voterError && <SkeletonRows count={3} variant="text" divided={false} />
        ) : voters.length === 0 ? (
          <EmptyState title="No votes for this option yet" bordered={false} />
        ) : (
          <div className={`${INSET} py-3`}>
            <SectionHeader trailing={<span className="text-[9pt] text-tertiary">{voters.length}</span>}>Voters</SectionHeader>
            {voters.map(v => <p key={v.userId} className="py-2 text-sm text-primary truncate">{v.displayName}</p>)}
          </div>
        )}
      </PaneSurface>
      {removal.dialog}
    </>
  )
}
