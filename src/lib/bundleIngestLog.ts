
const INGEST_KEY = 'beacon_ingested_bundles_v1'
const INGEST_CAP = 500

export function loadIngested(): Set<string> {
  try {
    const raw = localStorage.getItem(INGEST_KEY)
    return new Set(raw ? (JSON.parse(raw) as string[]) : [])
  } catch {
    return new Set()
  }
}

export function markIngested(hash: string): void {
  try {
    const list = [...loadIngested(), hash].slice(-INGEST_CAP)
    localStorage.setItem(INGEST_KEY, JSON.stringify(list))
  } catch {
  }
}
