
type Listener = (groupId: string) => void

const listeners = new Set<Listener>()

export function onGroupRefresh(cb: Listener): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

export function emitGroupRefresh(groupId: string): void {
  for (const l of [...listeners]) {
    try {
      l(groupId)
    } catch {
    }
  }
}
