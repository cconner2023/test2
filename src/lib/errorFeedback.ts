
export interface ErrorToast { title: string; message: string }

type ErrorListener = (toast: ErrorToast) => void

const listeners = new Set<ErrorListener>()

export function onErrorToast(listener: ErrorListener): () => void {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
}

export function emitErrorToast(title: string, message: string): void {
    for (const l of listeners) l({ title, message })
}
