
export interface DeltaRow {
  id: string
  updated_at: string
  archived_at?: string | null
}

export interface PersistedBase<TRow> {
  rows: TRow[]
  hwm: string | null
  stale: boolean
}

export interface DeltaCacheConfig<TRow extends { id: string }, TDelta extends DeltaRow> {
  key: string
  loadBase: (key: string) => Promise<PersistedBase<TRow> | null>
  saveBase: (key: string, rows: TRow[], hwm: string | null) => Promise<void>
  fetchDelta: (since: string | null) => Promise<TDelta[]>
  toRow: (delta: TDelta) => TRow
  memTtlMs?: number
  fullRefresh?: boolean
  onRevalidated?: () => void
}

interface Entry<TRow> {
  rows: TRow[]
  hwm: string | null
  warm: boolean
  ts: number
  inflight: Promise<TRow[]> | null
}

const mem = new Map<string, Entry<unknown>>()

function getEntry<TRow>(key: string): Entry<TRow> | undefined {
  return mem.get(key) as Entry<TRow> | undefined
}

function applyDelta<TRow extends { id: string }, TDelta extends DeltaRow>(
  base: TRow[],
  delta: TDelta[],
  baseHwm: string | null,
  toRow: (d: TDelta) => TRow,
): { rows: TRow[]; hwm: string | null } {
  const map = new Map(base.map((r) => [r.id, r]))
  let hwm = baseHwm
  for (const row of delta) {
    if (row.archived_at) map.delete(row.id)
    else map.set(row.id, toRow(row))
    if (!hwm || row.updated_at > hwm) hwm = row.updated_at
  }
  return { rows: [...map.values()], hwm }
}

function reconcile<TRow extends { id: string }, TDelta extends DeltaRow>(
  cfg: DeltaCacheConfig<TRow, TDelta>,
): Promise<TRow[]> {
  const existing = getEntry<TRow>(cfg.key)
  if (existing?.inflight) return existing.inflight

  const inflight = (async (): Promise<TRow[]> => {
    try {
      let base = existing?.warm ? existing.rows : null
      let hwm = existing?.warm ? existing.hwm : null
      if (!base) {
        const persisted = await cfg.loadBase(cfg.key)
        if (persisted) {
          base = persisted.rows
          hwm = persisted.hwm
        }
      }
      const cold = !base
      const full = cold || cfg.fullRefresh === true
      const delta = await cfg.fetchDelta(full ? null : hwm)
      const merged = applyDelta(full ? [] : base ?? [], delta, full ? null : hwm, cfg.toRow)
      mem.set(cfg.key, { rows: merged.rows, hwm: merged.hwm, warm: true, ts: Date.now(), inflight: null })
      await cfg.saveBase(cfg.key, merged.rows, merged.hwm)
      if (!cold && delta.length > 0) cfg.onRevalidated?.()
      return merged.rows
    } catch {
      const cur = getEntry<TRow>(cfg.key)
      if (cur) cur.inflight = null
      return existing?.rows ?? []
    }
  })()

  mem.set(cfg.key, {
    rows: existing?.rows ?? [],
    hwm: existing?.hwm ?? null,
    warm: existing?.warm ?? false,
    ts: existing?.ts ?? 0,
    inflight,
  })
  return inflight
}

export async function deltaRead<TRow extends { id: string }, TDelta extends DeltaRow>(
  cfg: DeltaCacheConfig<TRow, TDelta>,
): Promise<TRow[]> {
  const entry = getEntry<TRow>(cfg.key)
  if (entry?.warm && !entry.inflight) {
    if (cfg.memTtlMs != null && Date.now() - entry.ts > cfg.memTtlMs) void reconcile(cfg)
    return entry.rows
  }
  if (entry?.inflight) return entry.inflight

  const persisted = await cfg.loadBase(cfg.key)
  if (persisted) {
    mem.set(cfg.key, { rows: persisted.rows, hwm: persisted.hwm, warm: true, ts: Date.now(), inflight: null })
    if (persisted.stale) void reconcile(cfg)
    return persisted.rows
  }
  return reconcile(cfg)
}

export function revalidateDeltaCache<TRow extends { id: string }, TDelta extends DeltaRow>(
  cfg: DeltaCacheConfig<TRow, TDelta>,
): Promise<TRow[]> {
  const entry = getEntry<TRow>(cfg.key)
  if (entry) entry.inflight = null
  return reconcile(cfg)
}

export function invalidateDeltaCache(key: string): void {
  mem.delete(key)
}

export function invalidateDeltaCacheByPrefix(prefix: string): void {
  for (const key of [...mem.keys()]) {
    if (key.startsWith(prefix)) mem.delete(key)
  }
}

export function localStorageBase<TRow>(lsKeyPrefix: string, ttlMs: number) {
  const lsKey = (key: string) => `${lsKeyPrefix}:${key}`
  return {
    loadBase: async (key: string): Promise<PersistedBase<TRow> | null> => {
      try {
        const raw = localStorage.getItem(lsKey(key))
        if (!raw) return null
        const p = JSON.parse(raw) as { ts: number; rows: TRow[]; hwm: string | null }
        if (!p || !Array.isArray(p.rows)) return null
        return { rows: p.rows, hwm: p.hwm ?? null, stale: Date.now() - p.ts > ttlMs }
      } catch {
        return null
      }
    },
    saveBase: async (key: string, rows: TRow[], hwm: string | null): Promise<void> => {
      try {
        localStorage.setItem(lsKey(key), JSON.stringify({ ts: Date.now(), rows, hwm }))
      } catch {
      }
    },
    clearBase: (key: string): void => {
      try {
        localStorage.removeItem(lsKey(key))
      } catch {
      }
    },
    clearAll: (): void => {
      try {
        const p = `${lsKeyPrefix}:`
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const k = localStorage.key(i)
          if (k && k.startsWith(p)) localStorage.removeItem(k)
        }
      } catch {
      }
    },
  }
}
