import { create } from 'zustand'
import type {
  LocalPropertyItem,
  LocalPropertyLocation,
  HolderInfo,
  PropertyItem,
  PropertyLocation,
  VisualFingerprint,
  ItemType,
  UnitOfIssue,
} from '../Types/PropertyTypes'
import { ROOT_LOCATION_NAME } from '../Types/PropertyTypes'
import { useAuthStore } from './useAuthStore'
import { supabase } from '../lib/supabase'
import {
  fetchClinicItems,
  createItem,
  createItemsBatch,
  updateItem,
  deleteItem,
  fetchClinicLocations,
  createLocation,
  createLevel,
  updateLocation,
  deleteLocation,
  fetchSubItems,
  ensureRootLocation,
  ensureMemberLocations,
  healLegacyDefaultZone,
  ensureTurnInZone,
  healReservedZonePlacement,
  persistOwnUnplacedZones,
  updateFingerprint,
  recordExpendedEntry,
  recordPmcs as recordPmcsSvc,
  editPmcsEntry as editPmcsEntrySvc,
  deletePmcsEntry as deletePmcsEntrySvc,
  openDispatch as openDispatchSvc,
  closeDispatch as closeDispatchSvc,
  signOutItems,
  signInReceipt,
  fetchClinicLedger,
  stageTurnIn as stageTurnInSvc,
  verifyTurnIn as verifyTurnInSvc,
  getPendingTurnInDocIds,
  unstageTurnInItem as unstageTurnInItemSvc,
  setTurnInQuantity as setTurnInQuantitySvc,
  deleteTurnInDoc as deleteTurnInDocSvc,
  recordItemSplit,
  recordItemMerge,
} from '../lib/propertyService'
import type { CustodyLedgerEntry } from '../Types/PropertyTypes'
import type { AuditEvent } from '../lib/auditTypes'
import type { PmcsReadings, DispatchOpenInput, DispatchCloseInput } from '../lib/propertyService'
import { setupConnectivityListeners } from '../lib/syncService'
import { getLocalPropertyItems, getLocalPropertyLocations } from '../lib/offlineDb'
import { invalidate, useInvalidationStore } from './useInvalidationStore'
import { createLogger } from '../Utilities/Logger'
import { isLinContainer } from '../Utilities/propertyAuthorized'
import type { ReconcilePlan } from '../Utilities/PropertyCSV'

const logger = createLogger('PropertyStore')

const collectDescendants = (parentId: string, allLocs: LocalPropertyLocation[]): string[] => {
  const children = allLocs.filter(l => l.parent_id === parentId)
  return children.flatMap(c => [c.id, ...collectDescendants(c.id, allLocs)])
}

async function unstageBeforeMove(
  get: () => PropertyState,
  item: LocalPropertyItem,
  nextLocationId: string | null,
): Promise<string | null> {
  const { locations, clinicId } = get()
  const zone = locations.find(l => l.is_turn_in_zone)
  if (!zone || !clinicId || item.location_id !== zone.id || nextLocationId === zone.id) return item.id
  const docId = (await getPendingTurnInDocIds(clinicId)).get(item.id)
  if (!docId) return item.id
  if (!(await get().unstageTurnInItem(docId, item.id))) return null
  const items = get().items
  if (items.some(i => i.id === item.id && !i.deleted_at)) return item.id
  const norm = (s: string | null) => (s ?? '').trim().toLowerCase()
  const source = items.find(i =>
    i.quantity_authorized != null &&
    !i.turned_in_at &&
    !i.deleted_at &&
    norm(i.name) === norm(item.name) &&
    (item.nsn ? i.nsn === item.nsn : !i.nsn)
  )
  return source?.id ?? null
}

interface PropertyState {
  items: LocalPropertyItem[]
  locations: LocalPropertyLocation[]
  holders: Map<string, HolderInfo>
  clinicMembers: HolderInfo[]
  isLoading: boolean
  isSyncing: boolean
  clinicId: string | null

  editingItem: LocalPropertyItem | null
  selectedZoneId: string | null
  rootLocationId: string | null
  defaultLocationId: string | null
  tagVersion: number
  transitionState: 'idle' | 'zooming-in' | 'zooming-out'
  activeLevelByContainer: Record<string, string>

  visibleLocations: () => LocalPropertyLocation[]

  setEditingItem: (item: LocalPropertyItem | null) => void
  selectZone: (zoneId: string | null) => void
  setActiveLevel: (containerId: string, levelId: string) => void
  navigateToPath: (path: string[]) => void
  setRootLocationId: (id: string | null) => void
  setDefaultLocationId: (id: string | null) => void
  bumpTagVersion: () => void
  setTransitionState: (state: 'idle' | 'zooming-in' | 'zooming-out') => void

  init: () => Promise<void>
  provision: () => Promise<string | null>
  addItem: (data: Omit<PropertyItem, 'id' | 'created_at' | 'updated_at' | 'signed_out_external' | 'owner_user_id' | 'quantity_authorized' | 'turned_in_at' | 'item_type' | 'unit_of_issue' | 'pack_size'> & { quantity_authorized?: number | null; item_type?: ItemType; unit_of_issue?: UnitOfIssue | null; pack_size?: number | null }) => Promise<LocalPropertyItem | null>
  editItem: (id: string, updates: Partial<PropertyItem>, opts?: { skipAudit?: boolean }) => Promise<void>
  applyImport: (plan: ReconcilePlan) => Promise<number>
  removeItem: (id: string) => Promise<void>
  removeItemKeepLine: (id: string) => Promise<void>
  addLocation: (data: Omit<PropertyLocation, 'id' | 'created_at' | 'updated_at'>) => Promise<{ success: boolean; location?: LocalPropertyLocation }>
  addLevel: (parentId: string, name: string, ordinal: number) => Promise<LocalPropertyLocation | null>
  editLocation: (id: string, updates: Partial<PropertyLocation>) => Promise<void>
  removeLocation: (id: string) => Promise<void>
  refreshItems: () => Promise<void>
  refreshLocations: () => Promise<void>
  enrollFingerprint: (itemId: string, fingerprint: VisualFingerprint) => Promise<void>
  expendItem: (itemId: string, quantityDelta: number) => Promise<void>
  signOut: (params: { itemIds: string[]; quantities?: Record<string, number>; toHolderId: string | null; externalName: string | null; notes: string | null; moveToZone?: boolean }) => Promise<string | null>
  signIn: (handReceiptId: string, fromHolderId: string | null, itemIds: string[], toLocationId?: string | null) => Promise<boolean>
  stageTurnIn: (itemIds: string[], notes?: string | null) => Promise<string | null>
  verifyTurnIn: (turnInDocId: string, itemIds?: string[]) => Promise<boolean>
  setTurnInQuantity: (turnInDocId: string, itemId: string, quantity: number) => Promise<boolean>
  unstageTurnInItem: (turnInDocId: string, itemId: string) => Promise<boolean>
  deleteTurnInDoc: (turnInDocId: string) => Promise<boolean>
  fetchLedger: () => Promise<CustodyLedgerEntry[]>
  splitItem: (itemId: string, qty: number, targetLocationId: string | null) => Promise<void>
  mergeItems: (sourceId: string, targetId: string) => Promise<void>
  undoLastEvent: (itemId: string, head: AuditEvent) => Promise<void>
  recordPmcs: (subjectType: 'item' | 'location', subjectId: string, readings?: PmcsReadings) => Promise<boolean>
  editPmcsEntry: (eventId: string, payload: Record<string, unknown>) => Promise<boolean>
  deletePmcsEntry: (eventId: string) => Promise<boolean>
  openDispatch: (subjectId: string, input: DispatchOpenInput) => Promise<string | null>
  closeDispatch: (subjectId: string, input: DispatchCloseInput) => Promise<boolean>
}

function mergeById<T extends { id: string }>(prev: T[], next: T[], place: 'start' | 'end'): T[] {
  if (next.length === 0) return prev
  const ids = new Set(next.map((r) => r.id))
  const kept = prev.some((r) => ids.has(r.id)) ? prev.filter((r) => !ids.has(r.id)) : prev
  return place === 'start' ? [...next, ...kept] : [...kept, ...next]
}

let cleanupListeners: (() => void) | null = null
let provisionInFlight: Promise<string | null> | null = null
let cleanupInvalidation: (() => void) | null = null

export const usePropertyStore = create<PropertyState>((set, get) => ({
  items: [],
  locations: [],
  holders: new Map(),
  clinicMembers: [],
  isLoading: false,
  isSyncing: false,
  clinicId: null,

  editingItem: null,
  selectedZoneId: null,
  rootLocationId: null,
  defaultLocationId: null,
  tagVersion: 0,
  transitionState: 'idle',
  activeLevelByContainer: {},

  visibleLocations: () => {
    return get().locations.filter(l => l.name !== ROOT_LOCATION_NAME)
  },

  setEditingItem: (item) => set({ editingItem: item }),
  selectZone: (zoneId) => set({ selectedZoneId: zoneId }),
  setActiveLevel: (containerId, levelId) =>
    set((state) => ({ activeLevelByContainer: { ...state.activeLevelByContainer, [containerId]: levelId } })),

  navigateToPath: (path) => set({
    selectedZoneId: path[path.length - 1] ?? null,
  }),

  setRootLocationId: (id) => set({ rootLocationId: id }),
  setDefaultLocationId: (id) => set({ defaultLocationId: id }),
  bumpTagVersion: () => set((state) => ({ tagVersion: state.tagVersion + 1 })),
  setTransitionState: (state) => set({ transitionState: state }),

  init: async () => {
    const user = useAuthStore.getState().user
    if (!user) return

    set({ isLoading: true })

    try {
      let clinicId = useAuthStore.getState().clinicId ?? null
      if (!clinicId) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('clinic_id')
          .eq('id', user.id)
          .maybeSingle()
        clinicId = profile?.clinic_id ?? null
      }
      if (!clinicId) {
        logger.warn('No clinic_id found for user')
        set({ isLoading: false })
        return
      }

      const clinicChanged = get().clinicId !== clinicId
      set({ clinicId, activeLevelByContainer: {}, ...(clinicChanged ? { rootLocationId: null } : {}) })

      const [items, locations, holdersResult] = await Promise.all([
        fetchClinicItems(clinicId),
        fetchClinicLocations(clinicId),
        supabase
          .from('profiles')
          .select('id, rank, first_name, last_name, sub_cluster_id')
          .eq('clinic_id', clinicId),
      ])

      const holderMap = new Map<string, HolderInfo>()
      const memberList: HolderInfo[] = []
      if (holdersResult.data) {
        for (const p of holdersResult.data) {
          const info: HolderInfo = {
            id: p.id,
            rank: p.rank,
            firstName: p.first_name,
            lastName: p.last_name,
            displayName: [p.rank, p.last_name, p.first_name].filter(Boolean).join(' '),
            subClusterId: p.sub_cluster_id ?? null,
          }
          holderMap.set(p.id, info)
          memberList.push(info)
        }
      }

      set({
        items,
        locations,
        holders: holderMap,
        clinicMembers: memberList,
      })

      if (items.length > 0 || locations.length > 0) {
        await get().provision()
      } else {
        set({ rootLocationId: null, isLoading: false })
      }

      if (cleanupListeners) {
        cleanupListeners()
        cleanupListeners = null
      }

      cleanupListeners = setupConnectivityListeners(user.id, {
        clinicId,
        onSyncStart: () => set({ isSyncing: true }),
        onSyncComplete: () => set({ isSyncing: false }),
      })

      if (cleanupInvalidation) { cleanupInvalidation(); cleanupInvalidation = null }
      let lastGen = useInvalidationStore.getState().generations.properties
      cleanupInvalidation = useInvalidationStore.subscribe((s) => {
        const g = s.generations.properties
        if (g === lastGen) return
        lastGen = g
        const cId = get().clinicId
        if (!cId) return
        void Promise.all([getLocalPropertyItems(cId), getLocalPropertyLocations(cId)])
          .then(([items, locations]) => {
            set({ items, locations })
            if (!get().rootLocationId && (items.length > 0 || locations.length > 0)) void get().provision()
          })
          .catch(() => {})
      })
    } catch (err) {
      logger.warn('Property store init failed:', err)
      set({ isLoading: false })
    }
  },

  provision: async () => {
    const existing = get().rootLocationId
    if (existing) return existing
    if (provisionInFlight) return provisionInFlight
    const user = useAuthStore.getState().user
    const { clinicId } = get()
    if (!user || !clinicId) return null
    provisionInFlight = (async () => {
      try {
        const rootLoc = await ensureRootLocation(clinicId, user.id)
        if (get().clinicId !== clinicId) return null
        set({ rootLocationId: rootLoc.id })
        await ensureMemberLocations(clinicId, user.id, get().clinicMembers, rootLoc.id)
        await healLegacyDefaultZone(clinicId, user.id)
        await ensureTurnInZone(clinicId, user.id)
        await healReservedZonePlacement(clinicId, user.id, rootLoc.id)
        await persistOwnUnplacedZones(clinicId, user.id)
        const fresh = await fetchClinicLocations(clinicId)
        if (get().clinicId !== clinicId) return null
        set({ locations: fresh, isLoading: false })
        return rootLoc.id
      } catch (err) {
        logger.warn('Property provision failed:', err)
        set({ isLoading: false })
        return null
      } finally {
        provisionInFlight = null
      }
    })()
    return provisionInFlight
  },

  addItem: async (data) => {
    const user = useAuthStore.getState().user
    if (!user) return null

    await get().provision()
    const result = await createItem(data, user.id)
    if (result.success) {
      set({ items: mergeById(get().items, [result.item], 'start') })
      return result.item
    }
    return null
  },

  editItem: async (id, updates, opts) => {
    const user = useAuthStore.getState().user
    if (!user) return

    if (updates.location_id !== undefined) {
      const current = get().items.find(i => i.id === id)
      if (current && (await unstageBeforeMove(get, current, updates.location_id ?? null)) !== id) return
    }

    const result = await updateItem(id, updates, user.id, opts)
    if (result.success) {
      set({ items: get().items.map(i => i.id === id ? result.item : i) })
    }
  },

  applyImport: async (plan) => {
    const user = useAuthStore.getState().user
    if (!user) return 0
    await get().provision()
    const { clinicId, locations, items } = get()
    if (!clinicId) return 0

    const visibleLocs = locations.filter(l => l.name !== ROOT_LOCATION_NAME && !l.is_turn_in_zone)
    const locMap = new Map<string, string>()
    for (const l of visibleLocs) locMap.set(l.name.toLowerCase(), l.id)
    const neededNames = [...new Set(
      [...plan.creates, ...plan.updates].filter(r => !r.locationId).map(r => r.location.trim()).filter(n => n !== '' && !locMap.has(n.toLowerCase()))
    )]
    const newLocations: LocalPropertyLocation[] = []
    for (const name of neededNames) {
      const res = await createLocation(
        { clinic_id: clinicId, parent_id: null, name, photo_data: null, holder_user_id: null, created_by: '' },
        user.id,
      )
      if (res.success && res.location) {
        locMap.set(name.toLowerCase(), res.location.id)
        newLocations.push(res.location)
      }
    }

    const containerMap = new Map<string, string>()
    for (const it of items) {
      if (!it.deleted_at && !it.turned_in_at && isLinContainer(it) && it.lin) {
        containerMap.set(it.lin.trim().toLowerCase(), it.id)
      }
    }
    const containerRows = await createItemsBatch(
      plan.linContainers.map(lin => ({
        clinic_id: clinicId, name: plan.linNames[lin] ?? lin, nomenclature: null, nsn: null, lin,
        condition_code: 'serviceable' as const, location_id: null, current_holder_id: null,
        parent_item_id: null, expiry_date: null, notes: null, is_serialized: false, serial_number: null,
        quantity: 0, location_tag_id: null, photo_url: null, visual_fingerprint: null, sub_cluster_id: null,
        quantity_authorized: null, item_type: 'DI' as const, unit_of_issue: null, pack_size: null,
      })),
      user.id,
    )
    plan.linContainers.forEach((lin, i) => {
      const c = containerRows[i]
      if (c) containerMap.set(lin.trim().toLowerCase(), c.id)
    })

    const createRows = await createItemsBatch(
      plan.creates.map(row => {
        const locationId = row.locationId ?? (row.location.trim() ? (locMap.get(row.location.trim().toLowerCase()) ?? null) : null)
        const parentId = row.lin.trim() ? (containerMap.get(row.lin.trim().toLowerCase()) ?? null) : null
        return {
          clinic_id: clinicId, name: row.name, nomenclature: row.nomenclature || null, nsn: row.nsn || null,
          lin: row.lin || null, condition_code: 'serviceable' as const, location_id: locationId,
          current_holder_id: null, parent_item_id: parentId, expiry_date: row.expiryDate?.trim() || null, notes: null,
          is_serialized: row.itemType === 'SI' || !!row.serialNumber.trim(),
          serial_number: row.serialNumber || null, quantity: row.quantity, location_tag_id: null,
          photo_url: null, visual_fingerprint: null, sub_cluster_id: null,
          quantity_authorized: row.quantityAuthorized, item_type: row.itemType ?? undefined,
          unit_of_issue: row.unitOfIssue, pack_size: row.packSize,
        }
      }),
      user.id,
    )

    const updatedById = new Map<string, LocalPropertyItem>()
    for (const m of plan.merges) {
      const res = await updateItem(m.itemId, {
        ...(m.qtyChanged ? { quantity: m.newQty } : {}),
        ...(m.authChanged ? { quantity_authorized: m.newAuth } : {}),
      }, user.id)
      if (res.success) updatedById.set(m.itemId, res.item)
    }
    for (const d of plan.deauthorizes) {
      const res = await updateItem(d.itemId, { quantity_authorized: null }, user.id)
      if (res.success) updatedById.set(d.itemId, res.item)
    }

    const itemById = new Map(items.map(i => [i.id, i]))
    const onDemandContainers: LocalPropertyItem[] = []
    let updateCount = 0
    for (const u of plan.updates) {
      if (!u.itemId) continue
      const cur = itemById.get(u.itemId)
      if (!cur) continue
      const patch: Partial<PropertyItem> = {}

      if (cur.name !== u.name) patch.name = u.name
      if ((cur.nomenclature ?? null) !== (u.nomenclature || null)) patch.nomenclature = u.nomenclature || null
      if ((cur.nsn ?? null) !== (u.nsn || null)) patch.nsn = u.nsn || null

      const curLin = cur.lin ?? null
      const newLin = u.lin.trim() || null
      if (curLin !== newLin) {
        patch.lin = newLin
        let parentId: string | null = null
        if (newLin) {
          parentId = containerMap.get(newLin.toLowerCase()) ?? null
          if (!parentId) {
            const [c] = await createItemsBatch([{
              clinic_id: clinicId, name: newLin, nomenclature: null, nsn: null, lin: newLin,
              condition_code: 'serviceable' as const, location_id: null, current_holder_id: null,
              parent_item_id: null, expiry_date: null, notes: null, is_serialized: false, serial_number: null,
              quantity: 0, location_tag_id: null, photo_url: null, visual_fingerprint: null, sub_cluster_id: null,
              quantity_authorized: null, item_type: 'DI' as const, unit_of_issue: null, pack_size: null,
            }], user.id)
            if (c) { parentId = c.id; containerMap.set(newLin.toLowerCase(), c.id); onDemandContainers.push(c) }
          }
        }
        patch.parent_item_id = parentId
      }

      const locId = u.locationId ?? (u.location.trim() ? (locMap.get(u.location.trim().toLowerCase()) ?? null) : null)
      if ((cur.location_id ?? null) !== locId) patch.location_id = locId

      const isSerial = u.itemType === 'SI' || !!u.serialNumber.trim()
      if (!!cur.is_serialized !== isSerial) patch.is_serialized = isSerial
      if ((cur.serial_number ?? null) !== (u.serialNumber || null)) patch.serial_number = u.serialNumber || null
      if (cur.quantity !== u.quantity) patch.quantity = u.quantity
      if ((cur.quantity_authorized ?? null) !== (u.quantityAuthorized ?? null)) patch.quantity_authorized = u.quantityAuthorized ?? null
      if ((cur.expiry_date ?? null) !== (u.expiryDate?.trim() || null)) patch.expiry_date = u.expiryDate?.trim() || null
      if (u.itemType && u.itemType !== cur.item_type) patch.item_type = u.itemType
      if ((cur.unit_of_issue ?? null) !== (u.unitOfIssue ?? null)) patch.unit_of_issue = u.unitOfIssue ?? null
      if ((cur.pack_size ?? null) !== (u.packSize ?? null)) patch.pack_size = u.packSize ?? null

      if (Object.keys(patch).length === 0) continue
      const res = await updateItem(u.itemId, patch, user.id)
      if (res.success) { updatedById.set(u.itemId, res.item); updateCount++ }
    }

    set(s => ({
      locations: mergeById(s.locations, newLocations, 'end'),
      items: mergeById(
        s.items.map(i => updatedById.get(i.id) ?? i),
        [...containerRows, ...onDemandContainers, ...createRows],
        'start',
      ),
    }))

    return plan.linContainers.length + plan.creates.length + plan.merges.length + plan.deauthorizes.length + updateCount
  },

  recordPmcs: async (subjectType, subjectId, readings) => {
    const user = useAuthStore.getState().user
    const clinicId = get().clinicId
    if (!user || !clinicId) return false

    const result = await recordPmcsSvc(subjectType, subjectId, clinicId, user.id, readings)
    if (result.success) invalidate('properties')
    return result.success
  },

  editPmcsEntry: async (eventId, payload) => {
    const user = useAuthStore.getState().user
    if (!user) return false

    const result = await editPmcsEntrySvc(eventId, payload, user.id)
    if (result.success) invalidate('properties')
    return result.success
  },

  deletePmcsEntry: async (eventId) => {
    const user = useAuthStore.getState().user
    if (!user) return false

    const result = await deletePmcsEntrySvc(eventId, user.id)
    if (result.success) invalidate('properties')
    return result.success
  },

  openDispatch: async (subjectId, input) => {
    const user = useAuthStore.getState().user
    const clinicId = get().clinicId
    if (!user || !clinicId) return null

    const result = await openDispatchSvc(subjectId, clinicId, user.id, input)
    if (result.success) invalidate('properties')
    return result.success ? result.dispatchId : null
  },

  closeDispatch: async (subjectId, input) => {
    const user = useAuthStore.getState().user
    const clinicId = get().clinicId
    if (!user || !clinicId) return false

    const result = await closeDispatchSvc(subjectId, clinicId, user.id, input)
    if (result.success) invalidate('properties')
    return result.success
  },

  removeItem: async (id) => {
    const user = useAuthStore.getState().user
    if (!user) return

    const children = await fetchSubItems(id)
    const childIds = new Set(children.map(c => c.id))

    const result = await deleteItem(id, user.id)
    if (result.success) {
      for (const child of children) {
        await deleteItem(child.id, user.id)
      }
      set({ items: get().items.filter(i => i.id !== id && !childIds.has(i.id)) })
    }
  },

  removeItemKeepLine: async (id) => {
    const item = get().items.find(i => i.id === id)
    if (item?.quantity_authorized != null) {
      const line = await get().addItem({
        clinic_id: item.clinic_id,
        name: item.name,
        nomenclature: item.nomenclature,
        nsn: item.nsn,
        lin: item.lin,
        serial_number: null,
        quantity: 0,
        is_serialized: false,
        condition_code: 'serviceable',
        parent_item_id: item.parent_item_id,
        location_id: null,
        current_holder_id: null,
        location_tag_id: null,
        photo_url: null,
        visual_fingerprint: null,
        expiry_date: null,
        notes: null,
        sub_cluster_id: item.sub_cluster_id ?? null,
        quantity_authorized: item.quantity_authorized,
        item_type: item.item_type,
        unit_of_issue: item.unit_of_issue,
        pack_size: item.pack_size,
      })
      if (!line) return
    }
    await get().removeItem(id)
  },

  addLocation: async (data) => {
    const user = useAuthStore.getState().user
    if (!user) return { success: false }

    await get().provision()
    const result = await createLocation(data, user.id)
    if (result.success) {
      set({ locations: mergeById(get().locations, [result.location], 'end') })
      return { success: true, location: result.location }
    }
    return { success: false }
  },

  addLevel: async (parentId, name, ordinal) => {
    const user = useAuthStore.getState().user
    const { clinicId } = get()
    if (!user || !clinicId) return null

    await get().provision()

    const result = await createLevel(clinicId, user.id, parentId, name, ordinal)
    if (result.success) {
      set({ locations: mergeById(get().locations, [result.location], 'end'), tagVersion: get().tagVersion + 1 })
      return result.location
    }
    return null
  },

  editLocation: async (id, updates) => {
    const user = useAuthStore.getState().user
    if (!user) return

    const result = await updateLocation(id, updates, user.id)
    if (result.success) {
      set({
        locations: get().locations.map(l =>
          l.id === id ? { ...l, ...updates, updated_at: new Date().toISOString(), _sync_status: 'pending' as const } : l
        ),
      })

      if (updates.name) set((state) => ({ tagVersion: state.tagVersion + 1 }))
    }
  },

  removeLocation: async (id) => {
    const user = useAuthStore.getState().user
    if (!user) return

    const allLocs = get().locations

    if (allLocs.find(l => l.id === id)?.is_turn_in_zone) return
    const defaultZoneIds = new Set(allLocs.filter(l => l.is_turn_in_zone).map(l => l.id))

    const descendantIds = collectDescendants(id, allLocs)
    const allRemovedIds = new Set([id, ...descendantIds])

    for (const locId of allRemovedIds) {
      if (defaultZoneIds.has(locId)) continue
      await deleteLocation(locId, user.id)
    }

    const shadows = get().items.filter(
      (i) =>
        (i.represents_location_id && allRemovedIds.has(i.represents_location_id)) ||
        (i.location_id && allRemovedIds.has(i.location_id) && isLinContainer(i)),
    )
    for (const shadow of shadows) {
      for (const comp of get().items.filter((i) => i.parent_item_id === shadow.id)) {
        await get().editItem(comp.id, { parent_item_id: null, quantity_authorized: null })
      }
      await get().removeItem(shadow.id)
    }

    const currentItems = get().items
    const updatedItems = currentItems.map(item => {
      if (item.location_id && allRemovedIds.has(item.location_id)) {
        return { ...item, location_id: null }
      }
      return item
    })

    set({
      locations: get().locations.filter(l => !allRemovedIds.has(l.id)),
      items: updatedItems,
      tagVersion: get().tagVersion + 1,
    })
  },

  refreshItems: async () => {
    const { clinicId } = get()
    if (!clinicId) return
    const items = await fetchClinicItems(clinicId)
    set({ items })
  },

  refreshLocations: async () => {
    const { clinicId } = get()
    if (!clinicId) return
    const locations = await fetchClinicLocations(clinicId)
    set({ locations })
  },

  enrollFingerprint: async (itemId, fingerprint) => {
    const user = useAuthStore.getState().user
    if (!user) return

    const result = await updateFingerprint(itemId, fingerprint, user.id)
    if (result.success) {
      set({ items: get().items.map(i => i.id === itemId ? result.item : i) })
    }
  },

  expendItem: async (itemId, quantityDelta) => {
    const user = useAuthStore.getState().user
    if (!user) return

    const { clinicId, items } = get()
    if (!clinicId) return

    const item = items.find(i => i.id === itemId)
    if (!item) return

    const newQty = Math.max(0, item.quantity - quantityDelta)
    await get().editItem(itemId, { quantity: newQty }, { skipAudit: true })

    await recordExpendedEntry(itemId, quantityDelta, clinicId, user.id)
    invalidate('properties')
  },

  signOut: async (params) => {
    const user = useAuthStore.getState().user
    const { clinicId } = get()
    if (!user || !clinicId) return null

    const result = await signOutItems(
      { ...params, clinicId, fromHolderId: user.id },
      user.id,
    )
    if (!result.success) return null

    invalidate('properties')
    await get().refreshItems()
    return result.handReceiptId
  },

  signIn: async (handReceiptId, fromHolderId, itemIds, toLocationId) => {
    const user = useAuthStore.getState().user
    const { clinicId } = get()
    if (!user || !clinicId) return false

    const result = await signInReceipt(handReceiptId, clinicId, fromHolderId, itemIds, user.id, toLocationId)
    if (!result.success) return false

    invalidate('properties')
    await get().refreshItems()
    return true
  },

  fetchLedger: async () => {
    const { clinicId } = get()
    if (!clinicId) return []
    return fetchClinicLedger(clinicId)
  },

  stageTurnIn: async (itemIds, notes) => {
    const user = useAuthStore.getState().user
    const { clinicId } = get()
    if (!user || !clinicId) return null

    const result = await stageTurnInSvc({ itemIds, clinicId, fromHolderId: user.id, notes: notes ?? null }, user.id)
    if (!result.success) return null

    invalidate('properties')
    await get().refreshItems()
    get().bumpTagVersion()
    return result.turnInDocId
  },

  verifyTurnIn: async (turnInDocId, itemIds) => {
    const user = useAuthStore.getState().user
    const { clinicId } = get()
    if (!user || !clinicId) return false

    const result = await verifyTurnInSvc(turnInDocId, clinicId, user.id, itemIds)
    if (!result.success) return false

    invalidate('properties')
    await get().refreshItems()
    get().bumpTagVersion()
    return true
  },

  setTurnInQuantity: async (turnInDocId, itemId, quantity) => {
    const user = useAuthStore.getState().user
    const { clinicId } = get()
    if (!user || !clinicId) return false

    const result = await setTurnInQuantitySvc(turnInDocId, itemId, quantity, clinicId, user.id)
    if (!result.success) return false

    invalidate('properties')
    await get().refreshItems()
    return true
  },

  unstageTurnInItem: async (turnInDocId, itemId) => {
    const user = useAuthStore.getState().user
    const { clinicId } = get()
    if (!user || !clinicId) return false

    const result = await unstageTurnInItemSvc(turnInDocId, itemId, clinicId, user.id)
    if (!result.success) return false

    invalidate('properties')
    await get().refreshItems()
    get().bumpTagVersion()
    return true
  },

  deleteTurnInDoc: async (turnInDocId) => {
    const user = useAuthStore.getState().user
    const { clinicId } = get()
    if (!user || !clinicId) return false

    const result = await deleteTurnInDocSvc(turnInDocId, clinicId, user.id)
    if (!result.success) return false

    invalidate('properties')
    return true
  },

  splitItem: async (itemId, qty, targetLocationId) => {
    const user = useAuthStore.getState().user
    if (!user) return

    const staged = get().items.find(i => i.id === itemId)
    if (!staged || staged.is_serialized) return

    const sourceId = await unstageBeforeMove(get, staged, targetLocationId)
    if (!sourceId) return
    const items = get().items
    const source = items.find(i => i.id === sourceId)
    if (!source || source.is_serialized || source.quantity < 1) return

    const clampedQty = Math.max(1, Math.min(qty, source.quantity))
    const isFull = clampedQty >= source.quantity

    const match = items.find(i =>
      i.id !== sourceId &&
      !i.is_serialized &&
      i.location_id === targetLocationId &&
      i.name.toLowerCase() === source.name.toLowerCase() &&
      (source.nsn ? i.nsn === source.nsn : !i.nsn)
    )

    if (isFull && !match) {
      await get().editItem(sourceId, { location_id: targetLocationId })
      return
    }

    if (isFull && match) {
      await get().editItem(match.id, { quantity: match.quantity + source.quantity }, { skipAudit: true })
      await recordItemMerge(match.id, source.name, source.quantity, source.clinic_id, user.id)
      await get().removeItem(sourceId)
      invalidate('properties')
      return
    }

    let destId: string
    if (match) {
      await get().editItem(match.id, { quantity: match.quantity + clampedQty }, { skipAudit: true })
      destId = match.id
    } else {
      const created = await get().addItem({
        clinic_id: source.clinic_id,
        name: source.name,
        nomenclature: source.nomenclature,
        nsn: source.nsn,
        lin: source.lin,
        serial_number: null,
        quantity: clampedQty,
        is_serialized: false,
        condition_code: source.condition_code,
        parent_item_id: source.parent_item_id,
        location_id: targetLocationId,
        current_holder_id: source.current_holder_id,
        location_tag_id: null,
        photo_url: source.photo_url,
        visual_fingerprint: null,
        expiry_date: source.expiry_date,
        notes: source.notes,
        item_type: source.item_type,
        unit_of_issue: source.unit_of_issue,
        pack_size: source.pack_size,
      })
      if (!created) return
      destId = created.id
    }
    await get().editItem(sourceId, { quantity: source.quantity - clampedQty }, { skipAudit: true })
    await recordItemSplit(sourceId, destId, clampedQty, source.clinic_id, user.id)
    invalidate('properties')
  },

  mergeItems: async (sourceId, targetId) => {
    const user = useAuthStore.getState().user
    if (!user) return
    const { items } = get()
    const source = items.find(i => i.id === sourceId)
    const target = items.find(i => i.id === targetId)
    if (!source || !target || source.is_serialized || target.is_serialized) return

    await get().editItem(targetId, { quantity: target.quantity + source.quantity }, { skipAudit: true })
    await recordItemMerge(targetId, source.name, source.quantity, target.clinic_id, user.id)
    await get().removeItem(sourceId)
    invalidate('properties')
  },

  undoLastEvent: async (itemId, head) => {
    const user = useAuthStore.getState().user
    if (!user) return
    const p = head.payload ?? {}

    switch (head.eventType) {
      case 'item.moved':
        await get().editItem(itemId, { location_id: (p.from_location_id as string | null) ?? null })
        break
      case 'item.assigned':
        await get().editItem(itemId, { current_holder_id: (p.from_holder_id as string | null) ?? null })
        break
      case 'item.edited': {
        const changes = p.changes as Record<string, { from: unknown }> | undefined
        if (!changes) return
        const updates: Record<string, unknown> = {}
        for (const [field, v] of Object.entries(changes)) updates[field] = v.from
        await get().editItem(itemId, updates as Partial<PropertyItem>)
        break
      }
      case 'item.split': {
        const destId = p.to_item_id as string | undefined
        const qty = typeof p.quantity === 'number' ? p.quantity : 0
        if (!destId || qty <= 0) return
        const { items } = get()
        const source = items.find(i => i.id === itemId)
        const dest = items.find(i => i.id === destId)
        if (!source) return
        await get().editItem(itemId, { quantity: source.quantity + qty }, { skipAudit: true })
        if (dest) {
          if (dest.quantity - qty <= 0) await get().removeItem(destId)
          else await get().editItem(destId, { quantity: dest.quantity - qty }, { skipAudit: true })
        }
        await recordItemMerge(itemId, dest?.name ?? source.name, qty, source.clinic_id, user.id)
        break
      }
      default:
        return
    }
    invalidate('properties')
  },
}))
