import type { CustodyLedgerEntry, HandReceipt, HolderInfo, TurnInDoc } from '../Types/PropertyTypes'

export function groupHandReceipts(
  entries: CustodyLedgerEntry[],
  holders: Map<string, HolderInfo>,
  liveItemIds?: Set<string>,
): HandReceipt[] {
  const byReceipt = new Map<string, CustodyLedgerEntry[]>()
  for (const e of entries) {
    if (!e.hand_receipt_id) continue
    if (liveItemIds && !liveItemIds.has(e.item_id)) continue
    const arr = byReceipt.get(e.hand_receipt_id) ?? []
    arr.push(e)
    byReceipt.set(e.hand_receipt_id, arr)
  }

  const receipts: HandReceipt[] = []
  for (const [handReceiptId, rows] of byReceipt) {
    const signOuts = rows.filter((r) => r.action === 'sign_down')
    if (signOuts.length === 0) continue
    const signIns = rows.filter((r) => r.action === 'sign_up')

    signOuts.sort((a, b) => b.recorded_at.localeCompare(a.recorded_at))
    const head = signOuts[0]
    const toHolderId = head.to_holder_id
    const isExternal = !toHolderId
    const recipientLabel = isExternal
      ? head.notes?.split(' — ')[0]?.trim() || 'External recipient'
      : holders.get(toHolderId!)?.displayName || 'Unknown member'

    const returned = signIns.length >= signOuts.length
    const returnedAt = returned
      ? signIns.map((r) => r.recorded_at).sort().slice(-1)[0] ?? null
      : null

    receipts.push({
      handReceiptId,
      toHolderId,
      isExternal,
      recipientLabel,
      recordedAt: head.recorded_at,
      recordedBy: head.recorded_by,
      notes: head.notes,
      status: returned ? 'returned' : 'open',
      returnedAt,
      entries: signOuts,
    })
  }

  receipts.sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
  return receipts
}

export interface TurnInFold {
  pending: CustodyLedgerEntry[]
  history: TurnInDoc[]
}

export function groupTurnIns(
  entries: CustodyLedgerEntry[],
  turnedInItemIds: Set<string>,
  liveItemIds: Set<string>,
): TurnInFold {
  const pending: CustodyLedgerEntry[] = []
  const byDoc = new Map<string, CustodyLedgerEntry[]>()
  for (const e of entries) {
    if (e.action !== 'turn_in' || !e.hand_receipt_id) continue
    if (!liveItemIds.has(e.item_id)) continue
    if (turnedInItemIds.has(e.item_id)) {
      const arr = byDoc.get(e.hand_receipt_id) ?? []
      arr.push(e)
      byDoc.set(e.hand_receipt_id, arr)
    } else {
      pending.push(e)
    }
  }
  pending.sort((a, b) => b.recorded_at.localeCompare(a.recorded_at))

  const history: TurnInDoc[] = []
  for (const [turnInDocId, rows] of byDoc) {
    rows.sort((a, b) => b.recorded_at.localeCompare(a.recorded_at))
    const head = rows[0]
    history.push({ turnInDocId, recordedAt: head.recorded_at, recordedBy: head.recorded_by, notes: head.notes, entries: rows })
  }
  history.sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
  return { pending, history }
}
