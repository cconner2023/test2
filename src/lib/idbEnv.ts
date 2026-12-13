
function deriveRef(url: string): string {
  try {
    const u = new URL(url)
    const host = u.hostname.toLowerCase()
    const cloud = host.match(/^([a-z0-9]+)\.supabase\.(co|in|net)$/)
    if (cloud) return cloud[1]
    return `${host}${u.port ? '-' + u.port : ''}`.replace(/[^a-z0-9]+/g, '-') || 'unknown'
  } catch {
    return 'unknown'
  }
}

const ENV_SUFFIX = import.meta.env.PROD
  ? ''
  : `-${deriveRef((import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '')}`

export function dbName(base: string): string {
  return base + ENV_SUFFIX
}
