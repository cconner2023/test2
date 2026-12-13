import { useEffect, useMemo, useRef, useState } from 'react'
import { Route, Pencil, Trash2, Check, X } from 'lucide-react'
import type { AuditEvent } from '../../lib/auditTypes'
import { getLocalPropertyLocations } from '../../lib/offlineDb'
import { useInvalidation } from '../../stores/useInvalidationStore'
import { useSubjectAudit } from '../../Hooks/useSubjectAudit'
import { DISPATCH_EVENT_TYPES } from '../../lib/dispatchFold'
import { useRecordPreview } from '../Property/RecordPreview'
import { PaneHeader } from '@/Components/primitives/PaneHeader'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { OverlayHeaderMenu } from '@/Components/primitives/OverlayHeaderMenu'
import { LoadingOverlay } from '@/Components/primitives/LoadingOverlay'
import { formatDtg } from '../../Utilities/propertyDates'


interface DispatchExpiryDetailProps {
  dispatchId: string
  subjectId: string
  clinicId: string
  onClose: () => void
}

export function DispatchExpiryDetail({
  dispatchId,
  subjectId,
  clinicId,
  onClose,
}: DispatchExpiryDetailProps) {
  const [event, setEvent] = useState<AuditEvent | null>(null)
  const [vehicleName, setVehicleName] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [editTarget, setEditTarget] = useState<AuditEvent | null>(null)
  const propGen = useInvalidation('properties')
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  const { events: dispatchEvents, loading: auditLoading } = useSubjectAudit(subjectId, clinicId, {
    filter: DISPATCH_EVENT_TYPES,
  })

  useEffect(() => {
    if (auditLoading) { setLoading(true); return }
    setLoading(false)
    const found = dispatchEvents.find((e) => e.id === dispatchId) ?? null
    if (!found) { closeRef.current(); return }
    setEvent(found)
  }, [dispatchId, dispatchEvents, auditLoading])

  useEffect(() => {
    let cancelled = false
    getLocalPropertyLocations(clinicId)
      .then((locs) => {
        if (!cancelled) setVehicleName(locs.find((l) => l.id === subjectId)?.name ?? null)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [clinicId, subjectId, propGen])

  const detail = useMemo(() => {
    const exp = event?.payload?.exp_date
    return typeof exp === 'string' && exp ? `exp ${formatDtg(exp)}` : ''
  }, [event])

  const record = useRecordPreview({
    event: editTarget ?? event,
    onClose: () => setEditTarget(null),
    initialAction: editTarget ? 'edit' : 'view',
    label: vehicleName ?? 'Vehicle',
    detail,
    Icon: Route,
    tint: 'bg-themeblue3/10 text-themeblue2',
    attachInBody: true,
  })

  const editing = !!editTarget

  const menuItems = event ? [
    { key: 'edit', label: 'Edit', icon: Pencil, onAction: () => setEditTarget({ ...event }) },
    { key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onAction: record.requestDelete },
  ] : []

  return (
    <div className="relative flex flex-col flex-1 min-h-0">
      <PaneHeader
        eyebrow={vehicleName ?? undefined}
        title={event ? `Dispatch ${formatDtg(event.occurredAt)}` : 'Dispatch'}
        onBack={editing ? () => setEditTarget(null) : undefined}
        leading={editing ? undefined : <OverlayHeaderMenu align="left" items={menuItems} />}
        actions={
          editing ? (
            <HeaderPill>
              {record.canSave && !record.busy && (
                <PillButton
                  icon={Check}
                  iconSize={18}
                  accent="success"
                  onClick={record.save}
                  label="Save"
                />
              )}
              <PillButton icon={X} iconSize={18} onClick={onClose} label="Close" />
            </HeaderPill>
          ) : (
            <HeaderPill>
              <PillButton icon={X} iconSize={18} onClick={onClose} label="Close" />
            </HeaderPill>
          )
        }
      />

      <div className={`flex-1 min-h-0 overflow-y-auto ${editing ? 'py-1' : ''}`}>
        {record.body}
      </div>

      {record.confirm}

      <LoadingOverlay visible={loading || record.saving} className="rounded-xl" />
    </div>
  )
}
