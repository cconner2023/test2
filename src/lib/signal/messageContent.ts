
import type { EventCategory, EventStatus, CategorySwatchId } from '../../Types/CalendarTypes'
import type { OverlayFeature } from '../../Types/MapOverlayTypes'
import type { LocationTag } from '../../Types/PropertyTypes'
import type { EchelonReadinessSummary } from '../echelonSummary'
import type { AuditDomain, AuditEventType, AuditSubjectType } from '../auditTypes'

export interface ReplyTo {
  messageId: string
  preview: string
}

export interface TextContent {
  type: 'text'
  text: string
  replyTo?: ReplyTo
}

export interface ImageContent {
  type: 'image'
  mime: string
  key: string
  path: string
  store?: 'r2'
  width: number
  height: number
  thumbnail?: string
  replyTo?: ReplyTo
}

export interface VoiceContent {
  type: 'voice'
  mime: string
  key: string
  path: string
  store?: 'r2'
  duration: number
  waveform: number[]
  replyTo?: ReplyTo
}

export interface FileContent {
  type: 'file'
  store: 'r2'
  path: string
  key: string
  mime: string
  name: string
  size: number
  thumbnail?: string
  replyTo?: ReplyTo
}

export interface CalendarEventPayload {
  id: string
  title?: string
  description?: string | null
  category?: EventCategory
  color?: CategorySwatchId | null
  status?: EventStatus
  start_time?: string
  end_time?: string
  all_day?: boolean
  location?: string | null
  opord_notes?: string | null
  uniform?: string | null
  report_time?: string | null
  assigned_to?: string[]
  property_item_ids?: string[]
  created_by?: string
  clinic_id?: string
  created_at?: string
  updated_at?: string
  encounter_algorithm_id?: string | null
  originId?: string
  target_clinic_ids?: string[]
}

export interface CalendarEventContent {
  type: 'calendar_event'
  action: 'create' | 'update' | 'delete'
  data: CalendarEventPayload
}

export interface MapOverlayPayload {
  id: string
  clinic_id?: string
  name?: string
  description?: string
  center?: [number, number]
  zoom?: number
  features?: OverlayFeature[]
  target_clinic_ids?: string[]
  created_by?: string
  created_at?: string
  updated_at?: string
  originId?: string
}

export interface MapOverlayContent {
  type: 'map_overlay'
  action: 'create' | 'update' | 'delete'
  data: MapOverlayPayload
}

export interface MapFeaturePayload {
  overlay_id: string
  clinic_id?: string
  feature: OverlayFeature | { id: string }
  originId?: string
}

export interface MapFeatureContent {
  type: 'map_feature'
  action: 'create' | 'update' | 'delete'
  data: MapFeaturePayload
}

export type PropertyEntity = 'item' | 'zone' | 'custody' | 'discrepancy' | 'tags'

export interface PropertyEventPayload {
  id: string
  clinic_id?: string
  target_clinic_ids?: string[]
  originId?: string
  data?: Record<string, unknown>
  tags?: LocationTag[]
  version?: number
}

export interface PropertyEventContent {
  type: 'property_event'
  action: 'create' | 'update' | 'delete'
  entity: PropertyEntity
  data: PropertyEventPayload
}

export interface ReadinessSummaryContent {
  type: 'readiness_summary'
  data: EchelonReadinessSummary
}

export interface AuditEventPayload {
  id: string
  clinic_id: string
  target_clinic_ids?: string[]
  originId?: string
  actor_id: string | null
  domain: AuditDomain
  event_type: AuditEventType
  subject_type: AuditSubjectType
  subject_id: string
  occurred_at: string
  created_at: string
  payload?: Record<string, unknown> | null
}

export interface AuditEventContent {
  type: 'audit_event'
  action: 'create' | 'update' | 'delete'
  data: AuditEventPayload
}

export interface IntakeRequestContent {
  type: 'intake_request'
  intake_id: string
  clinic_id: string
  requester_name: string
  requester_org: string | null
  requester_email: string
  requested_start: string
  requested_end: string
  title: string
}

export interface OncallVoicemailData {
  key: string
  path: string
  store?: 'r2'
  mime: string
  duration: number
  waveform: number[]
}

export interface OncallCallContent {
  type: 'oncall_call'
  call_id: string
  clinic_id: string
  requester_name: string
  outcome: 'connected_ended' | 'declined' | 'missed' | 'voicemail'
  ended_at: string
  voicemail?: OncallVoicemailData
}

export interface SharedRefContent {
  type: 'shared_ref'
  refKind: 'calendar-event' | 'map-overlay' | 'property-item'
  refId: string
  label: string
  subLabel?: string
  featureId?: string
  replyTo?: ReplyTo
}

export interface SharedBundleContent {
  type: 'shared_bundle'
  bundleKind: 'calendar-event' | 'map-overlay' | 'property-item' | 'note-blocks'
  path: string
  store?: 'r2'
  key: string
  contentHash: string
  label: string
  subLabel?: string
  sourceCluster: string
  replyTo?: ReplyTo
}

export interface OutsideMessageContent {
  type: 'outside_message'
  message_id: string
  clinic_id: string
  requester_name: string
  text: string
}

export interface OutsideSessionContent {
  type: 'outside_session'
  session_id: string
  clinic_id: string
  requester_name: string
  outside_pub: string
  opened_at: string
  status: 'active' | 'ended'
  closed_reason?: string
  closed_at?: string
  replies?: OutsideSessionReplyEntry[]
}

export interface OutsideSessionReplyEntry {
  reply_id: string
  from_name: string
  text: string
  created_at: string
}

export interface OutsideSessionUpdate {
  type: 'outside_session_update'
  session_id: string
  status?: 'ended'
  closed_reason?: string
  closed_at?: string
  reply?: OutsideSessionReplyEntry
}

export interface OutsideEntityMessageEntry {
  id: string
  dir: 'to_outside' | 'to_medic'
  text: string
  created_at: string
}

export interface OutsideEntityContent {
  type: 'outside_entity'
  entity_id: string
  from_label: string
  recipient_email: string
  medic_pub: string
  medic_priv_jwk?: JsonWebKey
  outside_pub: string
  created_at: string
  expires_at: string
  replies: OutsideEntityMessageEntry[]
}

export interface OutsideEntitySealedHalf {
  epk: string
  ct: string
}

export interface OutsideEntityReplyContent {
  type: 'outside_entity_reply'
  entity_id: string
  message_id: string
  sealed: OutsideEntitySealedHalf
  created_at: string
}

export interface ReactionContent {
  type: 'reaction'
  targetId: string
  emoji: string
  remove?: boolean
}

export type MessageContent = TextContent | ImageContent | VoiceContent | FileContent | CalendarEventContent | MapOverlayContent | MapFeatureContent | PropertyEventContent | AuditEventContent | ReadinessSummaryContent | SharedRefContent | SharedBundleContent | IntakeRequestContent | OncallCallContent | OutsideMessageContent | OutsideSessionContent | OutsideSessionUpdate | OutsideEntityContent | OutsideEntityReplyContent | ReactionContent

interface WireReplyTo {
  id: string
  p: string
}

interface WireText {
  t: 't'
  d: string
  rt?: WireReplyTo
}

interface WireImage {
  t: 'i'
  mime: string
  key: string
  path: string
  w: number
  h: number
  thumb?: string
  st?: 'r2'
  rt?: WireReplyTo
}

interface WireVoice {
  t: 'v'
  mime: string
  key: string
  path: string
  dur: number
  wf: number[]
  st?: 'r2'
  rt?: WireReplyTo
}

interface WireFile {
  t: 'f'
  p: string
  key: string
  mime: string
  n: string
  sz: number
  thumb?: string
  rt?: WireReplyTo
}

interface WireCalendarEvent {
  t: 'e'
  a: 'c' | 'u' | 'd'
  d: unknown
}

interface WireMapOverlay {
  t: 'o'
  a: 'c' | 'u' | 'd'
  d: unknown
}

interface WireMapFeature {
  t: 'mf'
  a: 'c' | 'u' | 'd'
  o: string
  c?: string
  f: Record<string, unknown>
}

interface WirePropertyEvent {
  t: 'p'
  a: 'c' | 'u' | 'd'
  e: PropertyEntity
  d: Record<string, unknown>
}

interface WireAuditEvent {
  t: 'au'
  a: 'c' | 'u' | 'd'
  d: Record<string, unknown>
}

interface WireReadinessSummary {
  t: 'rs'
  d: EchelonReadinessSummary
}

interface WireSharedRef {
  t: 'r'
  k: 'ce' | 'mo' | 'pi'
  id: string
  l: string
  s?: string
  f?: string
  rt?: WireReplyTo
}

interface WireSharedBundle {
  t: 'sb'
  k: 'ce' | 'mo' | 'pi' | 'nb'
  p: string
  key: string
  h: string
  l: string
  s?: string
  sc: string
  st?: 'r2'
  rt?: WireReplyTo
}

interface WireIntake {
  t: 'ir'
  id: string
  c: string
  n: string
  o?: string
  e: string
  s: string
  d: string
  ti: string
}

interface WireOutsideMessage {
  t: 'om'
  id: string
  c: string
  n: string
  d: string
}

interface WireOncallCall {
  t: 'oc'
  id: string
  c: string
  n: string
  o: OncallCallContent['outcome']
  ea: string
  vm?: {
    key: string
    path: string
    mime: string
    dur: number
    wf: number[]
    st?: 'r2'
  }
}

interface WireReaction {
  t: 'rx'
  id: string
  e: string
  r?: 1
}

interface WireOutsideEntityReply {
  t: 'oer'
  e: string
  id: string
  s: { epk: string; ct: string }
  ts: string
}

type WireContent = WireText | WireImage | WireVoice | WireFile | WireCalendarEvent | WireMapOverlay | WireMapFeature | WirePropertyEvent | WireAuditEvent | WireReadinessSummary | WireSharedRef | WireSharedBundle | WireIntake | WireOutsideMessage | WireOutsideEntityReply | WireOncallCall | WireReaction

function toWireReplyTo(replyTo?: ReplyTo): WireReplyTo | undefined {
  if (!replyTo) return undefined
  return { id: replyTo.messageId, p: replyTo.preview }
}

export function withReplyTo(content: MessageContent, replyTo?: ReplyTo): MessageContent {
  if (!replyTo) return content
  switch (content.type) {
    case 'text': return { ...content, replyTo }
    case 'image': return { ...content, replyTo }
    case 'voice': return { ...content, replyTo }
    case 'file': return { ...content, replyTo }
    case 'shared_ref': return { ...content, replyTo }
    case 'shared_bundle': return { ...content, replyTo }
    default: return content
  }
}

export function serializeContent(content: MessageContent): string {
  if (content.type === 'text') {
    const wire: WireText = { t: 't', d: content.text }
    if (content.replyTo) wire.rt = toWireReplyTo(content.replyTo)
    return JSON.stringify(wire)
  }

  if (content.type === 'image') {
    const wire: WireImage = {
      t: 'i',
      mime: content.mime,
      key: content.key,
      path: content.path,
      w: content.width,
      h: content.height,
    }
    if (content.thumbnail) wire.thumb = content.thumbnail
    if (content.store) wire.st = content.store
    if (content.replyTo) wire.rt = toWireReplyTo(content.replyTo)
    return JSON.stringify(wire)
  }

  if (content.type === 'file') {
    const wire: WireFile = {
      t: 'f',
      p: content.path,
      key: content.key,
      mime: content.mime,
      n: content.name,
      sz: content.size,
    }
    if (content.thumbnail) wire.thumb = content.thumbnail
    if (content.replyTo) wire.rt = toWireReplyTo(content.replyTo)
    return JSON.stringify(wire)
  }

  if (content.type === 'calendar_event') {
    const actionMap = { create: 'c', update: 'u', delete: 'd' } as const
    const wire: WireCalendarEvent = {
      t: 'e',
      a: actionMap[content.action],
      d: content.data,
    }
    return JSON.stringify(wire)
  }

  if (content.type === 'map_overlay') {
    const actionMap = { create: 'c', update: 'u', delete: 'd' } as const
    const wire: WireMapOverlay = {
      t: 'o',
      a: actionMap[content.action],
      d: content.data,
    }
    return JSON.stringify(wire)
  }

  if (content.type === 'map_feature') {
    const actionMap = { create: 'c', update: 'u', delete: 'd' } as const
    const wire: WireMapFeature = {
      t: 'mf',
      a: actionMap[content.action],
      o: content.data.overlay_id,
      f: content.data.feature as unknown as Record<string, unknown>,
    }
    if (content.data.clinic_id) wire.c = content.data.clinic_id
    return JSON.stringify(wire)
  }

  if (content.type === 'property_event') {
    const actionMap = { create: 'c', update: 'u', delete: 'd' } as const
    const wire: WirePropertyEvent = {
      t: 'p',
      a: actionMap[content.action],
      e: content.entity,
      d: content.data as unknown as Record<string, unknown>,
    }
    return JSON.stringify(wire)
  }

  if (content.type === 'audit_event') {
    const actionMap = { create: 'c', update: 'u', delete: 'd' } as const
    const wire: WireAuditEvent = {
      t: 'au',
      a: actionMap[content.action],
      d: content.data as unknown as Record<string, unknown>,
    }
    return JSON.stringify(wire)
  }

  if (content.type === 'readiness_summary') {
    const wire: WireReadinessSummary = { t: 'rs', d: content.data }
    return JSON.stringify(wire)
  }

  if (content.type === 'shared_ref') {
    const kindMap = { 'calendar-event': 'ce', 'map-overlay': 'mo', 'property-item': 'pi' } as const
    const wire: WireSharedRef = {
      t: 'r',
      k: kindMap[content.refKind],
      id: content.refId,
      l: content.label,
    }
    if (content.subLabel) wire.s = content.subLabel
    if (content.featureId) wire.f = content.featureId
    if (content.replyTo) wire.rt = toWireReplyTo(content.replyTo)
    return JSON.stringify(wire)
  }

  if (content.type === 'shared_bundle') {
    const kindMap = { 'calendar-event': 'ce', 'map-overlay': 'mo', 'property-item': 'pi', 'note-blocks': 'nb' } as const
    const wire: WireSharedBundle = {
      t: 'sb',
      k: kindMap[content.bundleKind],
      p: content.path,
      key: content.key,
      h: content.contentHash,
      l: content.label,
      sc: content.sourceCluster,
    }
    if (content.subLabel) wire.s = content.subLabel
    if (content.store) wire.st = content.store
    if (content.replyTo) wire.rt = toWireReplyTo(content.replyTo)
    return JSON.stringify(wire)
  }

  if (content.type === 'intake_request') {
    const wire: WireIntake = {
      t: 'ir',
      id: content.intake_id,
      c: content.clinic_id,
      n: content.requester_name,
      e: content.requester_email,
      s: content.requested_start,
      d: content.requested_end,
      ti: content.title,
    }
    if (content.requester_org) wire.o = content.requester_org
    return JSON.stringify(wire)
  }

  if (content.type === 'outside_message') {
    const wire: WireOutsideMessage = {
      t: 'om',
      id: content.message_id,
      c: content.clinic_id,
      n: content.requester_name,
      d: content.text,
    }
    return JSON.stringify(wire)
  }

  if (content.type === 'reaction') {
    const wire: WireReaction = { t: 'rx', id: content.targetId, e: content.emoji }
    if (content.remove) wire.r = 1
    return JSON.stringify(wire)
  }

  if (content.type === 'outside_session' || content.type === 'outside_session_update') {
    throw new Error('OutsideSession content is receive-only (system-authored); never serialize')
  }

  if (content.type === 'outside_entity') {
    throw new Error('OutsideEntity content is local-only; never serialize')
  }

  if (content.type === 'outside_entity_reply') {
    throw new Error('OutsideEntityReply content is receive-only (edge-authored); never serialize')
  }

  if (content.type === 'oncall_call') {
    const wire: WireOncallCall = {
      t: 'oc',
      id: content.call_id,
      c: content.clinic_id,
      n: content.requester_name,
      o: content.outcome,
      ea: content.ended_at,
    }
    if (content.voicemail) {
      wire.vm = {
        key: content.voicemail.key,
        path: content.voicemail.path,
        mime: content.voicemail.mime,
        dur: content.voicemail.duration,
        wf: content.voicemail.waveform,
      }
      if (content.voicemail.store) wire.vm.st = content.voicemail.store
    }
    return JSON.stringify(wire)
  }

  const wire: WireVoice = {
    t: 'v',
    mime: content.mime,
    key: content.key,
    path: content.path,
    dur: content.duration,
    wf: content.waveform,
  }
  if (content.store) wire.st = content.store
  if (content.replyTo) wire.rt = toWireReplyTo(content.replyTo)
  return JSON.stringify(wire)
}

export interface ParsedContent {
  plaintext: string
  content: MessageContent
  replyTo?: ReplyTo
}

export function parseMessageContent(raw: string): ParsedContent {
  try {
    const wire = JSON.parse(raw) as WireContent
    const wireReplyTo = 'rt' in wire ? wire.rt : undefined
    const replyTo = wireReplyTo ? { messageId: wireReplyTo.id, preview: wireReplyTo.p } : undefined

    if (wire.t === 't') {
      return {
        plaintext: wire.d,
        content: { type: 'text', text: wire.d, ...(replyTo && { replyTo }) },
        replyTo,
      }
    }

    if (wire.t === 'i') {
      return {
        plaintext: 'Photo',
        content: {
          type: 'image',
          mime: wire.mime,
          key: wire.key,
          path: wire.path,
          width: wire.w,
          height: wire.h,
          thumbnail: wire.thumb,
          ...(wire.st === 'r2' && { store: 'r2' as const }),
          ...(replyTo && { replyTo }),
        },
        replyTo,
      }
    }

    if (wire.t === 'f') {
      return {
        plaintext: `File: ${wire.n}`,
        content: {
          type: 'file',
          store: 'r2',
          path: wire.p,
          key: wire.key,
          mime: wire.mime,
          name: wire.n,
          size: wire.sz,
          ...(wire.thumb && { thumbnail: wire.thumb }),
          ...(replyTo && { replyTo }),
        },
        replyTo,
      }
    }

    if (wire.t === 'v') {
      return {
        plaintext: 'Voice message',
        content: {
          type: 'voice',
          mime: wire.mime,
          key: wire.key,
          path: wire.path,
          duration: wire.dur,
          waveform: wire.wf,
          ...(wire.st === 'r2' && { store: 'r2' as const }),
          ...(replyTo && { replyTo }),
        },
        replyTo,
      }
    }

    if (wire.t === 'e') {
      const actionMap = { c: 'create', u: 'update', d: 'delete' } as const
      const action = actionMap[wire.a] ?? 'create'
      return {
        plaintext: '[calendar event]',
        content: {
          type: 'calendar_event',
          action,
          data: wire.d as CalendarEventPayload,
        } satisfies CalendarEventContent,
      }
    }

    if (wire.t === 'o') {
      const actionMap = { c: 'create', u: 'update', d: 'delete' } as const
      const action = actionMap[wire.a] ?? 'create'
      return {
        plaintext: '[map overlay]',
        content: {
          type: 'map_overlay',
          action,
          data: wire.d as MapOverlayPayload,
        } satisfies MapOverlayContent,
      }
    }

    if (wire.t === 'mf') {
      const actionMap = { c: 'create', u: 'update', d: 'delete' } as const
      const action = actionMap[wire.a] ?? 'create'
      return {
        plaintext: '[map feature]',
        content: {
          type: 'map_feature',
          action,
          data: {
            overlay_id: wire.o,
            ...(wire.c && { clinic_id: wire.c }),
            feature: wire.f as unknown as MapFeaturePayload['feature'],
          },
        } satisfies MapFeatureContent,
      }
    }

    if (wire.t === 'p') {
      const actionMap = { c: 'create', u: 'update', d: 'delete' } as const
      const action = actionMap[wire.a] ?? 'create'
      return {
        plaintext: '[property]',
        content: {
          type: 'property_event',
          action,
          entity: wire.e,
          data: wire.d as unknown as PropertyEventPayload,
        } satisfies PropertyEventContent,
      }
    }

    if (wire.t === 'au') {
      const actionMap = { c: 'create', u: 'update', d: 'delete' } as const
      const action = actionMap[wire.a] ?? 'create'
      return {
        plaintext: '[audit]',
        content: {
          type: 'audit_event',
          action,
          data: wire.d as unknown as AuditEventPayload,
        } satisfies AuditEventContent,
      }
    }

    if (wire.t === 'rs') {
      return {
        plaintext: '[readiness summary]',
        content: {
          type: 'readiness_summary',
          data: wire.d,
        } satisfies ReadinessSummaryContent,
      }
    }

    if (wire.t === 'r') {
      const refKind = wire.k === 'ce' ? 'calendar-event' : wire.k === 'pi' ? 'property-item' : 'map-overlay'
      return {
        plaintext: wire.l,
        content: {
          type: 'shared_ref',
          refKind,
          refId: wire.id,
          label: wire.l,
          ...(wire.s && { subLabel: wire.s }),
          ...(wire.f && { featureId: wire.f }),
          ...(replyTo && { replyTo }),
        } satisfies SharedRefContent,
        replyTo,
      }
    }

    if (wire.t === 'sb') {
      const bundleKind = wire.k === 'ce' ? 'calendar-event' : wire.k === 'nb' ? 'note-blocks' : wire.k === 'pi' ? 'property-item' : 'map-overlay'
      return {
        plaintext: wire.l,
        content: {
          type: 'shared_bundle',
          bundleKind,
          path: wire.p,
          key: wire.key,
          contentHash: wire.h,
          label: wire.l,
          ...(wire.s && { subLabel: wire.s }),
          sourceCluster: wire.sc,
          ...(wire.st === 'r2' && { store: 'r2' as const }),
          ...(replyTo && { replyTo }),
        } satisfies SharedBundleContent,
        replyTo,
      }
    }

    if (wire.t === 'ir') {
      return {
        plaintext: '[event intake — request]',
        content: {
          type: 'intake_request',
          intake_id: wire.id,
          clinic_id: wire.c,
          requester_name: wire.n,
          requester_org: wire.o ?? null,
          requester_email: wire.e,
          requested_start: wire.s,
          requested_end: wire.d,
          title: wire.ti,
        } satisfies IntakeRequestContent,
      }
    }

    if (wire.t === 'om') {
      return {
        plaintext: wire.d,
        content: {
          type: 'outside_message',
          message_id: wire.id,
          clinic_id: wire.c,
          requester_name: wire.n,
          text: wire.d,
        } satisfies OutsideMessageContent,
      }
    }

    if (wire.t === 'oer') {
      return {
        plaintext: '[outside reply]',
        content: {
          type: 'outside_entity_reply',
          entity_id: wire.e,
          message_id: wire.id,
          sealed: wire.s,
          created_at: wire.ts,
        } satisfies OutsideEntityReplyContent,
      }
    }

    if (wire.t === 'rx') {
      return {
        plaintext: '[reaction]',
        content: {
          type: 'reaction',
          targetId: wire.id,
          emoji: wire.e,
          ...(wire.r ? { remove: true } : {}),
        } satisfies ReactionContent,
      }
    }

    if (wire.t === 'oc') {
      const content: OncallCallContent = {
        type: 'oncall_call',
        call_id: wire.id,
        clinic_id: wire.c,
        requester_name: wire.n,
        outcome: wire.o,
        ended_at: wire.ea,
        ...(wire.vm
          ? {
              voicemail: {
                key: wire.vm.key,
                path: wire.vm.path,
                mime: wire.vm.mime,
                duration: wire.vm.dur,
                waveform: wire.vm.wf,
                ...(wire.vm.st === 'r2' && { store: 'r2' as const }),
              },
            }
          : {}),
      }
      return { plaintext: '[on-call]', content }
    }
  } catch {
  }

  return {
    plaintext: raw,
    content: { type: 'text', text: raw },
  }
}
