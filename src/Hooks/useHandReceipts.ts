import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { fetchClinicLedger } from '../lib/propertyService'
import { getLocalPropertyItems, getLocalPropertyLocations } from '../lib/offlineDb'
import { usePropertyStore } from '../stores/usePropertyStore'
import { groupHandReceipts, groupTurnIns, type TurnInFold } from '../Utilities/handReceipts'
import { isLinContainer, isAuthTarget, isZoneShadow } from '../Utilities/propertyAuthorized'
import { useInvalidation } from '../stores/useInvalidationStore'
import type { CustodyLedgerEntry, HandReceipt, HolderInfo, PropertyItem } from '../Types/PropertyTypes'

const rosterCache = new Map<string, { gen: number; map: Map<string, HolderInfo> }>()

async function loadClinicRoster(clinicId: string, usersGen: number): Promise<Map<string, HolderInfo>> {
  const cached = rosterCache.get(clinicId)
  if (cached && cached.gen === usersGen) return cached.map

  const { data } = await supabase
    .from('profiles')
    .select('id, rank, first_name, last_name')
    .eq('clinic_id', clinicId)

  const map = new Map<string, HolderInfo>()
  for (const p of data ?? []) {
    map.set(p.id, {
      id: p.id,
      rank: p.rank,
      firstName: p.first_name,
      lastName: p.last_name,
      displayName: [p.rank, p.last_name, p.first_name].filter(Boolean).join(' '),
    })
  }
  if (map.size === 0) {
    for (const [id, info] of usePropertyStore.getState().holders) map.set(id, info)
    return map
  }
  rosterCache.set(clinicId, { gen: usersGen, map })
  return map
}

export type ReceiptItem = Pick<
  PropertyItem,
  'id' | 'name' | 'nomenclature' | 'nsn' | 'serial_number' | 'location_id' | 'quantity' | 'expiry_date' | 'turned_in_at' | 'sub_cluster_id' | 'is_serialized' | 'unit_of_issue'
>

export interface HandReceiptData {
  receipts: HandReceipt[]
  turnIns: TurnInFold
  itemsById: Map<string, ReceiptItem>
  locationNameById: Map<string, string>
  membersById: Map<string, HolderInfo>
  loading: boolean
  refetch: () => void
}

export function useHandReceipts(clinicId?: string | null): HandReceiptData {
  const propertiesGen = useInvalidation('properties')
  const usersGen = useInvalidation('users')
  const [receipts, setReceipts] = useState<HandReceipt[]>([])
  const [turnIns, setTurnIns] = useState<TurnInFold>({ pending: [], history: [] })
  const [itemsById, setItemsById] = useState<Map<string, ReceiptItem>>(new Map())
  const [locationNameById, setLocationNameById] = useState<Map<string, string>>(new Map())
  const [membersById, setMembersById] = useState<Map<string, HolderInfo>>(new Map())
  const [loading, setLoading] = useState(false)
  const [tick, setTick] = useState(0)
  const refetch = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    if (!clinicId) {
      setReceipts([])
      setTurnIns({ pending: [], history: [] })
      setItemsById(new Map())
      setLocationNameById(new Map())
      setMembersById(new Map())
      return
    }
    let cancelled = false
    setLoading(true)

    const loadMembers = loadClinicRoster(clinicId, usersGen)

    const loadItems = getLocalPropertyItems(clinicId).then((items) => {
      const map = new Map<string, ReceiptItem>()
      for (const r of items) {
        if (isLinContainer(r) || isAuthTarget(r) || isZoneShadow(r)) continue
        map.set(r.id, {
          id: r.id,
          name: r.name,
          nomenclature: r.nomenclature,
          nsn: r.nsn,
          serial_number: r.serial_number,
          location_id: r.location_id,
          quantity: r.quantity,
          expiry_date: r.expiry_date,
          turned_in_at: r.turned_in_at ?? null,
          sub_cluster_id: r.sub_cluster_id ?? null,
          is_serialized: r.is_serialized,
          unit_of_issue: r.unit_of_issue ?? null,
        })
      }
      return map
    })

    const loadLocations = getLocalPropertyLocations(clinicId).then((locs) => {
      const map = new Map<string, string>()
      for (const r of locs) map.set(r.id, r.name)
      return map
    })

    Promise.all([fetchClinicLedger(clinicId), loadMembers, loadItems, loadLocations])
      .then(([ledger, members, items, locations]) => {
        if (cancelled) return
        setMembersById(members)
        setItemsById(items)
        setLocationNameById(locations)
        const liveIds = new Set(items.keys())
        setReceipts(groupHandReceipts(ledger as CustodyLedgerEntry[], members, liveIds))
        const turnedInIds = new Set<string>()
        for (const [id, it] of items) if (it.turned_in_at) turnedInIds.add(id)
        setTurnIns(groupTurnIns(ledger as CustodyLedgerEntry[], turnedInIds, liveIds))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [clinicId, propertiesGen, usersGen, tick])

  return { receipts, turnIns, itemsById, locationNameById, membersById, loading, refetch }
}
