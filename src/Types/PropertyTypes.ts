/**
 * Property / Equipment Management type definitions.
 *
 * Models military hand-receipt accountability: items with sub-components,
 * nested physical locations, custody transfer with inventory verification,
 * and discrepancy tracking.
 */

// ── Enum-like string unions ──────────────────────────────────

export type PropertyCondition = 'serviceable' | 'unserviceable' | 'missing' | 'damaged'

/** Accountability class — the "basement" discriminator that gates unit/substitution/expend
 *  behavior (see v2/property CLUSTER-PROPERTY BASEMENT drawer):
 *   - CI Consumable: expendable (the only type routed to custody_ledger 'expended').
 *   - DI Durable:    non-serialized (serial optional); fungible pool + base-unit + LIN
 *                    substitution apply; not expended (turn-in, not use-up).
 *   - SI Sensitive:  serialized (is_serialized forced true); never pooled/substituted/
 *                    normalized (1:1 present vs authorized serials); not expended.
 *  med/fluid become refinements of CI in a later floor. */
export type ItemType = 'CI' | 'DI' | 'SI'

/** Unit of issue — how a line is issued/authorized. Display + BOM-matching lens ONLY;
 *  all on-hand `quantity` and all shortage math run in BASE (individual/EA) units. */
export type UnitOfIssue = 'EA' | 'SET' | 'PR' | 'BOT' | 'PK' | 'TUB'

export type CustodyAction =
  | 'sign_down'     // HRH → subordinate
  | 'sign_up'       // subordinate → HRH (return)
  | 'lateral'       // peer-to-peer transfer
  | 'initial_issue' // first receipt
  | 'turn_in'       // back to supply
  | 'expended'      // consumable used/expended

export type DiscrepancyStatus = 'open' | 'rectified'

export type RectifyMethod =
  | 'found'
  | 'replaced'
  | 'statement_of_charges'
  | 'write_off'

// ── Core data models ─────────────────────────────────────────

export interface VisualFingerprint {
  /** Barcodes decoded from item label at enrollment (NSN, serial, etc.) — primary match signal */
  barcodes: string[]
  /** Width / height of bounding rect */
  aspect_ratio: number
  /** Silhouette area as fraction of frame */
  area_norm: number
  /** 7 Hu invariant moments — rotation/scale-invariant shape signature */
  hu_moments: number[]
  /** 24-bin RGB color histogram (8 per channel), L1-normalized */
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
  /** Accountability class (CI/DI/SI). Gates fungibility, substitution and expend behavior.
   *  NOT NULL on the spine (default 'DI'); legacy IDB rows coerce in localItem
   *  (is_serialized → 'SI', else 'DI'). See CLUSTER-PROPERTY BASEMENT drawer. */
  item_type: ItemType
  /** Unit of issue (EA/SET/PR/BOT/PK/TUB). Display + BOM lens only. null = untracked → EA. */
  unit_of_issue: UnitOfIssue | null
  /** Base (individual/EA) units per one issue unit — the accountability multiplier. PR→2,
   *  SET→n, EA/BOT→1. Shortage folds convert authorized (issue units) → base via this before
   *  comparing to on-hand `quantity` (already base). null = 1 (no split below the issue unit).
   *  NOT the med dispense-content count (tablets-per-bottle) — that is a later floor. */
  pack_size: number | null
  condition_code: PropertyCondition
  parent_item_id: string | null   // self-FK for sub-items / components
  location_id: string | null      // FK to property_locations for placement
  current_holder_id: string | null
  /** Ownership root. null = CLUSTER-owned (default; stays/stranded on PCS). Set = PERSONALLY
   *  owned (travels with the owner's member-zone on PCS). Bare uuid, no FK (mirrors
   *  current_holder_id / holder_user_id) so cross-cluster/offline owner refs never hit an FK gate.
   *  Partition discriminator only — NOT a fan-out routing key (the zone subtree is the travel unit).
   *  See .claude/Projects/_ideas/personal-zone-pcs-rehome.md. */
  owner_user_id: string | null
  location_tag_id: string | null
  photo_url: string | null
  /** R2 item photo (src/lib/propertyPhotoService.ts). Wins over photo_url when present. */
  photo_ref?: import('../lib/propertyPhotoService').PhotoRef | null
  visual_fingerprint: VisualFingerprint | null
  expiry_date: string | null      // ISO date (YYYY-MM-DD) for consumable/medical supply tracking
  /** True when signed out on a DA 2062 to a recipient OUTSIDE the cluster (no profile
   *  id exists for them — recipient name lives in the hand receipt's ledger notes). */
  signed_out_external: boolean
  /** Authorized (BOM/MTOE) quantity for this line — the "supposed to have" count, kept
   *  separate from `quantity` (on-hand/present). null = not authorization-tracked (legacy
   *  rows, loose pool); never contributes a shortage. On a component child = the BOM-required
   *  qty within its SKO. Additive nullable column (same flow as signed_out_external); shortage
   *  = authorized − present is a pure client fold. See qty-auth-shortage-annex idea doc. */
  quantity_authorized: number | null
  /** DA 3161 turn-in lifecycle. null = active / on the books. Set = VERIFIED turned in
   *  (back to supply): the item drops out of the ACTIVE book (canvas/tree/shortage) but
   *  stays browsable in Turn-In history, and the timestamp is the reap anchor (client-
   *  driven, snapshot-gated, ~180d — mirrors the calendar tombstone TTL family). Its own
   *  lifecycle axis, distinct from deleted_at (a turned-in item is NOT deleted). Additive
   *  nullable, same fan-out path as signed_out_external. See accountability-reorder-loop.md. */
  turned_in_at: string | null
  /** Pre-move location of a FULL-MOVED (auth-null) item staged for turn-in — the zone it
   *  left to enter the turn-in staging zone. Restored verbatim on un-stage; cleared on
   *  verify (gone for good). null = not a full-moved staged item. Bare uuid, no FK. */
  turn_in_origin_location_id?: string | null
  /** ZONE-SHADOW marker. When set, this item IS the hand-receipt identity of the
   *  property_locations zone with this id — a vehicle/case/bag/aid-bag that is itself
   *  accountable property. Such a shadow is a COUNTED COMPONENT (parent_item_id = its
   *  parent LIN, quantity_authorized = 1, quantity = 1), NOT a LIN header — the box is a
   *  component of TCMC, not the set. This field, not isLinContainer, is what distinguishes
   *  the shadow from loose stock located in the same zone; it also excludes the shadow from
   *  map/tree pins (the zone already draws itself). Bare uuid, no FK (survives out-of-order
   *  offline sync); reaped when the zone is deleted. See v2/property zone-shadow-component. */
  represents_location_id?: string | null
  notes: string | null
  created_at: string
  updated_at: string
  /** Soft-delete tombstone marker on the plaintext spine. Set on delete; null = live. */
  deleted_at?: string | null
  /**
   * Clinics this item is distributed to = {clinic_id} ∪ holder's [home, ...active loans].
   * Computed at fan-out time (propertyVault.resolvePropertyTargetClinics) and stamped so a
   * single source drives cross-cluster fan-out, the clinic-vault snapshot retain filter, and
   * the visibility filter. Absent on legacy rows → treated as [clinic_id].
   */
  target_clinic_ids?: string[]
  /**
   * Intra-clinic sub-cluster (platoon/squad) that OWNS this item. null/absent =
   * HQ / common (always visible to every sub-cluster). Render-only grouping tag —
   * NOT in RLS, NOT a fan-out routing key. Orthogonal to target_clinic_ids
   * (cross-cluster following): changing squads is a value update, not a re-home.
   * See v2/supervisor sub-cluster drawer.
   */
  sub_cluster_id?: string | null
  pin_x_cm?: number | null
  pin_y_cm?: number | null
  slot_index?: number | null
  placed?: LayoutPlacement | null
  layout_at?: string | null
  /** Origin id of the latest vault fan-out for this item (hard-delete resolution). */
  originId?: string
}

export type LayoutPlacement = 'auto' | 'user'

/** Returns the expiry urgency for an item's expiry_date. null = not expiring. */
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

/** Unified "needs attention" state for an item row/tag — drives the RED treatment in
 *  the property tree and on the map. Depleted (0 on hand) OR expired OR expiring within
 *  30 days. null = healthy. Depletion takes precedence (no stock is the louder signal).
 *  All three render red — only the trailing label (qty / date) differs. */
export function itemAlert(item: { expiry_date: string | null; quantity: number }): ItemAlert | null {
  if (item.quantity <= 0) return 'depleted'
  return expiryStatus(item.expiry_date)
}

export interface PropertyLocation {
  id: string
  clinic_id: string
  parent_id: string | null  // self-FK for nesting
  name: string
  photo_data: string | null   // legacy inline base64 data URL; null once photo_ref is set
  /** R2 photo (src/lib/propertyPhotoService.ts). Wins over photo_data when present. */
  photo_ref?: import('../lib/propertyPhotoService').PhotoRef | null
  holder_user_id: string | null  // set on member-locations; null for physical locations
  /**
   * Sub-zone shape discriminator:
   * - 'area'    (default) — a drawn rectangle on its parent's canvas (existing behaviour).
   * - 'level'   — a full-size sub-zone (e.g. a building floor). Occupies its parent's
   *   whole footprint via a 0..1 full-extent tag; sibling levels stack on the same
   *   footprint and only the active one renders (Genshin-style floor switcher).
   * - 'vehicle' — a container that both HOLDS property (child items = BII/components)
   *   and IS property (signed for via holder_user_id). Drawn like an 'area' on the
   *   parent canvas; distinguished by a vehicle marker in the book views.
   */
  kind?: 'area' | 'level' | 'vehicle'
  /** Stack order among sibling levels (floor number; basements negative). Unused for 'area'. */
  ordinal?: number
  /** Optional real-world map anchor — links this zone to a map OverlayFeature (geo coords). */
  overlay_feature_id?: string | null
  overlay_id?: string | null
  /** True on the single auto-provisioned cluster default zone (BAS / aid station) per clinic. */
  is_default_zone?: boolean
  /** True on the single auto-provisioned, non-deletable DA 3161 turn-in staging zone per
   *  clinic. Items relocate INTO it when staged for turn-in; it renders on the map/tree
   *  only while it holds ≥1 staged item (conditionally rendered, like a personnel zone). */
  is_turn_in_zone?: boolean
  created_by: string
  created_at: string
  updated_at: string
  /** Soft-delete tombstone marker on the plaintext spine. Set on delete; null = live. */
  deleted_at?: string | null
  /** Cross-cluster fan-out set; zones are single-clinic so normally [clinic_id]. */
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
  /** Origin id of the latest vault fan-out for this zone (hard-delete resolution). */
  originId?: string
}

/** Sentinel name for the invisible root location that hosts the top-level canvas. */
export const ROOT_LOCATION_NAME = '__root__'

/** Display name for the auto-provisioned default cluster zone (battalion aid station). */
export const DEFAULT_CLUSTER_ZONE_NAME = 'BAS'

/** Display name for the auto-provisioned, non-deletable DA 3161 turn-in staging zone. */
export const TURN_IN_ZONE_NAME = 'Pending Turn-In'

/** A single rectangle within a composite zone shape, normalised 0..1 within the zone bounding box. */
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
  x: number  // 0..1 normalised
  y: number  // 0..1 normalised
  width?: number | null   // 0..1, null/undefined = point badge
  height?: number | null  // 0..1, null/undefined = point badge
  label: string
  /** Composite shape rectangles (normalised within bounding box). null/undefined = simple rect. */
  rects?: ZoneRect[] | null
}

export interface CustodyLedgerEntry {
  id: string
  item_id: string
  clinic_id: string
  /** Groups the per-item ledger rows written by ONE sign-out action into a single
   *  DA 2062 hand receipt (1..N items). Null on legacy/non-receipt entries. */
  hand_receipt_id?: string | null
  action: CustodyAction
  /** Units consumed on an 'expended' entry; defaults to 0/unused for transfer actions. */
  quantity_delta?: number | null
  from_holder_id: string | null
  to_holder_id: string | null
  condition_code: PropertyCondition
  sub_item_check: SubItemCheck[] | null  // jsonb snapshot
  notes: string | null
  recorded_at: string
  recorded_by: string
  /** Cross-cluster fan-out set = {clinic_id} ∪ from/to holder clinic sets. Append-only entity. */
  target_clinic_ids?: string[]
  /** Origin id of the vault fan-out for this ledger row. */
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
  /** Origin id of the latest vault fan-out for this discrepancy. */
  originId?: string
}

// ── Local (offline-first) variants ───────────────────────────

export type SyncStatus = 'pending' | 'synced' | 'error'

/** Shared sync-tracking fields for all offline-first local types. */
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

// ── UI / workflow types ──────────────────────────────────────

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
  detail: string | null // NSN, serial, or parent location name
}

/**
 * A DA 2062 hand receipt — the folded view of all custody_ledger rows that share a
 * `hand_receipt_id`. One receipt covers 1..N items signed to a single recipient.
 */
export interface HandReceipt {
  handReceiptId: string
  /** Member holder id when signed within the cluster; null when external. */
  toHolderId: string | null
  /** True when signed to a recipient outside the cluster (recipient is free-text). */
  isExternal: boolean
  /** Display label: resolved member name, or the external recipient free-text. */
  recipientLabel: string
  /** ISO timestamp of the receipt (recorded_at of its sign-out rows). */
  recordedAt: string
  recordedBy: string
  notes: string | null
  /** 'open' = still signed out; 'returned' = signed back in (has sign_up rows). */
  status: 'open' | 'returned'
  /** ISO timestamp of the return, when status === 'returned'. */
  returnedAt: string | null
  /** The per-item sign-out ledger rows that make up this receipt, newest first. */
  entries: CustodyLedgerEntry[]
}

/** A completed DA 3161 turn-in document — turn_in ledger rows (action 'turn_in')
 *  grouped by their shared doc id (the reused hand_receipt_id column), whose items
 *  have been VERIFIED (turned_in_at set). Parallels HandReceipt. */
export interface TurnInDoc {
  turnInDocId: string
  /** ISO timestamp of the doc (recorded_at of its newest turn_in row). */
  recordedAt: string
  recordedBy: string
  notes: string | null
  /** The verified per-item turn_in ledger rows, newest first. */
  entries: CustodyLedgerEntry[]
}

/** Holder info resolved from profiles for display. */
export interface HolderInfo {
  id: string
  rank: string | null
  firstName: string | null
  lastName: string | null
  displayName: string
  /** Intra-clinic sub-cluster (platoon/squad) this member belongs to. null = HQ /
   *  unassigned (always visible). Drives the squad lens for member personnel zones
   *  on the map — render-only grouping, never an access boundary. See v2/supervisor.
   *  Optional: only the clinic-roster fetch (usePropertyStore) populates it; the
   *  display-only hand-receipt/DA 2062 holder literals omit it. */
  subClusterId?: string | null
}
