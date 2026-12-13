

export type PropertyCondition = 'serviceable' | 'unserviceable' | 'missing' | 'damaged'

export type ItemType = 'CI' | 'DI' | 'SI'

export type UnitOfIssue = 'EA' | 'SET' | 'PR' | 'BOT' | 'PK' | 'TUB'

export type CustodyAction =
  | 'sign_down'
  | 'sign_up'
  | 'lateral'
  | 'initial_issue'
  | 'turn_in'
  | 'expended'

export type DiscrepancyStatus = 'open' | 'rectified'

export type RectifyMethod =
  | 'found'
  | 'replaced'
  | 'statement_of_charges'
  | 'write_off'


export interface VisualFingerprint {
  barcodes: string[]
  aspect_ratio: number
  area_norm: number
  hu_moments: number[]
  color_hist: number[]
  enrolled_at: string
  enroll_method: 'barcode' | 'visual' | 'both'
}

export interface PropertyItem {
  id: string
  clinic_id: string
  name: string
  nomenclature: string | null
  nsn: string | null
  lin: string | null
  serial_number: string | null
  quantity: number
  is_serialized: boolean
  item_type: ItemType
  unit_of_issue: UnitOfIssue | null
  pack_size: number | null
  condition_code: PropertyCondition
  parent_item_id: string | null
  location_id: string | null
  current_holder_id: string | null
  owner_user_id: string | null
  location_tag_id: string | null
  photo_url: string | null
  photo_ref?: import('../lib/propertyPhotoService').PhotoRef | null
  visual_fingerprint: VisualFingerprint | null
  expiry_date: string | null
  signed_out_external: boolean
  quantity_authorized: number | null
  turned_in_at: string | null
  turn_in_origin_location_id?: string | null
  represents_location_id?: string | null
  notes: string | null
  created_at: string
  updated_at: string
  deleted_at?: string | null
  target_clinic_ids?: string[]
  sub_cluster_id?: string | null
  pin_x_cm?: number | null
  pin_y_cm?: number | null
  slot_index?: number | null
  placed?: LayoutPlacement | null
  layout_at?: string | null
  originId?: string
}

export type LayoutPlacement = 'auto' | 'user'

export function expiryStatus(expiry_date: string | null): 'expired' | 'expiring' | null {
  if (!expiry_date) return null
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const expiry = new Date(expiry_date + 'T00:00:00')
  if (expiry < today) return 'expired'
  const soon = new Date(today)
  soon.setDate(soon.getDate() + 30)
  if (expiry <= soon) return 'expiring'
  return null
}

export type ItemAlert = 'expired' | 'expiring' | 'depleted'

export function itemAlert(item: { expiry_date: string | null; quantity: number }): ItemAlert | null {
  if (item.quantity <= 0) return 'depleted'
  return expiryStatus(item.expiry_date)
}

export interface PropertyLocation {
  id: string
  clinic_id: string
  parent_id: string | null
  name: string
  photo_data: string | null
  photo_ref?: import('../lib/propertyPhotoService').PhotoRef | null
  holder_user_id: string | null
  kind?: 'area' | 'level' | 'vehicle'
  ordinal?: number
  overlay_feature_id?: string | null
  overlay_id?: string | null
  is_default_zone?: boolean
  is_turn_in_zone?: boolean
  created_by: string
  created_at: string
  updated_at: string
  deleted_at?: string | null
  target_clinic_ids?: string[]
  px_cm?: number | null
  py_cm?: number | null
  w_cm?: number | null
  d_cm?: number | null
  h_cm?: number | null
  elev_cm?: number
  yaw_deg?: number
  shape?: ZoneRect[] | null
  placed?: LayoutPlacement | null
  layout_at?: string | null
  originId?: string
}

export function isLiveVehicle(loc: {
  kind?: 'area' | 'level' | 'vehicle'
  deleted_at?: string | null
}): boolean {
  return loc.kind === 'vehicle' && !loc.deleted_at
}

export const ROOT_LOCATION_NAME = '__root__'

export const DEFAULT_CLUSTER_ZONE_NAME = 'BAS'

export const TURN_IN_ZONE_NAME = 'Pending Turn-In'

export interface ZoneRect {
  x: number
  y: number
  w: number
  h: number
}

export interface LocationTag {
  id: string
  location_id: string
  target_type: 'location' | 'item'
  target_id: string
  x: number
  y: number
  width?: number | null
  height?: number | null
  label: string
  rects?: ZoneRect[] | null
}

export interface CustodyLedgerEntry {
  id: string
  item_id: string
  clinic_id: string
  hand_receipt_id?: string | null
  action: CustodyAction
  quantity_delta?: number | null
  from_holder_id: string | null
  to_holder_id: string | null
  condition_code: PropertyCondition
  sub_item_check: SubItemCheck[] | null
  notes: string | null
  recorded_at: string
  recorded_by: string
  target_clinic_ids?: string[]
  originId?: string
}

export interface SubItemCheck {
  item_id: string
  name: string
  present: boolean
}

export interface Discrepancy {
  id: string
  item_id: string
  parent_item_id: string
  responsible_holder_id: string
  transfer_ledger_id: string
  status: DiscrepancyStatus
  rectified_at: string | null
  rectified_by: string | null
  rectify_method: RectifyMethod | null
  rectify_notes: string | null
  created_at: string
  originId?: string
}


export type SyncStatus = 'pending' | 'synced' | 'error'

export interface SyncMetadata {
  _sync_status: SyncStatus
  _sync_retry_count: number
  _last_sync_error: string | null
  _last_sync_error_message: string | null
}

export interface LocalPropertyItem extends PropertyItem, SyncMetadata {}

export interface LocalPropertyLocation extends PropertyLocation, SyncMetadata {}

export interface LocalDiscrepancy extends Discrepancy, SyncMetadata {}

export interface LocalCustodyEntry extends CustodyLedgerEntry, SyncMetadata {}


export interface TransferChecklistItem {
  item_id: string
  name: string
  nsn: string | null
  serial_number: string | null
  present: boolean
}

export interface TransferPayload {
  parent_item_id: string
  from_holder_id: string
  to_holder_id: string
  condition_code: PropertyCondition
  quantity: number
  unitOfIssue: string
  checklist: TransferChecklistItem[]
  notes: string | null
}

export interface PropertySearchResult {
  type: 'item' | 'location'
  id: string
  name: string
  detail: string | null
}

export interface HandReceipt {
  handReceiptId: string
  toHolderId: string | null
  isExternal: boolean
  recipientLabel: string
  recordedAt: string
  recordedBy: string
  notes: string | null
  status: 'open' | 'returned'
  returnedAt: string | null
  entries: CustodyLedgerEntry[]
}

export interface TurnInDoc {
  turnInDocId: string
  recordedAt: string
  recordedBy: string
  notes: string | null
  entries: CustodyLedgerEntry[]
}

export interface HolderInfo {
  id: string
  rank: string | null
  firstName: string | null
  lastName: string | null
  displayName: string
  subClusterId?: string | null
}
