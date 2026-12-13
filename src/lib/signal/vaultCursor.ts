
import { supabase } from '../supabase'
import { createLogger } from '../../Utilities/Logger'

const logger = createLogger('VaultCursor')

export const CURSOR_OVERLAP_MS = 2 * 60 * 1000

const PROCESSED_TTL_MS = 30 * 60 * 1000

const FLUSH_DEBOUNCE_MS = 5_000

export interface VaultCursor {
  createdAt: string
  id: string
}

let _owner: { userId: string; deviceId: string } | null = null
let _cursor: VaultCursor | null = null
let _flushTimer: ReturnType<typeof setTimeout> | null = null
let _dirty = false
let _serverEmpty = false

const cursorKey = (userId: string, deviceId: string) => `vault_cursor:${userId}:${deviceId}`
const processedKey = (userId: string, deviceId: string) => `vault_processed:${userId}:${deviceId}`

function isAfter(a: VaultCursor, b: VaultCursor): boolean {
  return a.createdAt > b.createdAt || (a.createdAt === b.createdAt && a.id > b.id)
}

function readLocal(userId: string, deviceId: string): VaultCursor | null {
  try {
    const raw = localStorage.getItem(cursorKey(userId, deviceId))
    return raw ? JSON.parse(raw) as VaultCursor : null
  } catch { return null }
}

function writeLocal(userId: string, deviceId: string, cursor: VaultCursor): void {
  try { localStorage.setItem(cursorKey(userId, deviceId), JSON.stringify(cursor)) } catch { }
}

export async function loadVaultCursor(userId: string, deviceId: string): Promise<VaultCursor | null> {
  if (_owner?.userId !== userId || _owner?.deviceId !== deviceId) {
    _owner = { userId, deviceId }
    _cursor = null
    _dirty = false
    _serverEmpty = false
  }
  if (_cursor) return _cursor

  const local = readLocal(userId, deviceId)
  if (local) {
    _cursor = local
    return local
  }

  if (_serverEmpty) return null

  const { data, error } = await supabase
    .from('vault_cursors')
    .select('last_created_at, last_id')
    .eq('user_id', userId)
    .eq('device_id', deviceId)
    .maybeSingle()
  if (error) {
    logger.warn('loadVaultCursor failed:', error.message)
    throw new Error(`loadVaultCursor failed: ${error.message}`)
  }
  if (!data) {
    _serverEmpty = true
    return null
  }
  _cursor = { createdAt: data.last_created_at, id: data.last_id }
  writeLocal(userId, deviceId, _cursor)
  return _cursor
}

export function seedVaultCursor(userId: string, deviceId: string, createdAt: string): void {
  if (_cursor) return
  _owner = { userId, deviceId }
  _cursor = { createdAt, id: '00000000-0000-0000-0000-000000000000' }
  writeLocal(userId, deviceId, _cursor)
}

export function currentVaultCursor(): VaultCursor | null {
  return _cursor
}

export function advanceVaultCursor(row: { created_at: string; id: string }): void {
  if (!_owner) return
  const next = { createdAt: row.created_at, id: row.id }
  if (_cursor && !isAfter(next, _cursor)) return
  _cursor = next
  writeLocal(_owner.userId, _owner.deviceId, next)
  _dirty = true
  if (_flushTimer) clearTimeout(_flushTimer)
  _flushTimer = setTimeout(() => { void flushVaultCursor() }, FLUSH_DEBOUNCE_MS)
}

export async function flushVaultCursor(): Promise<void> {
  if (_flushTimer) { clearTimeout(_flushTimer); _flushTimer = null }
  if (!_dirty || !_owner || !_cursor) return
  _dirty = false
  const { error } = await supabase.rpc('advance_vault_cursor', {
    p_device_id: _owner.deviceId,
    p_created_at: _cursor.createdAt,
    p_id: _cursor.id,
  })
  if (error) {
    _dirty = true
    logger.warn('advance_vault_cursor failed:', error.message)
  }
}


function readProcessed(userId: string, deviceId: string): Record<string, number> {
  try {
    const raw = localStorage.getItem(processedKey(userId, deviceId))
    return raw ? JSON.parse(raw) as Record<string, number> : {}
  } catch { return {} }
}

export function wasVaultRowProcessed(rowId: string): boolean {
  if (!_owner) return false
  return rowId in readProcessed(_owner.userId, _owner.deviceId)
}

export function markVaultRowProcessed(rowId: string): void {
  if (!_owner) return
  const now = Date.now()
  const map = readProcessed(_owner.userId, _owner.deviceId)
  map[rowId] = now
  for (const [id, ts] of Object.entries(map)) {
    if (now - ts > PROCESSED_TTL_MS) delete map[id]
  }
  try { localStorage.setItem(processedKey(_owner.userId, _owner.deviceId), JSON.stringify(map)) } catch { }
}

export function resetVaultCursor(): void {
  if (_flushTimer) { clearTimeout(_flushTimer); _flushTimer = null }
  _owner = null
  _cursor = null
  _dirty = false
  _serverEmpty = false
}
