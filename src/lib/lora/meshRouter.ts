
import { ok, err, type Result } from '../result'
import { createLogger } from '../../Utilities/Logger'
import type {
  LoRaFrame,
  ConfirmationFrame,
  LoRaNodeId,
  WitnessRecord,
  RouteEntry,
} from './types'
import {
  LORA_MAX_PAYLOAD,
  LORA_HEADER_FIXED,
  LORA_PATH_ENTRY,
  LORA_SIGNATURE,
  LORA_MAX_HOPS,
  ROUTE_TTL_DAYS,
} from './types'
import {
  encodeFrame,
  decodeFrame,
  encodeConfirmation,
  decodeConfirmation,
  shortIdToHex,
  segmentPayload,
  reassemblePayload,
  uuidToBytes,
  bytesToHex,
  hexToBytes,
} from './wireFormat'
import {
  saveWitness,
  hasWitnessed,
  saveRoute,
  getBestRoute,
  updateRouteSuccess,
  pruneExpiredWitnesses,
  pruneExpiredRoutes,
  enforceWitnessBudget,
  enforceRouteBudget,
} from './loraDb'
import type { MeshAdapter } from './types'

const logger = createLogger('MeshRouter')

interface PendingConfirmation {
  messageId: string
  sentAt: number
  recipientHex: string
}

interface PendingReassembly {
  segments: Map<number, Uint8Array>
  total: number
  firstSeen: number
}

const CONFIRMATION_TIMEOUT = 48 * 60 * 60 * 1000

const REASSEMBLY_TIMEOUT = 5 * 60 * 1000

export class MeshRouter {
  private localNode: LoRaNodeId
  private adapter: MeshAdapter
  private onMessageReceived: (frame: LoRaFrame) => void
  private running = false
  private sequence = 0

  private pendingConfirmations = new Map<string, PendingConfirmation>()

  private pendingReassembly = new Map<string, PendingReassembly>()

  private signingKey: CryptoKey | null = null

  constructor(
    localNode: LoRaNodeId,
    adapter: MeshAdapter,
    onMessageReceived: (frame: LoRaFrame) => void,
  ) {
    this.localNode = localNode
    this.adapter = adapter
    this.onMessageReceived = onMessageReceived
  }


  start(): void {
    if (this.running) return
    this.running = true
    this.deriveSigningKey().catch(() => {})
    logger.info(`MeshRouter started (node=${this.localNode.shortIdHex})`)
  }

  stop(): void {
    this.running = false
    this.pendingConfirmations.clear()
    this.pendingReassembly.clear()
    logger.info('MeshRouter stopped')
  }


  async handleIncoming(rawBytes: Uint8Array): Promise<void> {
    if (!this.running) return

    const frame = decodeFrame(rawBytes)
    if (!frame) return

    if (frame.type === 0x02) {
      const conf = decodeConfirmation(rawBytes)
      if (conf) await this.handleConfirmation(conf)
      return
    }

    if (frame.type === 0x03) {
      const msgIdHex = shortIdToHex(frame.messageId.subarray(0, 8)) +
        shortIdToHex(frame.messageId.subarray(8, 16))
      const pending = this.pendingConfirmations.get(msgIdHex)
      if (pending) this.pendingConfirmations.delete(msgIdHex)
      return
    }

    const msgIdHex = bytesToHex(frame.messageId)

    if (await hasWitnessed(msgIdHex)) {
      logger.info(`Dedup: already witnessed ${msgIdHex.substring(0, 8)}…`)
      return
    }

    if (frame.hopCount >= frame.maxHops) {
      logger.info(`TTL exceeded for ${msgIdHex.substring(0, 8)}… (hops=${frame.hopCount})`)
      return
    }

    const senderHex = shortIdToHex(frame.senderId)
    const recipientHex = shortIdToHex(frame.recipientId)

    const prevHopBytes = frame.pathLength > 0
      ? frame.path.slice((frame.pathLength - 1) * LORA_PATH_ENTRY, frame.pathLength * LORA_PATH_ENTRY)
      : frame.senderId
    const prevHopHex = shortIdToHex(prevHopBytes)

    const isForUs = recipientHex === this.localNode.shortIdHex

    if (frame.segmentInfo !== 0) {
      const segIndex = (frame.segmentInfo >> 4) & 0x0f
      const segTotal = frame.segmentInfo & 0x0f

      let pending = this.pendingReassembly.get(msgIdHex)
      if (!pending) {
        pending = { segments: new Map(), total: segTotal, firstSeen: Date.now() }
        this.pendingReassembly.set(msgIdHex, pending)
      }

      pending.segments.set(segIndex, frame.payload)

      const reassembled = reassemblePayload(pending.segments, pending.total)
      if (!reassembled) {
        return
      }

      frame.payload = reassembled
      frame.segmentInfo = 0
      this.pendingReassembly.delete(msgIdHex)
    }

    const witness: WitnessRecord = {
      messageId: msgIdHex,
      senderId: senderHex,
      recipientId: recipientHex,
      sequence: frame.sequence,
      timestamp: frame.timestamp,
      prevHop: prevHopHex,
      nextHop: isForUs ? 'self' : this.localNode.shortIdHex,
      createdAt: Date.now(),
      confirmed: false,
    }
    await saveWitness(witness)

    await this.learnRoute(frame)

    if (isForUs) {
      logger.info(`Delivering message ${msgIdHex.substring(0, 8)}… from ${senderHex.substring(0, 8)}…`)
      this.onMessageReceived(frame)

      await this.sendConfirmation(frame)
    } else {
      await this.forwardFrame(frame)
    }
  }


  async handleConfirmation(conf: ConfirmationFrame): Promise<void> {
    const msgIdHex = bytesToHex(conf.messageId)
    const recipientHex = shortIdToHex(conf.recipientId)

    if (recipientHex === this.localNode.shortIdHex) {
      logger.info(`Confirmation received for ${msgIdHex.substring(0, 8)}…`)
      this.pendingConfirmations.delete(msgIdHex)
      await updateRouteSuccess(shortIdToHex(conf.senderId))
      return
    }

    if (this.adapter.isConnected()) {
      const encoded = encodeConfirmation(conf)
      await this.adapter.send(encoded)
    }
  }


  async sendToMesh(
    recipientShortId: string,
    payload: Uint8Array,
  ): Promise<Result<string>> {
    if (!this.adapter.isConnected()) {
      return err('BLE not connected')
    }

    const messageId = uuidToBytes(crypto.randomUUID())
    const msgIdHex = bytesToHex(messageId)
    const now = Math.floor(Date.now() / 1000)
    const seq = this.sequence++

    const route = await getBestRoute(recipientShortId)
    const maxHops = route ? LORA_MAX_HOPS : 3

    const recipientBytes = hexToBytes(recipientShortId)

    const pathLen = 0
    const availablePayload = LORA_MAX_PAYLOAD - LORA_HEADER_FIXED - (pathLen * LORA_PATH_ENTRY) - LORA_SIGNATURE

    const segments = segmentPayload(payload, availablePayload)

    for (let i = 0; i < segments.length; i++) {
      const segInfo = segments.length === 1 ? 0 : ((i << 4) | (segments.length & 0x0f))

      const frame: LoRaFrame = {
        version: 0x01,
        type: 0x01,
        messageId,
        senderId: this.localNode.shortId,
        recipientId: recipientBytes,
        sequence: seq,
        timestamp: now,
        hopCount: 0,
        maxHops,
        segmentInfo: segInfo,
        pathLength: 0,
        path: new Uint8Array(0),
        payload: segments[i],
        signature: new Uint8Array(LORA_SIGNATURE),
      }

      const encoded = encodeFrame(frame)
      if (this.signingKey) {
        const sig = await this.computeFrameSignature(encoded)
        encoded.set(sig, encoded.length - LORA_SIGNATURE)
      }

      const sendResult = await this.adapter.send(encoded)
      if (!sendResult.ok) return err(sendResult.error)
    }

    this.pendingConfirmations.set(msgIdHex, {
      messageId: msgIdHex,
      sentAt: Date.now(),
      recipientHex: recipientShortId,
    })

    await saveWitness({
      messageId: msgIdHex,
      senderId: this.localNode.shortIdHex,
      recipientId: recipientShortId,
      sequence: seq,
      timestamp: now,
      prevHop: 'self',
      nextHop: route?.nextHop ?? 'broadcast',
      createdAt: Date.now(),
      confirmed: false,
    })

    logger.info(`Sent to mesh: ${msgIdHex.substring(0, 8)}… → ${recipientShortId.substring(0, 8)}… (${segments.length} segment(s))`)
    return ok(msgIdHex)
  }


  async pruneStaleData(): Promise<void> {
    await pruneExpiredWitnesses()
    await pruneExpiredRoutes()
    await enforceWitnessBudget()
    await enforceRouteBudget()
    this.pruneReassemblyBuffer()
    this.pruneConfirmationTimeouts()
  }


  private async forwardFrame(frame: LoRaFrame): Promise<void> {
    if (!this.adapter.isConnected()) return

    frame.hopCount++

    const newPath = new Uint8Array(frame.path.length + LORA_PATH_ENTRY)
    newPath.set(frame.path)
    newPath.set(this.localNode.shortId, frame.path.length)
    frame.path = newPath
    frame.pathLength++

    const encoded = encodeFrame(frame)

    if (this.signingKey) {
      const sig = await this.computeFrameSignature(encoded)
      encoded.set(sig, encoded.length - LORA_SIGNATURE)
    }

    const result = await this.adapter.send(encoded)
    if (result.ok) {
      const msgIdHex = bytesToHex(frame.messageId)
      logger.info(`Forwarded ${msgIdHex.substring(0, 8)}… (hop=${frame.hopCount})`)
    }
  }

  private async sendConfirmation(originalFrame: LoRaFrame): Promise<void> {
    if (!this.adapter.isConnected()) return

    const conf: ConfirmationFrame = {
      version: 0x01,
      type: 0x02,
      messageId: originalFrame.messageId,
      recipientId: originalFrame.senderId,
      senderId: this.localNode.shortId,
      timestamp: Math.floor(Date.now() / 1000),
      signature: new Uint8Array(LORA_SIGNATURE),
    }

    const encoded = encodeConfirmation(conf)

    if (this.signingKey) {
      const sig = await this.computeFrameSignature(encoded)
      encoded.set(sig, encoded.length - LORA_SIGNATURE)
    }

    await this.adapter.send(encoded)
  }

  private async learnRoute(frame: LoRaFrame): Promise<void> {
    if (frame.pathLength === 0) return

    const senderHex = shortIdToHex(frame.senderId)
    const now = Math.floor(Date.now() / 1000)
    const pathHops: string[] = []

    for (let i = 0; i < frame.pathLength; i++) {
      const hop = frame.path.slice(i * LORA_PATH_ENTRY, (i + 1) * LORA_PATH_ENTRY)
      pathHops.push(shortIdToHex(hop))
    }

    const reversePath = [senderHex, ...pathHops.reverse(), this.localNode.shortIdHex]

    const entry: RouteEntry = {
      destinationId: senderHex,
      nextHop: pathHops[pathHops.length - 1] ?? senderHex,
      fullPath: reversePath,
      priority: Math.max(0, 128 - frame.hopCount * 10),
      lastSuccess: now,
      ttl: now + (ROUTE_TTL_DAYS * 24 * 60 * 60),
    }

    await saveRoute(entry)
  }

  private async deriveSigningKey(): Promise<void> {
    try {
      const keyMaterial = new TextEncoder().encode(this.localNode.userId + ':lora-mesh-hmac')
      this.signingKey = await crypto.subtle.importKey(
        'raw',
        await crypto.subtle.digest('SHA-256', keyMaterial),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign'],
      )
    } catch (e) {
      logger.warn('Failed to derive signing key:', e)
    }
  }

  private async computeFrameSignature(encoded: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
    if (!this.signingKey) return new Uint8Array(LORA_SIGNATURE)
    const toSign = encoded.subarray(0, encoded.length - LORA_SIGNATURE)
    const sig = await crypto.subtle.sign('HMAC', this.signingKey, toSign)
    return new Uint8Array(sig).slice(0, LORA_SIGNATURE)
  }

  private pruneReassemblyBuffer(): void {
    const now = Date.now()
    for (const [key, pending] of this.pendingReassembly) {
      if (now - pending.firstSeen > REASSEMBLY_TIMEOUT) {
        this.pendingReassembly.delete(key)
      }
    }
  }

  private pruneConfirmationTimeouts(): void {
    const now = Date.now()
    for (const [key, pending] of this.pendingConfirmations) {
      if (now - pending.sentAt > CONFIRMATION_TIMEOUT) {
        this.pendingConfirmations.delete(key)
      }
    }
  }
}

