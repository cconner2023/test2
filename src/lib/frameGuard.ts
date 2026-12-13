export function isFramed(): boolean {
  try {
    return window.top !== window.self
  } catch {
    return true
  }
}
