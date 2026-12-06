import { useState, useRef, useCallback, useEffect, useMemo } from 'react'
import { useClusterLabelParts, clusterLabelParts, useClusterDirectoryVersion } from '../../Utilities/clusterLabel'
import {
  Camera,
  ImagePlus,
  Check,
  Plus,
  Trash2,
  Copy,
  Share2,
  MapPin,
  QrCode,
  Pencil,
  Info,
  Unlink,
  UserMinus,
} from 'lucide-react'
import bwipjs from 'bwip-js'
import { useAuth } from '../../Hooks/useAuth'
import { ErrorPill } from '@/Components/primitives/ErrorPill'
import { Skeleton } from '@/Components/primitives/Skeleton'
import { FooterPill } from '@/Components/primitives/FooterPill'
import { useClinicInvites } from '../../Hooks/useClinicInvites'
import { useBarcodeScanner } from '../../Hooks/useBarcodeScanner'
import { useClinicMedics } from '../../Hooks/useClinicMedics'
import type { ClinicMedic } from '../../Types/SupervisorTestTypes'
import { useClinicLoans } from '../../Hooks/useClinicLoans'
import {
  disassociateClinic,
  getClinicDetails,
  removeSoldierFromClinic,
  endLoanFromClinic,
  listColocatedClinics,
  type ColocatedClinic,
} from '../../lib/supervisorService'
import { getAssociatedClinicCode } from '../../lib/clinicAssociationService'
// listLocations is an authenticated read of the canonical post taxonomy;
// it lives in adminService for now but is safe for any signed-in caller.
import { listLocations, type AdminLocation } from '../../lib/adminService'
import { invalidate } from '../../stores/useInvalidationStore'
import { ClusterRosterSection, type ExtraRosterGroup } from '../ClusterRosterSection'
import type { SubCluster } from '../../lib/subClusterService'
import { SubordinateClustersManager } from './Supervisor/SubordinateClustersManager'
import { useSubClusters } from '../../Hooks/useSubClusters'
import { createSubCluster, renameSubCluster, deleteSubCluster } from '../../lib/subClusterService'
import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import { IntakeMintSection } from './IntakeMintSection'
import { PaneStack } from '@/Components/primitives/PaneStack'
import type { StackScreen } from '@/Components/stackNav'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu'
import { RowMoreButton } from '@/Components/primitives/ListItemRow'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { ActionPill } from '@/Components/primitives/ActionPill'
import { ClinicIdentityEditPopover } from '../ClinicAdmin/ClinicIdentityEditPopover'
import { MemberEditPopover } from '../ClinicAdmin/MemberEditPopover'
import { AddMemberPopover } from '../ClinicAdmin/AddMemberPopover'
import { PageSectionHeader, SectionCard } from '@/Components/primitives/Section'
import { SettingsPage, SettingsColumn, SettingsSpan, TileGrid } from './SettingsPage'
import { FieldLabel } from '@/Components/primitives/FieldCell'
import { copyText, copyImage } from '../../Utilities/clipboardUtils'
import { downloadBlob } from '../../Utilities/downloadUtils'

/** Roster bucket that isn't a sub-unit — tenure, not structure. */
const LOANED_IN_GROUP = '__loaned_in__'
/** Stable empty identities so the roster props don't churn per render. */
const NO_SUB_UNITS: SubCluster[] = []
const memberSubUnitId = (m: { subClusterId?: string | null }) => m.subClusterId


interface ClinicPanelProps {
  addingMember: boolean
  onAddingMemberChange: (v: boolean) => void
  /** Desktop: routes a subordinate-cluster drill to the Settings PaneCard
   *  instead of the local bottom Sheet. Undefined on mobile → Sheet is used. */
  onOpenChild?: (child: { id: string; name: string }) => void
  /** Desktop: highlights the child whose roster is open in the PaneCard. */
  activeChildId?: string | null
}

export function ClinicPanel({
  addingMember,
  onAddingMemberChange,
  onOpenChild,
  activeChildId,
}: ClinicPanelProps) {
  const { user, clinicId: assignedClinicId, surrogateClinicIds, supervisingClinicId, profile, isSupervisorRole } = useAuth()
  // The supervisor toggle picks which clinic this panel administers. For
  // single-clinic users it stays equal to the assigned clinic. All clinic-
  // scoped reads, writes, and labels below resolve through `clinicId` and
  // `clinicName` so the toggle just flips the pointer.
  const clinicId = supervisingClinicId ?? assignedClinicId
  const isSurrogateContext = !!clinicId && surrogateClinicIds.includes(clinicId)
  // Unit name (admin-owned) — what the edit popover shows read-only.
  const clinicUnitName = clinicId && surrogateClinicIds.includes(clinicId)
    ? (profile.surrogateClinics?.find((c) => c.id === clinicId)?.name ?? null)
    : (profile.clinicName ?? null)
  const clinicLabelParts = useClusterLabelParts(clinicId, clinicUnitName)
  const clinicName = clinicLabelParts.primary || null
  const {
    error: hookError,
    activeCode,
    redeemInvite,
  } = useClinicInvites()
  const {
    isScanning,
    error: scanError,
    result: scanResult,
    startScanning,
    stopScanning,
    clearResult,
  } = useBarcodeScanner()

  // QR canvas

  // No cluster switcher lives here. A supervisor holding loans gets one Settings
  // menu row per cluster, and picking a row sets supervisingClinicId before this
  // panel opens — the menu is the switch, so a second one inside the panel would
  // be a competing affordance over the same pointer.

  // Clinic identity edit popover — reached from the card's ellipsis menu.
  const clinicCardRef = useRef<HTMLDivElement>(null)
  const [clinicEditAnchor, setClinicEditAnchor] = useState<DOMRect | null>(null)
  const [clusterMenuRect, setClusterMenuRect] = useState<DOMRect | null>(null)
  const [qrViewOpen, setQrViewOpen] = useState(false)

  // Share QR — hidden high-res canvas drives navigator.share / clipboard.write
  const shareCanvasElRef = useRef<HTMLCanvasElement | null>(null)
  const shareBlobRef = useRef<Blob | null>(null)
  const shareCanvasRef = useCallback((canvas: HTMLCanvasElement | null) => {
    shareCanvasElRef.current = canvas
    shareBlobRef.current = null
    if (!canvas || !activeCode) return
    try {
      bwipjs.toCanvas(canvas, {
        bcid: 'qrcode',
        text: activeCode,
        scale: 8,
        paddingwidth: 4,
        paddingheight: 4,
      })
      canvas.toBlob((blob) => { if (shareCanvasElRef.current === canvas) shareBlobRef.current = blob }, 'image/png')
    } catch {
      // QR render failure is non-critical
    }
  }, [activeCode])

  const handleShareInviteImage = useCallback(() => {
    const shareInviteBlob = async (blob: Blob) => {
      const filename = 'clinic-invite-qr.png'
      const file = new File([blob], filename, { type: 'image/png' })
      try {
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file], title: 'Cluster invite' })
          return
        }
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError') return
      }
      try {
        if (await copyImage(blob, 'QR image copied')) return
      } catch {
        // clipboard image not supported — fall through to download
      }
      downloadBlob(blob, filename)
    }
    const ready = shareBlobRef.current
    if (ready) { void shareInviteBlob(ready); return }
    const canvas = shareCanvasElRef.current
    if (!canvas) return
    canvas.toBlob((blob) => { if (blob) void shareInviteBlob(blob) }, 'image/png')
  }, [])

  // Clinic details
  const [clinicUics, setClinicUics] = useState<string[]>([])
  const [clinicLocation, setClinicLocation] = useState<string | null>(null)
  const [clinicLocationId, setClinicLocationId] = useState<string | null>(null)
  const [clinicAssociatedIds, setClinicAssociatedIds] = useState<string[]>([])
  const [locations, setLocations] = useState<AdminLocation[]>([])

  useEffect(() => { listLocations().then(setLocations) }, [])

  const selectedLocation = useMemo(
    () => locations.find(l => l.id === clinicLocationId) ?? null,
    [locations, clinicLocationId],
  )

  const [error, setError] = useState<string | null>(null)

  // Members. Assigned roster comes from useClinicMedics (RPC-backed); the
  // loaned-in list is a separate query against profile_clinic_loans so that
  // every active loan to this clinic shows up, not just the oldest one
  // dual-written into profiles.surrogate_clinic_id.
  const { medics, loading: medicsLoading, refresh: refreshMedics } = useClinicMedics()
  const { medics: loanedInRaw } = useClinicLoans(clinicId)
  // Sub-cluster (platoon/squad) management — own primary clinic only. The
  // create/rename/delete RPCs target the caller's primary clinic, so this is
  // hidden in a surrogate (loaned) context. See v2/supervisor sub-cluster drawer.
  const { subClusters } = useSubClusters()
  const assignedMembers = useMemo(
    () => medics.filter((m) => !m.clinicId || m.clinicId === clinicId),
    [medics, clinicId],
  )
  const loanedInMembers = useMemo(
    () => loanedInRaw.filter((m) => m.clinicId !== clinicId),
    [loanedInRaw, clinicId],
  )

  // On-call presence used to hang off these roster rows as a per-member toggle, but
  // duty only ever fires through a LINE — the push fan intersects clinics.oncall
  // with the line's routing scope, so a flat cluster toggle could not say who it
  // actually put on duty for what. It now lives on each line (LineOncallRow inside
  // IntakeMintSection's cards, and the member-facing list in messaging settings).
  // This roster manages membership.

  // Roster row — tap the identity area to open the edit popover; the ellipsis
  // carries the same edit plus the removal that used to need a swipe.
  const renderMemberRow = (member: ClinicMedic, subtitle: string) => {
    return (
      <div
        key={member.id}
        data-list-row
        className="w-full flex items-center gap-3 py-3 px-4 hover:bg-secondary/5 transition-all"
      >
        <button
          type="button"
          onClick={() => openMemberPopover(member.id)}
          className="flex items-center gap-3 flex-1 min-w-0 text-left active:scale-95 transition-transform"
        >
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate text-primary">
              {member.rank && <span>{member.rank} </span>}
              {member.lastName}, {member.firstName}
              {member.middleInitial ? ` ${member.middleInitial}.` : ''}
            </p>
            <p className="text-[9pt] text-tertiary truncate">{subtitle}</p>
          </div>
        </button>
        <RowMoreButton onMore={(rect) => setMemberMenu({ rect, member })} />
      </div>
    )
  }

  // ─── Roster wiring (ClusterRosterSection) ─────────────────────────────
  // Sub-unit create/rename/delete RPCs target the caller's PRIMARY clinic, so
  // they're unavailable while operating as a surrogate (loaned) cluster — and
  // the sub-units we hold would belong to the wrong clinic, so we drop the
  // grouping entirely rather than mis-bucket the roster.
  const canManageSubUnits = !!clinicId && isSupervisorRole && !isSurrogateContext

  const loanedInGroup = useMemo<ExtraRosterGroup<ClinicMedic>[]>(
    () => [{ id: LOANED_IN_GROUP, name: 'Loaned in', items: loanedInMembers }],
    [loanedInMembers],
  )

  /** Roster row. The Loaned-in bucket owns its own header, so those rows carry
   *  no redundant "Loaned in" chip. */
  const renderRosterRow = useCallback((member: ClinicMedic, groupId: string) => (
    groupId === LOANED_IN_GROUP
      ? renderMemberRow(member, [member.credential, member.clinicName ? clusterLabelParts(member.clinicId, member.clinicName).primary : null].filter(Boolean).join(' · '))
      : renderMemberRow(member, member.credential || '')
  ), [renderMemberRow])

  // Associated clinic popover
  const [assocPopover, setAssocPopover] = useState<
    | { mode: 'info'; clinic: { clinicId: string; clinicName: string; uics: string[]; location: string | null } }
    | { mode: 'add' }
    | null
  >(null)
  const [assocSaving, setAssocSaving] = useState(false)
  const [confirmDisassociate, setConfirmDisassociate] = useState<{ clinicId: string; clinicName: string } | null>(null)
  const [assocCode, setAssocCode] = useState<string | null>(null)
  const [assocCodeLoading, setAssocCodeLoading] = useState(false)

  // Member popover (tap-to-edit roster row)
  const [memberPopover, setMemberPopover] = useState<{ memberId: string } | null>(null)
  const [memberMenu, setMemberMenu] = useState<{ rect: DOMRect; member: ClinicMedic } | null>(null)
  const [assocMenu, setAssocMenu] = useState<{ rect: DOMRect; clinic: NearbyClinic } | null>(null)

  // Removal target from the roster ellipsis. Loaned-in → end the loan from
  // this clinic; otherwise remove from the cluster (mirrors MemberEditPopover).
  const [removeMemberTarget, setRemoveMemberTarget] = useState<ClinicMedic | null>(null)
  const [removingMember, setRemovingMember] = useState(false)
  const [removeMemberError, setRemoveMemberError] = useState<string | null>(null)

  // Join section
  const [joinCode, setJoinCode] = useState('')
  const [joinFeedback, setJoinFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(null)
  const joinFeedbackTimer = useRef<ReturnType<typeof setTimeout>>(null)
  const [scanning, setScanning] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // ─── Data Loading ──────────────────────────────────────────────────

  useEffect(() => {
    if (!clinicId) return
    getClinicDetails(clinicId).then((details) => {
      setClinicUics(details.uics)
      setClinicLocation(details.location)
      setClinicLocationId(details.location_id)
      setClinicAssociatedIds(details.associatedClinicIds)
    })
  }, [clinicId])


  const showJoinFeedback = useCallback((type: 'error' | 'success', message: string) => {
    if (joinFeedbackTimer.current) clearTimeout(joinFeedbackTimer.current)
    setJoinFeedback({ type, message })
    joinFeedbackTimer.current = setTimeout(() => setJoinFeedback(null), 4_000)
  }, [])

  // ─── QR Rendering ─────────────────────────────────────────────────

  const qrCanvasRef = useCallback((canvas: HTMLCanvasElement | null) => {
    if (!canvas || !activeCode) return
    try {
      bwipjs.toCanvas(canvas, {
        bcid: 'qrcode',
        text: activeCode,
        scale: 6,
        paddingwidth: 2,
        paddingheight: 2,
      })
    } catch {
      // QR render failure is non-critical
    }
  }, [activeCode])

  // ─── Callbacks ────────────────────────────────────────────────────

  const handleCopy = useCallback(() => {
    if (!activeCode) return
    void copyText(activeCode, 'Invite code copied')
  }, [activeCode])

  // ─── Associated clinic popover handlers (immediate save) ──────────

  const closeAssocPopover = useCallback(() => {
    if (scanning) {
      stopScanning()
      setScanning(false)
    }
    setAssocPopover(null)
    setAssocSaving(false)
    setJoinCode('')
    setJoinFeedback(null)
  }, [scanning, stopScanning])

  const dismissAssocPopover = useCallback(() => {
    if (!assocSaving) closeAssocPopover()
  }, [assocSaving, closeAssocPopover])

  const openAssocInfoPopover = useCallback((clinic: { clinicId: string; clinicName: string; uics: string[]; location: string | null }) => {
    setAssocPopover({ mode: 'info', clinic })
    setAssocCode(null)
    setAssocCodeLoading(true)
    getAssociatedClinicCode(clinic.clinicId).then((r) => {
      setAssocCodeLoading(false)
      if (r.success) setAssocCode(r.code)
    })
  }, [])

  const handleCopyAssocCode = useCallback(() => {
    if (!assocCode) return
    void copyText(assocCode, 'Code copied')
  }, [assocCode])

  const openAssocAddPopover = useCallback(() => {
    setAssocPopover({ mode: 'add' })
    setJoinCode('')
    setJoinFeedback(null)
  }, [])

  const redeemAssocCode = useCallback(async (rawCode: string) => {
    const trimmed = rawCode.trim().toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 8)
    if (!trimmed) {
      showJoinFeedback('error', 'Invalid code')
      return
    }
    setAssocSaving(true)
    const result = await redeemInvite(trimmed)
    setAssocSaving(false)
    if (!result.success) {
      showJoinFeedback('error', result.error)
      return
    }
    invalidate('clinics')
    if (clinicId) {
      const d = await getClinicDetails(clinicId)
      setClinicAssociatedIds(d.associatedClinicIds)
      // Drop the freshly-associated cluster from the co-located suggestions.
      listColocatedClinics(clinicId).then((r) => setColocated(r.success ? r.clinics : []))
    }
    refreshMedics()
    closeAssocPopover()
  }, [redeemInvite, showJoinFeedback, clinicId, refreshMedics, closeAssocPopover])

  const handleToggleScan = useCallback(() => {
    if (scanning) {
      setScanning(false)
      stopScanning()
    } else {
      setScanning(true)
      requestAnimationFrame(() => {
        if (videoRef.current) startScanning(videoRef.current)
      })
    }
  }, [scanning, startScanning, stopScanning])

  const handlePhotoUpload = useCallback(() => {
    fileInputRef.current?.click()
  }, [])

  const handleFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0]
      if (!file) return
      e.target.value = ''
      try {
        const { BrowserMultiFormatReader } = await import('@zxing/library')
        const reader = new BrowserMultiFormatReader()
        const img = document.createElement('img')
        const url = URL.createObjectURL(file)
        img.src = url
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve()
          img.onerror = () => reject(new Error('Failed to load image'))
        })
        const result = await reader.decodeFromImage(img)
        URL.revokeObjectURL(url)
        if (result) {
          await redeemAssocCode(result.getText())
        } else {
          showJoinFeedback('error', 'No code found in image')
        }
      } catch {
        showJoinFeedback('error', 'Could not read code from image')
      }
    },
    [redeemAssocCode, showJoinFeedback],
  )

  // Auto-redeem on successful scan
  useEffect(() => {
    if (!scanResult) return
    setScanning(false)
    stopScanning()
    redeemAssocCode(scanResult).finally(() => clearResult())
  }, [scanResult]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleConfirmDisassociate = useCallback(async () => {
    if (!confirmDisassociate || !clinicId) return
    setAssocSaving(true)
    const result = await disassociateClinic(clinicId, confirmDisassociate.clinicId)
    setAssocSaving(false)
    setConfirmDisassociate(null)
    if (!result.success) {
      setError(result.error)
      return
    }
    invalidate('clinics')
    const d = await getClinicDetails(clinicId)
    setClinicAssociatedIds(d.associatedClinicIds)
    refreshMedics()
    closeAssocPopover()
  }, [confirmDisassociate, clinicId, refreshMedics, closeAssocPopover])

  const handleConfirmRemoveMember = useCallback(async () => {
    if (!removeMemberTarget || !clinicId) return
    setRemovingMember(true)
    setRemoveMemberError(null)
    const r = removeMemberTarget.isLoanedIn
      ? await endLoanFromClinic(removeMemberTarget.id, clinicId)
      : await removeSoldierFromClinic(removeMemberTarget.id)
    setRemovingMember(false)
    if (!r.success) {
      setRemoveMemberError(r.error)
      return
    }
    invalidate('users', 'clinics')
    setRemoveMemberTarget(null)
    refreshMedics()
  }, [removeMemberTarget, clinicId, refreshMedics])

  // ─── Member popover wiring (state lives in MemberEditPopover) ─────

  // Add and Edit share one pane/sheet slot — opening one closes the other.
  const openMemberPopover = useCallback((memberId: string) => {
    onAddingMemberChange(false)
    setMemberPopover({ memberId })
  }, [onAddingMemberChange])

  const memberFallback = useMemo(() => {
    if (!memberPopover) return undefined
    const member = medics.find(m => m.id === memberPopover.memberId)
    if (!member) return undefined
    return {
      firstName: member.firstName ?? null,
      lastName: member.lastName ?? null,
      middleInitial: member.middleInitial ?? null,
      credential: member.credential ?? null,
      component: null,
      rank: member.rank ?? null,
      uic: null,
      roles: ['medic'] as ('medic' | 'supervisor' | 'provider')[],
      homeClinicId: member.clinicId ?? null,
      homeClinicName: member.clinicName ?? null,
    }
  }, [memberPopover, medics])

  // ─── Add Member wiring ────────────────────────────────────────────

  // PaneStack: Sheet on mobile, the Settings pane-host card on desktop.
  const openAddMemberPopover = useCallback(() => {
    setMemberPopover(null)
    onAddingMemberChange(true)
  }, [onAddingMemberChange])

  /** Second entry in the roster's ellipsis menu, alongside "New sub-unit". */
  const rosterAddActions = useMemo<ContextMenuItem[]>(
    () => [{ key: 'add-member', label: 'Add member', icon: Plus, onAction: openAddMemberPopover }],
    [openAddMemberPopover],
  )

  const closeAddMemberPopover = useCallback(() => {
    onAddingMemberChange(false)
  }, [onAddingMemberChange])

  // ─── Computed Values ──────────────────────────────────────────────

  // Derive associated clinics from the medics data (the working path)
  // clinicName = display label (nickname for linked clusters); unitName = admin unit name.
  interface NearbyClinic { clinicId: string; clinicName: string; unitName: string | null; count: number; uics: string[]; location: string | null }
  const [nearbyDetails, setNearbyDetails] = useState<Map<string, { name: string | null; uics: string[]; location: string | null }>>(new Map())

  const clusterDirectory = useClusterDirectoryVersion()
  const nearbyClinicMap = useMemo(() => {
    const map = new Map<string, NearbyClinic>()
    // Populate from medics (gives us names + counts)
    for (const m of medics) {
      if (m.clinicId && m.clinicId !== clinicId && m.clinicName) {
        const entry = map.get(m.clinicId)
        if (entry) {
          entry.count++
        } else {
          const details = nearbyDetails.get(m.clinicId)
          const parts = clusterLabelParts(m.clinicId, m.clinicName)
          map.set(m.clinicId, {
            clinicId: m.clinicId,
            clinicName: parts.primary,
            unitName: parts.secondary,
            count: 1,
            uics: details?.uics ?? [],
            location: details?.location ?? null,
          })
        }
      }
    }
    // Ensure every clinic in associated_clinic_ids appears, even with 0 medics
    for (const id of clinicAssociatedIds) {
      if (id !== clinicId && !map.has(id)) {
        const details = nearbyDetails.get(id)
        const parts = clusterLabelParts(id, details?.name)
        map.set(id, {
          clinicId: id,
          clinicName: parts.primary || 'Loading...',
          unitName: parts.secondary,
          count: 0,
          uics: details?.uics ?? [],
          location: details?.location ?? null,
        })
      }
    }
    return [...map.values()]
  }, [medics, clinicId, clinicAssociatedIds, nearbyDetails, clusterDirectory])

  // Fetch UIC/location for each associated clinic
  useEffect(() => {
    const ids = nearbyClinicMap.map((c) => c.clinicId).filter((id) => !nearbyDetails.has(id))
    if (ids.length === 0) return
    Promise.all(ids.map(async (id) => {
      const details = await getClinicDetails(id)
      return [id, details] as const
    })).then((results) => {
      setNearbyDetails((prev) => {
        const next = new Map(prev)
        for (const [id, details] of results) {
          next.set(id, { name: details.name, uics: details.uics, location: details.location })
        }
        return next
      })
    })
  }, [nearbyClinicMap]) // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Co-located clusters (same post, not yet associated) ──────────
  // After a supervisor moves their cluster's location, surface the other
  // clusters at that post as a non-blocking suggestion. Associating still
  // goes through the invite-code exchange — co-location is discovery, not
  // consent — so the banner just routes into that flow.
  const [colocated, setColocated] = useState<ColocatedClinic[]>([])
  const [colocatedDismissedLoc, setColocatedDismissedLoc] = useState<string | null>(null)

  useEffect(() => {
    if (!clinicId || !isSupervisorRole || !clinicLocationId) {
      setColocated([])
      return
    }
    let cancelled = false
    // A dismissal is scoped to the location it was dismissed at, so a later
    // move to a new post re-surfaces the banner.
    try {
      setColocatedDismissedLoc(localStorage.getItem(`beacon:colocatedDismiss:${clinicId}`))
    } catch { /* storage unavailable (private mode) — treat as not dismissed */ }
    listColocatedClinics(clinicId).then((r) => {
      if (cancelled) return
      setColocated(r.success ? r.clinics : [])
    })
    return () => { cancelled = true }
  }, [clinicId, isSupervisorRole, clinicLocationId])

  const dismissColocated = useCallback(() => {
    if (!clinicId || !clinicLocationId) return
    try {
      localStorage.setItem(`beacon:colocatedDismiss:${clinicId}`, clinicLocationId)
    } catch { /* ignore */ }
    setColocatedDismissedLoc(clinicLocationId)
  }, [clinicId, clinicLocationId])

  const showColocatedBanner =
    colocated.length > 0 && !!clinicLocationId && colocatedDismissedLoc !== clinicLocationId

  /** Everything the cluster card does, behind its one ellipsis. */
  const clusterMenuItems = useMemo<ContextMenuItem[]>(() => {
    const items: ContextMenuItem[] = []
    if (isSupervisorRole) {
      items.push({
        key: 'edit',
        label: 'Edit',
        icon: Pencil,
        onAction: () => {
          if (clinicCardRef.current) setClinicEditAnchor(clinicCardRef.current.getBoundingClientRect())
        },
      })
    }
    if (activeCode) {
      items.push({ key: 'qr', label: 'Invite QR', icon: QrCode, onAction: () => setQrViewOpen(true) })
      items.push({ key: 'copy', label: 'Copy invite code', icon: Copy, onAction: handleCopy })
      if (isSupervisorRole) {
        items.push({ key: 'share', label: 'Share QR image', icon: Share2, onAction: handleShareInviteImage })
      }
    }
    return items
  }, [isSupervisorRole, activeCode, handleCopy, handleShareInviteImage])

  const qrScreens: Record<string, StackScreen> = {
    qr: {
      title: 'Invite QR',
      render: () => (
        <div className="px-3 pt-2 pb-4 flex flex-col items-center gap-3">
          <div className="bg-white rounded-xl p-2">
            <canvas ref={qrCanvasRef} className="w-48 h-48 rounded" />
          </div>
          <div className="flex items-center gap-1">
            <span className="text-[10pt] font-mono tracking-[0.2em] text-primary select-all">
              {activeCode}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              aria-label="Copy invite code"
              title="Copy invite code"
              className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 bg-themeblue2/8 text-primary"
            >
              <Copy size={12} />
            </button>
          </div>
        </div>
      ),
    },
  }

  const assocInfo = assocPopover?.mode === 'info' ? assocPopover.clinic : null
  const assocScreens: Record<string, StackScreen> = {
    info: {
      title: assocInfo?.clinicName ?? '',
      footer: assocInfo ? (
        <FooterPill>
          <ActionButton
            icon={Trash2}
            label="Disassociate"
            variant="danger"
            onClick={() => setConfirmDisassociate({
              clinicId: assocInfo.clinicId,
              clinicName: assocInfo.clinicName,
            })}
          />
        </FooterPill>
      ) : undefined,
      render: () => assocInfo ? (
        <div>
          <div className="flex items-center justify-between border-b border-primary/6 px-4 py-3">
            <FieldLabel className="w-20">UICs</FieldLabel>
            <span className="text-sm text-primary truncate ml-3">{assocInfo.uics.join(', ') || '—'}</span>
          </div>
          <div className="flex items-center justify-between border-b border-primary/6 px-4 py-3">
            <FieldLabel className="w-20">Location</FieldLabel>
            <span className="text-sm text-primary truncate ml-3">{assocInfo.location || '—'}</span>
          </div>
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <FieldLabel className="w-20">Code</FieldLabel>
            {assocCodeLoading ? (
              <Skeleton className="h-3 w-24 rounded-full" />
            ) : assocCode ? (
              <button
                type="button"
                onClick={handleCopyAssocCode}
                className="flex items-center gap-2 text-sm font-mono tracking-[0.15em] text-primary hover:text-themeblue3 active:scale-95 transition-all"
              >
                <span>{assocCode}</span>
                <Copy size={14} />
              </button>
            ) : (
              <span className="text-sm text-tertiary">—</span>
            )}
          </div>
        </div>
      ) : null,
    },
    add: {
      title: 'Associate a clinic',
      footer: (
        <FooterPill>
          <ActionButton
            icon={Camera}
            label={scanning ? 'Stop scan' : 'Scan QR'}
            variant={scanning ? 'success' : 'default'}
            onClick={handleToggleScan}
          />
          <ActionButton
            icon={ImagePlus}
            label="Upload"
            onClick={handlePhotoUpload}
          />
        </FooterPill>
      ),
      rightFooter: joinCode && !assocSaving ? (
        <FooterPill side="right">
          <ActionButton
            icon={Check}
            label="Associate"
            variant="confirm"
            onClick={() => redeemAssocCode(joinCode)}
          />
        </FooterPill>
      ) : undefined,
      render: () => (
        <div>
          <div className="flex items-center border-b border-primary/6 px-4 py-3">
            <FieldLabel className="w-20">Code</FieldLabel>
            <input
              type="text"
              value={joinCode}
              onChange={(e) =>
                setJoinCode(e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 8))
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter' && joinCode.length > 0) redeemAssocCode(joinCode)
              }}
              placeholder="Enter invite code"
              maxLength={8}
              className="flex-1 bg-transparent font-mono tracking-[0.15em] text-primary placeholder:font-sans placeholder:tracking-normal placeholder:text-tertiary focus:outline-none text-sm min-w-0"
            />
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />

          {scanning && (
            <div className="px-4 py-3">
              <div className="relative w-full aspect-4/3 rounded-lg overflow-hidden bg-black/5 border border-tertiary/10">
                <video
                  ref={videoRef}
                  className="absolute inset-0 w-full h-full object-cover"
                  playsInline
                  muted
                />
                {!isScanning && !scanError && (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <p className="text-[10pt] text-tertiary">Starting camera…</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {(joinFeedback?.type === 'error' || scanError) && (
            <div className="px-4 py-2">
              <ErrorPill>{joinFeedback?.message || scanError}</ErrorPill>
            </div>
          )}
        </div>
      ),
    },
  }

  return (
    <div className="flex flex-col h-full">
      {/* Two columns once the page is wide: identity, outside contact and
          associations in the aside; the roster and subordinate clusters, which
          grow with headcount, in the main column. The order-* classes keep the
          phone sequence (cluster, contact, roster, subordinates, associated). */}
      <SettingsPage className="flex-1 min-h-0" split={isSupervisorRole && !!clinicId}>
        {(hookError || error) && (
          <SettingsSpan>
            <div className="space-y-2">
              {hookError && <ErrorDisplay message={hookError} />}
              {error && <ErrorDisplay message={error} />}
            </div>
          </SettingsSpan>
        )}

        <SettingsColumn>
        {/* ── Clinic ───────────────────────────────────────────────── */}
        <section className="order-1">
          <PageSectionHeader>Cluster</PageSectionHeader>
          <div className="relative"><SectionCard ref={clinicCardRef}>
            <div data-list-row className="px-4 py-4">
              <div className="flex items-center gap-4">
                <div className="flex-1 min-w-0">
                  <p className="text-base font-semibold text-primary truncate">
                    {clinicName || (
                      <span className="text-tertiary italic">No facility</span>
                    )}
                  </p>
                  {clinicLabelParts.secondary && (
                    <p className="text-[10pt] text-tertiary mt-0.5 truncate">{clinicLabelParts.secondary}</p>
                  )}
                  {/* No headcount here — the Roster below IS the answer, and
                      count indicators are out per USR. Supervisors get the
                      cluster's UIC/location line just beneath instead. */}
                  {!isSupervisorRole && (
                    <p className="text-[10pt] text-tertiary mt-0.5">{profile.uic || 'No UIC'}</p>
                  )}
                  {(clinicUics.length > 0 || selectedLocation || clinicLocation) && (
                    <p className="text-[10pt] text-tertiary mt-0.5 truncate">
                      {[clinicUics.join(', '), selectedLocation ? selectedLocation.display_name : clinicLocation].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  {activeCode && (
                    <p className="text-[9pt] font-mono tracking-[0.2em] text-tertiary select-all mt-2">
                      {activeCode}
                    </p>
                  )}
                </div>
                {clusterMenuItems.length > 0 && (
                  <RowMoreButton onMore={setClusterMenuRect} />
                )}
              </div>
            </div>
            </SectionCard>
            {/* Hidden high-res QR canvas — source for navigator.share / clipboard.write. */}
            {activeCode && <canvas ref={shareCanvasRef} style={{ display: 'none' }} />}
          </div>
        </section>

        {/* ── Outside contact (event intake + allow calls/messaging, dev-wrapped) ── */}
        {clinicId && (
          <div className="order-2">
            <IntakeMintSection clinicId={clinicId} />
          </div>
        )}

        {/* ── Associated ─────────────────────────────────────────── */}
        <section className="order-5">
          <PageSectionHeader trailing={showColocatedBanner ? <span className="w-1.5 h-1.5 rounded-full bg-themered" /> : undefined}>
            Associated
          </PageSectionHeader>
          {showColocatedBanner && (
            <ErrorDisplay
              type="info"
              icon={MapPin}
              className="mb-2"
              onDismiss={dismissColocated}
              message={<>
                  <p className="text-primary leading-snug">
                    {colocated.length === 1 ? '1 cluster is' : `${colocated.length} clusters are`} also at{' '}
                    <span className="font-semibold">
                      {selectedLocation?.display_name || clinicLocation || 'this location'}
                    </span>
                    .
                  </p>
                  <p className="text-[9pt] text-tertiary truncate mt-0.5">
                    {colocated.map((c) => c.name).join(', ')}
                  </p>
                  <button
                    type="button"
                    onClick={openAssocAddPopover}
                    className="mt-2 text-[10pt] font-medium text-themeblue2 active:opacity-70 transition-opacity"
                  >
                    Exchange codes to associate
                  </button>
              </>}
            />
          )}
          <div className="relative"><div className="rounded-xl bg-themewhite2 overflow-hidden">
            <div className="p-2">
              {nearbyClinicMap.length === 0 ? (
                <p className="text-[10pt] text-tertiary py-4 text-center">No associated clusters</p>
              ) : (
                <TileGrid>
                  {nearbyClinicMap.map((clinic) => (
                    <div
                      key={clinic.clinicId}
                      data-list-row
                      className="w-full flex items-center gap-3 py-2 px-2 rounded-lg hover:bg-secondary/5 transition-all"
                    >
                      <button
                        type="button"
                        onClick={() => openAssocInfoPopover(clinic)}
                        className="flex-1 min-w-0 text-left active:scale-95 transition-transform"
                      >
                        <p className="text-sm font-medium text-primary truncate">
                          {clinic.clinicName}
                          <span className="text-tertiary font-normal"> · {clinic.count} personnel</span>
                        </p>
                        {(clinic.unitName || clinic.uics.length > 0 || clinic.location) && (
                          <p className="text-[9pt] text-tertiary truncate">
                            {[clinic.unitName, clinic.uics.join(', '), clinic.location].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </button>
                      <RowMoreButton onMore={(rect) => setAssocMenu({ rect, clinic })} />
                    </div>
                  ))}
                </TileGrid>
              )}
            </div>
            </div>
            <ActionPill shadow="sm" placement="overlay">
              <ActionButton icon={Plus} label="Associate a cluster" onClick={openAssocAddPopover} />
            </ActionPill>
          </div>
        </section>
        </SettingsColumn>

        <SettingsColumn>

        {/* ── Roster (supervisor-gated) ────────────────────────────────────
             ONE section: sub-unit groups (whose ⋯ renames/deletes the sub-unit
             itself) plus a Loaned-in bucket. Replaces the old separate
             "Sub-units" manager card + flat "Users" list — the roster showed
             the groups while the thing that manages them lived elsewhere.
             In a surrogate (loaned) context the sub-unit RPCs target the
             caller's OWN primary clinic, so we pass no sub-units and no
             mutators: the roster degrades to a flat, unmanaged list. */}
        {isSupervisorRole && clinicId && (
          <div className="order-3">
          <ClusterRosterSection
            title="Roster"
            subUnits={canManageSubUnits ? subClusters : NO_SUB_UNITS}
            members={assignedMembers}
            subUnitIdOf={memberSubUnitId}
            extraGroups={loanedInGroup}
            renderItem={renderRosterRow}
            itemsClassName="divide-y divide-primary/5"
            cardClassName="rounded-xl bg-themewhite2 overflow-hidden"
            emptyText="No members assigned"
            className=""
            addActions={rosterAddActions}
            onCreateSubUnit={canManageSubUnits ? async (name) => {
              const r = await createSubCluster(name)
              if (r.success) invalidate('subClusters')
              return r.success
            } : undefined}
            onRenameSubUnit={canManageSubUnits ? async (id, name) => {
              const r = await renameSubCluster(id, name)
              if (r.success) invalidate('subClusters')
              return r.success
            } : undefined}
            onDeleteSubUnit={canManageSubUnits ? async (id) => {
              const r = await deleteSubCluster(id)
              if (r.success) invalidate('subClusters', 'users')
              return r.success
            } : undefined}
            loading={medicsLoading}
          />
          </div>
        )}

        {/* ── Subordinate Clusters (echelon children) — roster mgmt. Renders for the
             operating-as clinic (home OR a loan cluster you supervise); the child RPC
             is subtree-authorized via auth_supervisor_scope_ids, not own-clinic bound,
             and SubordinateClustersManager renders nothing when there are no children
             (or the clinic is out of server scope). ── */}
        {isSupervisorRole && clinicId && (
          <div className="order-4 empty:hidden">
          <SubordinateClustersManager
            clinicId={clinicId}
            isSupervisor={isSupervisorRole}
            currentUserId={user?.id ?? null}
            onSelectChild={onOpenChild}
            activeChildId={activeChildId}
          />
          </div>
        )}
        </SettingsColumn>
      </SettingsPage>

      <AnchoredMenu
        isOpen={!!clusterMenuRect}
        anchorRect={clusterMenuRect}
        layout="list"
        align="right"
        items={clusterMenuItems}
        onClose={() => setClusterMenuRect(null)}
      />

      <PaneStack
        isOpen={qrViewOpen}
        onClose={() => setQrViewOpen(false)}
        initial={{ key: 'qr' }}
        screens={qrScreens}
      />

      <AnchoredMenu
        isOpen={!!assocMenu}
        anchorRect={assocMenu?.rect ?? null}
        layout="list"
        align="right"
        items={assocMenu ? [
          { key: 'details', label: 'Details', icon: Info, onAction: () => openAssocInfoPopover(assocMenu.clinic) },
          {
            key: 'disassociate',
            label: 'Disassociate',
            icon: Unlink,
            destructive: true,
            onAction: () => setConfirmDisassociate({ clinicId: assocMenu.clinic.clinicId, clinicName: assocMenu.clinic.clinicName }),
          },
        ] : []}
        onClose={() => setAssocMenu(null)}
      />

      <AnchoredMenu
        isOpen={!!memberMenu}
        anchorRect={memberMenu?.rect ?? null}
        layout="list"
        align="right"
        items={memberMenu ? [
          { key: 'edit', label: 'Edit', icon: Pencil, onAction: () => openMemberPopover(memberMenu.member.id) },
          ...(memberMenu.member.id === user?.id ? [] : [{
            key: 'remove',
            label: memberMenu.member.isLoanedIn ? 'End loan' : 'Remove from cluster',
            icon: memberMenu.member.isLoanedIn ? Unlink : UserMinus,
            destructive: true,
            onAction: () => setRemoveMemberTarget(memberMenu.member),
          } as ContextMenuItem]),
        ] : []}
        onClose={() => setMemberMenu(null)}
      />

      {/* Clinic identity edit popover — shared with SupervisorDrawer */}
      <ClinicIdentityEditPopover
        isOpen={!!clinicEditAnchor}
        clinicId={clinicId}
        initialName={clinicUnitName ?? ''}
        initialLocation={clinicLocation}
        initialLocationId={clinicLocationId}
        initialUics={clinicUics}
        locations={locations}
        onClose={() => setClinicEditAnchor(null)}
        onSaved={(next) => {
          setClinicUics(next.uics)
          setClinicLocation(next.location)
          setClinicLocationId(next.location_id)
        }}
      />

      {/* Add member — PaneStack (Sheet on mobile, Settings pane-host card on desktop) */}
      <AddMemberPopover
        surface="pane"
        isOpen={addingMember}
        clinicId={clinicId}
        onClose={closeAddMemberPopover}
        onAdded={refreshMedics}
      />

      {/* Member edit — PaneStack (Sheet on mobile, Settings pane-host card on desktop) */}
      <MemberEditPopover
        surface="pane"
        isOpen={!!memberPopover}
        memberId={memberPopover?.memberId ?? null}
        clinicId={clinicId}
        fallbackProfile={memberFallback}
        associatedClinics={nearbyClinicMap}
        loanState={(() => {
          if (!memberPopover) return 'home'
          const m = medics.find(x => x.id === memberPopover.memberId)
          if (!m) return 'home'
          if (m.isLoanedIn) return 'loaned-in'
          if (m.surrogateClinicId) return 'loaned-out'
          return 'home'
        })()}
        onClose={() => setMemberPopover(null)}
        onChanged={refreshMedics}
      />

      {/* Associated clinic popover — info (with delete) or add (code/scan/upload) */}
      <PaneStack
        isOpen={!!assocPopover}
        onClose={dismissAssocPopover}
        initial={{ key: assocPopover?.mode ?? 'add' }}
        screens={assocScreens}
        loading={assocSaving}
      />

      <ConfirmDialog
        visible={!!confirmDisassociate}
        title="Disassociate this cluster?"
        subtitle={confirmDisassociate ? `${confirmDisassociate.clinicName} will no longer be linked to your cluster.` : ''}
        confirmLabel="Disassociate"
        variant="danger"
        processing={assocSaving}
        onConfirm={handleConfirmDisassociate}
        onCancel={() => setConfirmDisassociate(null)}
      />

      {/* Removal confirmation (Users roster). Loaned-in members end the
          loan; everyone else is removed from the cluster. */}
      <ConfirmDialog
        visible={!!removeMemberTarget}
        title={removeMemberTarget?.isLoanedIn ? 'End loan?' : 'Remove from cluster?'}
        subtitle={
          removeMemberError ??
          (removeMemberTarget?.isLoanedIn
            ? 'Sends this member back to their home cluster.'
            : 'They will no longer be associated with this cluster.')
        }
        confirmLabel={removeMemberTarget?.isLoanedIn ? 'End loan' : 'Remove'}
        variant="danger"
        processing={removingMember}
        onConfirm={handleConfirmRemoveMember}
        onCancel={() => { if (!removingMember) { setRemoveMemberTarget(null); setRemoveMemberError(null) } }}
      />
    </div>
  )
}


