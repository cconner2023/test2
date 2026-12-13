
type CopiedListener = (label: string) => void

const listeners = new Set<CopiedListener>()

export function onCopied(listener: CopiedListener): () => void {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
}

export function emitCopied(label = 'Copied'): void {
    for (const l of listeners) l(label)
}
