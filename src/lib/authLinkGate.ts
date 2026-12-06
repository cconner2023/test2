import { useSyncExternalStore } from 'react'

export type LinkKind = 'recovery' | 'magiclink'

export interface LinkIdentity {
  userId: string
  email: string
  kind: LinkKind
}

export interface SessionTokens {
  access_token: string
  refresh_token: string
}

export interface GateState {

  holding: boolean

  incoming: LinkIdentity | null

  incumbent: { userId: string; email: string } | null

  incumbentSession: SessionTokens | null
}

const IDLE: GateState = { holding: false, incoming: null, incumbent: null, incumbentSession: null }

let _state: GateState = IDLE
let _deferred: (() => void) | null = null
const _listeners = new Set<() => void>()

function emit(): void {
  for (const listener of _listeners) listener()
}

export function getLinkGate(): GateState {
  return _state
}

export function isLinkGateHolding(): boolean {
  return _state.holding
}

export function holdLinkExchange(
  incumbent: { userId: string; email: string },
  incumbentSession: SessionTokens | null,
): void {
  _state = { holding: true, incoming: null, incumbent, incumbentSession }
  emit()
}

export function resolveForeignLink(incoming: LinkIdentity): void {
  _state = { ..._state, holding: true, incoming }
  emit()
}

export function deferWhileHolding(apply: () => void): boolean {
  if (!_state.holding) return false
  _deferred = apply
  return true
}

export function releaseLinkGate(replay = true): void {
  const parked = _deferred
  _deferred = null
  _state = IDLE
  emit()
  if (replay) parked?.()
}

function subscribe(listener: () => void): () => void {
  _listeners.add(listener)
  return () => { _listeners.delete(listener) }
}

export function useLinkGate(): GateState {
  return useSyncExternalStore(subscribe, getLinkGate, getLinkGate)
}
