import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import type { AdminClinic, AdminUser } from '../../lib/adminService'
import { fetchAllSubClusters, type SubCluster } from '../../lib/subClusterService'
import { useInvalidation } from '../../stores/useInvalidationStore'
import { EmptyState } from '@/Components/primitives/EmptyState'
import { SkeletonRows } from '@/Components/primitives/Skeleton'
import { hasAnyFlag, isFilterActive, matchesFilter, type PeopleFilter } from './AdminPeopleFilter'
import { buildCabinetModel } from './cabinet/cabinetModel'
import { createCabinetEngine, type CabinetEngine, type CabinetHandlers } from './cabinet/cabinetEngine'

export type CabinetPeek = (clinicId: string | null, userId: string | null) => void

interface AdminCabinetProps extends CabinetHandlers {
  users: AdminUser[]
  clinics: AdminClinic[]
  loaded: boolean
  filter: PeopleFilter
  openClinicId: string | null
  activeUserId: string | null
  foot: number
  peekRef: MutableRefObject<CabinetPeek | null>
}

export function AdminCabinet({
  users, clinics, loaded, filter, openClinicId, activeUserId, foot, peekRef, ...handlers
}: AdminCabinetProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<CabinetEngine | null>(null)
  const handlersRef = useRef<CabinetHandlers>(handlers)
  const subClustersGen = useInvalidation('subClusters')
  const [subClusters, setSubClusters] = useState<SubCluster[]>([])

  useEffect(() => { handlersRef.current = handlers })

  useEffect(() => {
    let cancelled = false
    void fetchAllSubClusters().then(res => { if (!cancelled && res.ok) setSubClusters(res.data) })
    return () => { cancelled = true }
  }, [subClustersGen])

  const model = useMemo(() => {
    const now = Date.now()
    return buildCabinetModel(clinics, users, subClusters, u => hasAnyFlag(u, now))
  }, [clinics, users, subClusters])

  const hits = useMemo(() => {
    if (!isFilterActive(filter)) return null
    const now = Date.now()
    return new Set(users.filter(u => matchesFilter(u, filter, now)).map(u => u.id))
  }, [users, filter])

  const trayOn = filter.flags.has('unassigned') || (!!activeUserId && model.looseIds.includes(activeUserId))
  const ready = loaded && clinics.length > 0

  useEffect(() => {
    const host = hostRef.current
    if (!ready || !host) return
    const engine = createCabinetEngine(host, {
      onOpen: id => handlersRef.current.onOpen(id),
      onShut: () => handlersRef.current.onShut(),
      onUser: id => handlersRef.current.onUser(id),
      onCluster: id => handlersRef.current.onCluster(id),
      onMembers: id => handlersRef.current.onMembers(id),
      onTray: () => handlersRef.current.onTray(),
      onBackdrop: () => handlersRef.current.onBackdrop(),
    })
    engineRef.current = engine
    peekRef.current = engine.peek
    return () => {
      engine.destroy()
      engineRef.current = null
      peekRef.current = null
    }
  }, [ready, peekRef])

  useEffect(() => {
    engineRef.current?.sync({ model, openId: openClinicId, userId: activeUserId, hits, trayOn, foot })
  }, [ready, model, openClinicId, activeUserId, hits, trayOn, foot])

  if (!loaded) return <SkeletonRows count={6} variant="text" divided={false} />

  if (clinics.length === 0) {
    return <EmptyState variant="surface" title="No clusters yet" className="h-full justify-center" />
  }

  return (
    <div
      ref={hostRef}
      data-gesture-zone
      className="absolute inset-0 touch-pan-xy overflow-auto overscroll-contain select-none"
      style={{ scrollbarWidth: 'none' }}
    />
  )
}
