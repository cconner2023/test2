import { useState, useCallback, useRef } from 'react'
import bwipjs from 'bwip-js/browser'
import {
  Copy, Check, RefreshCw, KeyRound, Trash2, Dices, Headset, MessageSquare,
  CalendarPlus, Send, Pencil, QrCode,
} from 'lucide-react'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { RowMoreButton } from '@/Components/primitives/ListItemRow'
import { PaneStack } from '@/Components/primitives/PaneStack'
import type { StackScreen } from '@/Components/stackNav'
import { TextInput } from '@/Components/primitives/FormInputs'
import { SectionCard, PageSectionHeader } from '@/Components/primitives/Section'
import { INSET } from '@/Components/primitives/rowDensity'
import { validatePasswordComplexity } from '../../lib/constants'
import { generatePassphrase } from '../../lib/intakePassphrase'
import { copyText } from '../../Utilities/clipboardUtils'
import { createLogger } from '../../Utilities/Logger'
import {
  rotateIntakeLinePasscode,
  rotateIntakeLinePassphrase,
  killIntakeLine,
  renameIntakeLine,
  setIntakeLineScope,
  type IntakeLine,
  type IntakeLineScope,
} from '../../lib/eventIntakeService'
import {
  setLineOncallEnabled,
  setLineMessageEnabled,
  setLineIntakeEnabled,
  setLineOutboundEnabled,
} from '../../lib/oncallService'
import { SettingsToggleRow } from './SettingsToggleRow'
import { LineOncallRow } from './LineOncallRow'
import { OncallGreetingRow } from './OncallGreetingRow'
import { IntakeLineScopeEditor } from './IntakeLineScopeEditor'
import type { SubCluster } from '../../lib/subClusterService'

const logger = createLogger('IntakeLineCard')

function intakeUrl(passcode: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  return `${origin}/test2/intake.html#p=${passcode}`
}

interface Props {
  line: IntakeLine
  subClusters: SubCluster[]
  onPatch: (id: string, patch: Partial<IntakeLine>) => void
  onChanged: () => void
  onRemoved: () => void
}

export function IntakeLineCard({
  line, subClusters, onPatch, onChanged, onRemoved,
}: Props) {
  const [busy, setBusy] = useState(false)
  const [channelBusy, setChannelBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  const [rotatePassphraseOpen, setRotatePassphraseOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [viewOpen, setViewOpen] = useState(false)
  const [menuRect, setMenuRect] = useState<DOMRect | null>(null)
  const [confirmRotatePasscode, setConfirmRotatePasscode] = useState(false)
  const [confirmKill, setConfirmKill] = useState(false)

  const [rotPass1, setRotPass1] = useState('')
  const [rotPass2, setRotPass2] = useState('')
  const [draftName, setDraftName] = useState(line.name)
  const draftScope = useRef<IntakeLineScope>({
    scopeMode: line.scope_mode,
    subClusters: line.scope_sub_clusters,
    members: line.scope_members,
  })

  const oncallEnabled = line.oncall_enabled === true
  const messageEnabled = line.outside_message_enabled === true
  const intakeEnabled = line.intake_enabled !== false
  const outboundEnabled = line.outbound_enabled === true
  const rosterShown = oncallEnabled || messageEnabled

  const url = intakeUrl(line.passcode)

  const qrSetter = useCallback((canvas: HTMLCanvasElement | null) => {
    if (!canvas) return
    try {
      bwipjs.toCanvas(canvas, { bcid: 'qrcode', text: intakeUrl(line.passcode), scale: 4, paddingwidth: 2, paddingheight: 2 })
    } catch {
    }
  }, [line.passcode])

  const copy = useCallback(async (text: string, label: string) => {
    if (!await copyText(text, label)) logger.warn('clipboard write failed')
  }, [])

  const toggleChannel = useCallback(async (
    key: 'oncall_enabled' | 'outside_message_enabled' | 'intake_enabled' | 'outbound_enabled',
    current: boolean,
    call: (id: string, on: boolean) => Promise<{ ok: boolean }>,
  ) => {
    if (channelBusy) return
    setChannelBusy(key)
    onPatch(line.id, { [key]: !current } as Partial<IntakeLine>)
    try {
      const res = await call(line.id, !current)
      if (res.ok) onChanged()
      else onPatch(line.id, { [key]: current } as Partial<IntakeLine>)
    } finally {
      setChannelBusy(null)
    }
  }, [channelBusy, line.id, onPatch, onChanged])

  const onRotatePassphraseConfirm = useCallback(async () => {
    setBusy(true)
    try {
      const complaint = validatePasswordComplexity(rotPass1)
      if (complaint) { setFormError(complaint); return }
      if (rotPass1 !== rotPass2) { setFormError('Passphrases do not match'); return }
      const res = await rotateIntakeLinePassphrase(line.id, { passphrase: rotPass1 })
      if (!res.ok) { setFormError(res.error); return }
      setFormError(null)
      setRotatePassphraseOpen(false)
      onChanged()
    } finally {
      setBusy(false)
    }
  }, [rotPass1, rotPass2, line.id, onChanged])

  const onRotatePasscode = useCallback(async () => {
    setBusy(true)
    try {
      const res = await rotateIntakeLinePasscode(line.id)
      if (!res.ok) { setError(res.error); return }
      setConfirmRotatePasscode(false)
      onChanged()
    } finally {
      setBusy(false)
    }
  }, [line.id, onChanged])

  const onKill = useCallback(async () => {
    setBusy(true)
    try {
      const res = await killIntakeLine(line.id)
      if (!res.ok) { setError(res.error); return }
      setConfirmKill(false)
      onRemoved()
    } finally {
      setBusy(false)
    }
  }, [line.id, onRemoved])

  const onEditConfirm = useCallback(async () => {
    setBusy(true)
    try {
      const name = draftName.trim()
      if (name.length === 0) { setFormError('Name the line'); return }
      if (name !== line.name) {
        const renamed = await renameIntakeLine(line.id, name)
        if (!renamed.ok) { setFormError(renamed.error); return }
      }
      const res = await setIntakeLineScope(line.id, draftScope.current)
      if (!res.ok) { setFormError(res.error); return }
      setFormError(null)
      setEditOpen(false)
      onChanged()
    } finally {
      setBusy(false)
    }
  }, [line.id, line.name, draftName, onChanged])

  const closeEdit = useCallback(() => { if (!busy) { setEditOpen(false); setFormError(null) } }, [busy])
  const closeRotatePassphrase = useCallback(() => { if (!busy) { setRotatePassphraseOpen(false); setFormError(null) } }, [busy])

  const fillRotate = useCallback(() => {
    const p = generatePassphrase()
    setRotPass1(p); setRotPass2(p); setFormError(null)
  }, [])

  const editScreens: Record<string, StackScreen> = {
    edit: {
      title: 'Edit',
      flush: true,
      headerActions: draftName.trim().length > 0 && !busy ? (
        <PillButton icon={Check} label="Save" accent="success" onClick={onEditConfirm} />
      ) : undefined,
      render: () => (
        <div>
          <div className={INSET}>
            <PageSectionHeader>Name</PageSectionHeader>
          </div>
          <TextInput
            value={draftName}
            onChange={setDraftName}
            placeholder="SD phone"
            ariaLabel="Line name"
          />

          <div className={`mt-4 ${INSET}`}>
            <PageSectionHeader>Channels</PageSectionHeader>
          </div>
          <div className={INSET}>
          <div className="rounded-xl bg-themewhite2 overflow-hidden">
            <SettingsToggleRow
              icon={CalendarPlus}
              label="Event requests"
              subtitle={intakeEnabled
                ? 'Outside parties can request event coverage'
                : 'Outside parties cannot submit event requests'}
              checked={intakeEnabled}
              onChange={() => void toggleChannel('intake_enabled', intakeEnabled, setLineIntakeEnabled)}
              busy={channelBusy === 'intake_enabled'}
              activeColor="text-themeblue3"
              activeBg="bg-themeblue3/15"
            />

            <SettingsToggleRow
              icon={Headset}
              label="Calls"
              subtitle={oncallEnabled
                ? 'Outside callers can ring whoever is on duty'
                : 'Outside callers cannot request a live call'}
              checked={oncallEnabled}
              onChange={() => void toggleChannel('oncall_enabled', oncallEnabled, setLineOncallEnabled)}
              busy={channelBusy === 'oncall_enabled'}
              divided
              activeColor="text-themeblue3"
              activeBg="bg-themeblue3/15"
            />

            <SettingsToggleRow
              icon={MessageSquare}
              label="Text messaging"
              subtitle={messageEnabled
                ? 'Outside senders can drop a sealed one-way note to this line'
                : 'Outside senders cannot message this line'}
              checked={messageEnabled}
              onChange={() => void toggleChannel('outside_message_enabled', messageEnabled, setLineMessageEnabled)}
              busy={channelBusy === 'outside_message_enabled'}
              divided
              activeColor="text-themeblue3"
              activeBg="bg-themeblue3/15"
            />

            <SettingsToggleRow
              icon={Send}
              label="Outbound contact"
              subtitle={outboundEnabled
                ? 'Members can email a secure 1:1 invite to an outside recipient'
                : 'Members cannot start outbound outside contact'}
              checked={outboundEnabled}
              onChange={() => void toggleChannel('outbound_enabled', outboundEnabled, setLineOutboundEnabled)}
              busy={channelBusy === 'outbound_enabled'}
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
              initial={{
                scopeMode: line.scope_mode,
                subClusters: line.scope_sub_clusters,
                members: line.scope_members,
              }}
              subClusters={subClusters}
              onChange={(next) => { draftScope.current = next }}
            />
          </div>
          </div>
          {formError && <p className={`${INSET} text-[10pt] text-themeredred pt-2`}>{formError}</p>}
        </div>
      ),
    },
  }

  const viewScreens: Record<string, StackScreen> = {
    view: {
      title: line.name,
      render: () => (
        <div className="pt-2 pb-4 flex flex-col items-center gap-3">
          <div className="bg-white rounded-xl p-2">
            <canvas ref={qrSetter} className="w-48 h-48 rounded" />
          </div>
          <div className="flex items-center gap-1">
            <span className="text-[10pt] font-mono tracking-[0.2em] text-primary select-all">
              {line.passcode}
            </span>
            <button
              type="button"
              onClick={() => copy(line.passcode, 'Passcode copied')}
              aria-label="Copy passcode"
              title="Copy passcode"
              className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 bg-themeblue2/8 text-primary"
            >
              <Copy size={12} />
            </button>
          </div>
          <div className="flex items-center gap-1 max-w-full">
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="text-[9pt] text-primary underline truncate min-w-0 select-all"
            >
              {url}
            </a>
            <button
              type="button"
              onClick={() => copy(url, 'URL copied')}
              aria-label="Copy URL"
              title="Copy URL"
              className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 bg-themeblue2/8 text-primary"
            >
              <Copy size={12} />
            </button>
          </div>
        </div>
      ),
    },
  }

  const rotateScreens: Record<string, StackScreen> = {
    rotate: {
      title: 'Rotate passphrase',
      flush: true,
      headerActions: !busy ? (
        <PillButton icon={Check} label="Rotate" accent="success" onClick={onRotatePassphraseConfirm} />
      ) : undefined,
      render: () => (
        <div>
          <div className={INSET}>
            <PageSectionHeader
              action={<PillButton icon={Dices} label="Random" compact onClick={fillRotate} />}
            >
              Passphrase
            </PageSectionHeader>
          </div>
          <div className="space-y-2">
            <TextInput
              value={rotPass1}
              onChange={setRotPass1}
              placeholder="New passphrase"
              ariaLabel="Passphrase"
              hint={rotPass1.length > 0 ? validatePasswordComplexity(rotPass1) : null}
            />
            <TextInput
              label="Confirm"
              value={rotPass2}
              onChange={setRotPass2}
              placeholder="Confirm new passphrase"
              hint={rotPass2.length > 0 && rotPass1 !== rotPass2 ? 'Passphrases do not match' : null}
            />
          </div>
          {formError && <p className={`${INSET} text-[10pt] text-themeredred pt-2`}>{formError}</p>}
        </div>
      ),
    },
  }

  return (
    <div className="relative">
      <SectionCard>
        <div className="px-4 py-4">
          <div className="flex items-center gap-4">
            <div className="flex-1 min-w-0">
              <p className="text-[10pt] text-primary font-medium truncate">{line.name}</p>

              <div className="flex items-center gap-1 mt-2">
                <span className="text-[10pt] font-mono tracking-[0.2em] text-primary select-all">
                  {line.passcode}
                </span>
                <button
                  type="button"
                  onClick={() => copy(line.passcode, 'Passcode copied')}
                  aria-label="Copy passcode"
                  title="Copy passcode"
                  className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 bg-themeblue2/8 text-primary"
                >
                  <Copy size={12} />
                </button>
              </div>
              <div className="flex items-center gap-1 mt-2">
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[9pt] text-primary underline truncate min-w-0 select-all"
                >
                  {url}
                </a>
                <button
                  type="button"
                  onClick={() => copy(url, 'URL copied')}
                  aria-label="Copy URL"
                  title="Copy URL"
                  className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 bg-themeblue2/8 text-primary"
                >
                  <Copy size={12} />
                </button>
              </div>
              {line.reachable_devices === 0 && (
                <p className="text-[9pt] text-themeredred mt-2">
                  Reaches no one with a device — outside contact on this line goes nowhere.
                </p>
              )}
            </div>
            <RowMoreButton onMore={setMenuRect} />
          </div>
        </div>

        <div
          aria-hidden={!rosterShown}
          className={`grid transition-all duration-300 ease-out ${
            rosterShown ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
          }`}
        >
          <div className="overflow-hidden">
            <LineOncallRow
              credentialId={line.id}
              label="On-call"
              memberCount={line.scope_members_count}
              oncallCount={line.oncall_count}
              divided
              onChanged={onChanged}
            />
          </div>
        </div>

        <div
          aria-hidden={!oncallEnabled}
          className={`grid transition-all duration-300 ease-out ${
            oncallEnabled ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
          }`}
        >
          <div className="overflow-hidden">
            <OncallGreetingRow
              credentialId={line.id}
              initialDur={line.oncall_greeting_dur ?? null}
              onChanged={onChanged}
            />
          </div>
        </div>
      </SectionCard>

      <AnchoredMenu
        isOpen={!!menuRect}
        anchorRect={menuRect}
        onClose={() => setMenuRect(null)}
        layout="list"
        align="right"
        items={[
          { key: 'view', label: 'View', icon: QrCode, onAction: () => setViewOpen(true) },
          {
            key: 'edit',
            label: 'Edit',
            icon: Pencil,
            onAction: () => {
              setFormError(null)
              setDraftName(line.name)
              draftScope.current = {
                scopeMode: line.scope_mode,
                subClusters: line.scope_sub_clusters,
                members: line.scope_members,
              }
              setEditOpen(true)
            },
          },
          { key: 'rotate-passcode', label: 'Rotate passcode', icon: RefreshCw, onAction: () => setConfirmRotatePasscode(true) },
          {
            key: 'rotate-passphrase',
            label: 'Rotate passphrase',
            icon: KeyRound,
            onAction: () => {
              setFormError(null); setRotPass1(''); setRotPass2('')
              setRotatePassphraseOpen(true)
            },
          },
          { key: 'kill', label: 'Delete', icon: Trash2, destructive: true, onAction: () => setConfirmKill(true) },
        ]}
      />

      <PaneStack
        isOpen={viewOpen}
        onClose={() => setViewOpen(false)}
        initial={{ key: 'view' }}
        screens={viewScreens}
      />

      {error && <p className="text-[10pt] text-themeredred mt-2">{error}</p>}

      <PaneStack
        isOpen={editOpen}
        onClose={closeEdit}
        initial={{ key: 'edit' }}
        screens={editScreens}
        loading={busy}
      />

      <PaneStack
        isOpen={rotatePassphraseOpen}
        onClose={closeRotatePassphrase}
        initial={{ key: 'rotate' }}
        screens={rotateScreens}
        loading={busy}
      />

      <ConfirmDialog
        visible={confirmRotatePasscode}
        title="Rotate passcode?"
        subtitle="This line's current QR will stop working — reprint your poster before redistributing. Other lines are unaffected."
        confirmLabel="Rotate"
        variant="warning"
        processing={busy}
        onConfirm={onRotatePasscode}
        onCancel={() => setConfirmRotatePasscode(false)}
      />

      <ConfirmDialog
        visible={confirmKill}
        title="Delete line?"
        subtitle="This deletes the QR and the passphrase for this line only. Re-establishing it requires minting a new line and redistributing the new passphrase."
        confirmLabel="Delete"
        variant="danger"
        processing={busy}
        onConfirm={onKill}
        onCancel={() => setConfirmKill(false)}
      />
    </div>
  )
}
