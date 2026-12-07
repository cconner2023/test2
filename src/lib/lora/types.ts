

export type LoRaMessageType =
  | 0x01
  | 0x02
  | 0x03

export interface LoRaFrame {
  version: number
  type: LoRaMessageType
  messageId: Uint8Array
  senderId: Uint8Array
  recipientId: Uint8Array
  sequence: number
  timestamp: number
  hopCount: number
  maxHops: number
  segmentInfo: number
  pathLength: number
  path: Uint8Array
  payload: Uint8Array
  signature: Uint8Array
}

export interface ConfirmationFrame {
  version: number
  type: 0x02
  messageId: Uint8Array
  recipientId: Uint8Array
  senderId: Uint8Array
  timestamp: number
  signature: Uint8Array
}


export interface WitnessRecord {
  messageId: string
  senderId: string
  recipientId: string
  sequence: number
  timestamp: number
  prevHop: string
  nextHop: string
  createdAt: number
  confirmed: boolean
}


export interface RouteEntry {
  destinationId: string
  nextHop: string
  fullPath: string[]
  priority: number
  lastSuccess: number
  ttl: number
}


import type { Result } from '../result'

export type MeshAdapterState = 'disconnected' | 'connecting' | 'connected' | 'error'
export type BleConnectionState = MeshAdapterState

export interface MeshAdapterEvents {
  onStateChange: (state: MeshAdapterState) => void
  onReceive: (frame: Uint8Array) => void
  onError: (error: string) => void
}
export type BleAdapterEvents = MeshAdapterEvents

export interface MeshAdapter {
  state: MeshAdapterState
  requestDevice(): Promise<Result<void>>
  connect(): Promise<Result<void>>
  disconnect(): void
  isConnected(): boolean
  send(data: Uint8Array): Promise<Result<void>>
  startAutoReconnect(intervalMs?: number): void
  stopAutoReconnect(): void
}


export interface LoRaNodeId {
  userId: string
  shortId: Uint8Array
  shortIdHex: string
}


export const LORA_MAX_PAYLOAD = 250

export const LORA_HEADER_FIXED = 46

export const LORA_PATH_ENTRY = 8

export const LORA_SIGNATURE = 8

export const LORA_MAX_HOPS = 10

export const WITNESS_TTL_DAYS = 7

export const WITNESS_CONFIRMED_TTL_HOURS = 24

export const ROUTE_TTL_DAYS = 30

export const MAX_WITNESS_RECORDS = 10_000

export const MAX_ROUTE_ENTRIES = 1_000


export const LORA_BLE_SERVICE_UUID = '6e400001-b5a3-f393-e0a9-e50e24dcca9e'
export const LORA_BLE_TX_CHAR_UUID = '6e400002-b5a3-f393-e0a9-e50e24dcca9e'
export const LORA_BLE_RX_CHAR_UUID = '6e400003-b5a3-f393-e0a9-e50e24dcca9e'
