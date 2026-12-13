import { useCallback, useState } from 'react'
import { useDA2062Export } from './useDA2062Export'
import { useAuthStore } from '../stores/useAuthStore'
import {
  signInReceipt,
  removeReceiptItem,
  addReceiptItems,
  setReceiptItemQuantity,
  deleteHandReceipt,
} from '../lib/propertyService'
import { invalidate } from '../stores/useInvalidationStore'
import type { HandReceipt, HolderInfo } from '../Types/PropertyTypes'
import type { DA2062Params } from '../Utilities/DA2062Export'
import type { ReceiptItem } from './useHandReceipts'

function formatReceiptDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

export function buildReprint2062Params(
  r: HandReceipt,
  itemsById: Map<string, ReceiptItem>,
  membersById: Map<string, HolderInfo>,
): DA2062Params {
  const items = r.entries
    .map((e) => {
      const it = itemsById.get(e.item_id)
      return it ? { ...it, quantity: e.quantity_delta ?? 1 } : null
    })
    .filter((i): i is ReceiptItem & { quantity: number } => !!i)
  const fromHolder: HolderInfo = membersById.get(r.recordedBy) ?? {
    id: r.recordedBy,
    rank: null,
    firstName: null,
    lastName: null,
    displayName: 'Hand Receipt Holder',
  }
  const toHolder: HolderInfo = {
    id: r.toHolderId ?? 'external',
    rank: null,
    firstName: null,
    lastName: null,
    displayName: r.recipientLabel,
  }
  const signedAt = new Date(r.recordedAt)
  const ymd = Number.isNaN(signedAt.getTime())
    ? ''
    : `${signedAt.getFullYear()}${String(signedAt.getMonth() + 1).padStart(2, '0')}${String(signedAt.getDate()).padStart(2, '0')}`
  return {
    items,
    fromHolder,
    toHolder,
    handReceiptNumber: `HR-${r.handReceiptId.slice(0, 8).toUpperCase()}`,
    date: formatReceiptDate(r.recordedAt),
    signature: { printedName: r.recipientLabel, date: ymd },
  }
}

interface HandReceiptActionsOpts {
  clinicId?: string | null
  itemsById: Map<string, ReceiptItem>
  membersById: Map<string, HolderInfo>
  refetch: () => void
}

export function useHandReceiptActions({ clinicId, itemsById, membersById, refetch }: HandReceiptActionsOpts) {
  const { exportDA2062, da2062Preview, downloadDA2062, clearDA2062Preview } = useDA2062Export()
  const [pendingSignIn, setPendingSignIn] = useState<HandReceipt | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const reprint = useCallback(
    async (r: HandReceipt) => {
      await exportDA2062(buildReprint2062Params(r, itemsById, membersById))
    },
    [itemsById, membersById, exportDA2062],
  )

  const [pendingDelete, setPendingDelete] = useState<HandReceipt | null>(null)

  const afterMutate = useCallback(() => {
    invalidate('properties')
    refetch()
  }, [refetch])

  const removeItem = useCallback(
    async (handReceiptId: string, itemId: string) => {
      const userId = useAuthStore.getState().user?.id
      if (!userId || !clinicId) return
      setBusyId(handReceiptId)
      const result = await removeReceiptItem(handReceiptId, itemId, clinicId, userId)
      setBusyId(null)
      if (result.success) afterMutate()
    },
    [clinicId, afterMutate],
  )

  const [pendingRemove, setPendingRemove] = useState<{ handReceiptId: string; itemId: string } | null>(null)

  const confirmRemove = useCallback(() => {
    const r = pendingRemove
    setPendingRemove(null)
    if (r) removeItem(r.handReceiptId, r.itemId)
  }, [pendingRemove, removeItem])

  const setItemQuantity = useCallback(
    async (handReceiptId: string, itemId: string, qty: number) => {
      const userId = useAuthStore.getState().user?.id
      if (!userId || !clinicId) return
      setBusyId(handReceiptId)
      const result = await setReceiptItemQuantity(handReceiptId, itemId, qty, clinicId, userId)
      setBusyId(null)
      if (result.success) afterMutate()
    },
    [clinicId, afterMutate],
  )

  const addItems = useCallback(
    async (handReceiptId: string, itemIds: string[]) => {
      const userId = useAuthStore.getState().user?.id
      if (!userId || !clinicId || itemIds.length === 0) return
      setBusyId(handReceiptId)
      const result = await addReceiptItems(handReceiptId, itemIds, clinicId, userId)
      setBusyId(null)
      if (result.success) afterMutate()
    },
    [clinicId, afterMutate],
  )

  const confirmDelete = useCallback(async () => {
    const r = pendingDelete
    setPendingDelete(null)
    if (!r || !clinicId) return
    const userId = useAuthStore.getState().user?.id
    if (!userId) return
    setBusyId(r.handReceiptId)
    const result = await deleteHandReceipt(r.handReceiptId, clinicId, userId)
    setBusyId(null)
    if (result.success) afterMutate()
  }, [pendingDelete, clinicId, afterMutate])

  const confirmSignIn = useCallback(async (toLocationId?: string | null) => {
    const r = pendingSignIn
    if (!r || !clinicId) {
      setPendingSignIn(null)
      return
    }
    const userId = useAuthStore.getState().user?.id
    if (!userId) {
      setPendingSignIn(null)
      return
    }
    setBusyId(r.handReceiptId)
    setPendingSignIn(null)
    const result = await signInReceipt(
      r.handReceiptId,
      clinicId,
      r.toHolderId,
      r.entries.map((e) => e.item_id),
      userId,
      toLocationId,
    )
    setBusyId(null)
    if (result.success) {
      invalidate('properties')
      refetch()
    }
  }, [pendingSignIn, clinicId, refetch])

  return {
    reprint,
    pendingSignIn,
    setPendingSignIn,
    confirmSignIn,
    removeItem,
    pendingRemove,
    setPendingRemove,
    confirmRemove,
    setItemQuantity,
    addItems,
    pendingDelete,
    setPendingDelete,
    confirmDelete,
    busyId,
    da2062Preview,
    downloadDA2062,
    clearDA2062Preview,
  }
}
