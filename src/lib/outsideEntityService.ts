
import { supabase } from './supabase'
import { asJson, callRpc, type Result } from './result'
import { createLogger } from '../Utilities/Logger'
import { generateOutsideKeypair, wrapOutsidePriv } from './outsideEntityKey'
import { sealPair, openAsMedic, type SealedPair } from './outsideEntitySeal'
import { computeEmailHmac } from './outsideEmailHmac'
import { getClinicRawKeyBase64 } from './cryptoService'
import { putOutsideEntityChannel, type OutsideEntityChannel } from './outsideEntityChannelStore'
import type { OutsideEntityContent, OutsideEntityMessageEntry, ImageContent, FileContent } from './signal/messageContent'
import { encodeOutsideAttachment, type OutsideAttachment } from './outsideEntityAttachment'
import { serverNowIso } from './serverClock'

const logger = createLogger('OutsideEntityService')

function randomBytes(n: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(n))
}

function randomUrlToken(n = 32): string {
  let bin = ''
  for (const b of randomBytes(n)) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function randomCode(len = 10): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'
  let out = ''
  for (const b of randomBytes(len)) out += alphabet[b % alphabet.length]
  return out
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

function importMedicPriv(jwk: JsonWebKey): Promise<CryptoKey> {
  return crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits'])
}

const HOURS_24_MS = 24 * 60 * 60 * 1000

export const MIL_UNSUPPORTED_MESSAGE = 'Military (.mil) addresses are not supported for outbound contact.'

export function isMilEmail(email: string): boolean {
  const domain = email.trim().toLowerCase().split('@')[1]?.replace(/\.$/, '') ?? ''
  return domain === 'mil' || domain.endsWith('.mil')
}

export interface CreateOutboundParams {
  clinicId: string
  recipientEmail: string
  fromLabel?: string
}

export interface CreateOutboundResult {
  entityId: string
  content: OutsideEntityContent
  channel: OutsideEntityChannel
}

export async function createOutboundOutsideEntity(
  params: CreateOutboundParams,
): Promise<Result<CreateOutboundResult>> {
  const { clinicId, recipientEmail } = params
  const fromLabel = (params.fromLabel ?? '').trim() || 'Medical section'
  const email = recipientEmail.trim().toLowerCase()
  if (isMilEmail(email)) return { ok: false, error: MIL_UNSUPPORTED_MESSAGE }

  try {
    const outside = await generateOutsideKeypair()
    const medic = await generateOutsideKeypair()
    const medicPrivJwk = await crypto.subtle.exportKey('jwk', medic.privateKey)

    const token = randomUrlToken()
    const fragment = randomUrlToken()
    const code = randomCode()
    const tokenHash = await sha256Hex(token)
    const wrapped = await wrapOutsidePriv(outside.privateKey, fragment, code)

    let emailHmac: string | null = null
    const rawKey = await getClinicRawKeyBase64(clinicId)
    if (rawKey) emailHmac = await computeEmailHmac(email, rawKey)

    const created = await callRpc<string>(
      () => supabase.rpc('create_outside_entity', {
        p_token_hash: tokenHash,
        p_code: code,
        p_outside_pub: outside.publicKeyB64,
        p_medic_pub: medic.publicKeyB64,
        p_wrapped_outside_priv: asJson(wrapped),
        p_email_hmac: emailHmac ?? undefined,
        p_from_label: fromLabel,
      }),
      'create_outside_entity', logger,
    )
    if (!created.ok) return created
    const entityId = created.data

    const { data: sendRes, error: sendErr } = await supabase.functions.invoke('outside-invite-send', {
      body: { token, code, fragment, email },
    })
    if (sendErr || !(sendRes as { ok?: boolean } | null)?.ok) {
      const reason = (sendRes as { reason?: string } | null)?.reason
      return { ok: false, error: reason === 'mil_unsupported'
        ? MIL_UNSUPPORTED_MESSAGE
        : 'The channel was created but the invite email could not be sent.' }
    }

    const nowIso = serverNowIso()
    const expiresIso = new Date(Date.now() + HOURS_24_MS).toISOString()

    const channel: OutsideEntityChannel = {
      entity_id: entityId,
      from_label: fromLabel,
      recipient_email: email,
      medic_pub: medic.publicKeyB64,
      medic_priv_jwk: medicPrivJwk,
      outside_pub: outside.publicKeyB64,
      created_at: nowIso,
      expires_at: expiresIso,
    }
    try {
      await putOutsideEntityChannel(channel)
    } catch (err) {
      logger.error('Could not persist the outbound channel key', err)
      void revokeOutsideEntity(entityId)
      return { ok: false, error: 'Could not start outbound contact on this device.' }
    }

    const content: OutsideEntityContent = {
      type: 'outside_entity',
      entity_id: entityId,
      from_label: fromLabel,
      recipient_email: email,
      medic_pub: medic.publicKeyB64,
      outside_pub: outside.publicKeyB64,
      created_at: nowIso,
      expires_at: expiresIso,
      replies: [],
    }
    return { ok: true, data: { entityId, content, channel } }
  } catch (err) {
    logger.error('createOutboundOutsideEntity failed', err)
    return { ok: false, error: 'Could not start outbound contact.' }
  }
}

export async function sendOutsideEntityReply(
  channel: OutsideEntityChannel,
  text: string,
): Promise<Result<OutsideEntityMessageEntry>> {
  try {
    const pair: SealedPair = await sealPair(text, channel.medic_pub, channel.outside_pub)
    const res = await callRpc<{ ok?: boolean }>(
      () => supabase.rpc('send_outside_entity_message', { p_entity_id: channel.entity_id, p_sealed: asJson(pair) }),
      'send_outside_entity_message', logger,
    )
    if (!res.ok) return res
    if (res.data?.ok !== true) return { ok: false, error: 'Message could not be sent (the channel may have expired).' }
    return { ok: true, data: { id: `local-${crypto.randomUUID()}`, dir: 'to_outside', text, created_at: serverNowIso() } }
  } catch (err) {
    logger.error('sendOutsideEntityReply failed', err)
    return { ok: false, error: 'Message could not be sent.' }
  }
}

export async function sendOutsideEntityAttachment(
  channel: OutsideEntityChannel,
  content: ImageContent | FileContent,
): Promise<Result<OutsideEntityMessageEntry>> {
  if (content.store !== 'r2') return { ok: false, error: 'This attachment can’t be sent to an outside contact.' }
  try {
    const { data, error } = await supabase.functions.invoke('attachment-sign', {
      body: { action: 'bind_entity', entityId: channel.entity_id, keys: [content.path] },
    })
    if (error || !(data as { ok?: boolean } | null)?.ok) {
      return { ok: false, error: 'The attachment could not be shared with this contact.' }
    }
    const att: OutsideAttachment = content.type === 'image'
      ? { kind: 'image', path: content.path, key: content.key, mime: content.mime, name: 'Photo', size: 0 }
      : { kind: 'file', path: content.path, key: content.key, mime: content.mime, name: content.name, size: content.size }
    return await sendOutsideEntityReply(channel, encodeOutsideAttachment(att))
  } catch (err) {
    logger.error('sendOutsideEntityAttachment failed', err)
    return { ok: false, error: 'The attachment could not be sent.' }
  }
}

export interface InboundPollResult {
  active: boolean
  entries: OutsideEntityMessageEntry[]
}

export async function pollOutsideEntityInbound(
  channel: OutsideEntityChannel,
  since: string | null,
): Promise<InboundPollResult | null> {
  const { data, error } = await supabase.rpc('poll_outside_entity_inbound', {
    p_entity_id: channel.entity_id,
    p_since: since ?? undefined,
  })
  if (error || !data) return null
  const res = data as { active?: boolean; messages?: { id: string; sealed: SealedPair; created_at: string }[] }
  if (!res.active) return { active: false, entries: [] }
  const rows = res.messages ?? []
  if (rows.length === 0) return { active: true, entries: [] }
  let priv: CryptoKey
  try {
    priv = await importMedicPriv(channel.medic_priv_jwk)
  } catch {
    return { active: true, entries: [] }
  }
  const entries: OutsideEntityMessageEntry[] = []
  for (const r of rows) {
    try {
      const text = await openAsMedic(priv, r.sealed)
      entries.push({ id: r.id, dir: 'to_medic', text, created_at: r.created_at })
    } catch { }
  }
  return { active: true, entries }
}

export async function revokeOutsideEntity(entityId: string): Promise<Result<true>> {
  const res = await callRpc(
    () => supabase.rpc('revoke_outside_entity', { p_entity_id: entityId }),
    'revoke_outside_entity', logger,
  )
  if (!res.ok) return res
  return { ok: true, data: true }
}
