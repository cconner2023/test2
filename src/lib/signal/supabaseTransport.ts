
import { supabase } from '../supabase'
import { ok, err, getErrorMessage, type Result } from '../result'
import { fireNotification } from '../notifyDispatcher'
import { createLogger } from '../../Utilities/Logger'
import type { Json } from '../../Types/database.types.generated'
import type { SignalTransport, SendMessageParams, SendBatchParams } from './transport'
import type { SignalMessageRow } from './transportTypes'

const logger = createLogger('SupabaseTransport')

const UNREAD_FETCH_HORIZON_MS = 30 * 24 * 60 * 60 * 1000

export class SupabaseTransport implements SignalTransport {
  name = 'supabase'

  private async runQuery<T>(
    query: () => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>,
    label: string,
    fallback?: T,
  ): Promise<Result<T>> {
    try {
      const { data, error } = await query()
      if (error) {
        logger.error(`${label} error:`, error.message)
        return err(error.message, error.code)
      }
      return ok((data ?? fallback) as T)
    } catch (e) {
      const msg = getErrorMessage(e)
      logger.error(`${label} exception:`, msg)
      return err(msg)
    }
  }

  async sendMessage(params: SendMessageParams): Promise<Result<string>> {
    const result = await this.runQuery<string>(
      () => supabase.rpc('send_signal_message', {
        p_id: params.id,
        p_recipient_id: params.recipientId,
        p_sender_device_id: params.senderDeviceId ?? undefined,
        p_recipient_device_id: params.recipientDeviceId ?? undefined,
        p_message_type: params.messageType,
        p_payload: params.payload as Json,
        p_group_id: params.groupId ?? undefined,
        p_origin_id: params.originId ?? undefined,
      }),
      'sendMessage',
    )
    if (!result.ok) return result

    if (!params.silent) {
      if (params.senderId && params.senderId !== params.recipientId) {
        this.fireNotif(params.recipientId, params.messageType)
      } else if (!params.senderId) {
        this.fireNotif(params.recipientId, params.messageType)
      }
    }

    logger.info(`Message sent to ${params.recipientId} (type=${params.messageType})`)
    return ok(params.id)
  }

  async sendMessageBatch(params: SendBatchParams): Promise<Result<string[]>> {
    if (params.messages.length === 0) return ok([])

    const rows = params.messages.map(m => {
      const row: Record<string, unknown> = {
        id: m.id,
        recipient_id: params.recipientId,
        sender_device_id: params.senderDeviceId ?? null,
        recipient_device_id: m.recipientDeviceId ?? null,
        message_type: m.messageType,
        payload: m.payload,
        group_id: params.groupId ?? null,
        origin_id: params.originId ?? null,
      }
      return row
    })

    const result = await this.runQuery<string[]>(
      () => supabase.rpc('send_signal_messages_batch', { p_messages: rows as unknown as Json }),
      'sendMessageBatch', [],
    )
    if (!result.ok) return result

    if (!params.silent) {
      const firstType = params.messages[0].messageType
      if (params.senderId && params.senderId !== params.recipientId) {
        this.fireNotif(params.recipientId, firstType)
      } else if (!params.senderId) {
        this.fireNotif(params.recipientId, firstType)
      }
    }

    logger.info(`Fan-out: ${params.messages.length} messages sent to ${params.recipientId}`)
    return ok(result.data)
  }

  async fetchUnread(userId: string, deviceId?: string): Promise<Result<SignalMessageRow[]>> {
    const horizon = new Date(Date.now() - UNREAD_FETCH_HORIZON_MS).toISOString()
    return this.runQuery<SignalMessageRow[]>(
      () => supabase.rpc('fetch_unread_signal_messages', {
        p_recipient_id: userId,
        p_device_id: (deviceId ?? null) as string,
        p_since: horizon,
      }),
      'fetchUnread', [],
    )
  }

  async markRead(messageIds: string[], recipientId?: string): Promise<Result<void>> {
    if (messageIds.length === 0) return ok(undefined)
    return this.runQuery(
      () => supabase.rpc('mark_signal_messages_read', {
        p_message_ids: messageIds,
        p_recipient_id: recipientId ?? undefined,
      }),
      'markRead',
    )
  }

  async deleteMessages(messageIds: string[]): Promise<Result<void>> {
    if (messageIds.length === 0) return ok(undefined)
    const result = await this.runQuery<void>(
      () => supabase.from('signal_messages').delete().in('id', messageIds),
      'deleteMessages',
    )
    if (result.ok) logger.info(`Deleted ${messageIds.length} messages from Supabase`)
    return result
  }

  async hardDeleteByOriginId(originIds: string[]): Promise<Result<void>> {
    if (originIds.length === 0) return ok(undefined)

    const rpcResult = await this.runQuery<number>(
      () => supabase.rpc('hard_delete_by_origin_id', { p_origin_ids: originIds }),
      'hardDeleteByOriginId:rpc',
    )
    if (!rpcResult.ok) logger.warn('hardDeleteByOriginId RPC error:', rpcResult.error)

    const directResult = await this.runQuery<void>(
      () => supabase.from('signal_messages').delete().in('origin_id', originIds),
      'hardDeleteByOriginId:direct',
    )
    if (!directResult.ok) logger.warn('hardDeleteByOriginId direct error:', directResult.error)

    logger.info(`Hard-deleted by origin_id: ${originIds.length} origin IDs`)
    return ok(undefined)
  }

  async hardDeleteRecipientOrigin(originIds: string[]): Promise<Result<void>> {
    if (originIds.length === 0) return ok(undefined)

    const rpcResult = await this.runQuery<number>(
      () => supabase.rpc('hard_delete_recipient_origin', { p_origin_ids: originIds }),
      'hardDeleteRecipientOrigin:rpc',
    )
    if (!rpcResult.ok) logger.warn('hardDeleteRecipientOrigin RPC error:', rpcResult.error)
    else logger.info(`Hard-deleted recipient origins cluster-wide: ${rpcResult.data} rows`)
    return ok(undefined)
  }

  async hardDeleteSystemOrigin(originIds: string[]): Promise<Result<void>> {
    if (originIds.length === 0) return ok(undefined)

    const rpcResult = await this.runQuery<number>(
      () => supabase.rpc('hard_delete_system_origin', { p_origin_ids: originIds }),
      'hardDeleteSystemOrigin:rpc',
    )
    if (!rpcResult.ok) logger.warn('hardDeleteSystemOrigin RPC error:', rpcResult.error)
    else logger.info(`Hard-deleted SYSTEM-authored origins: ${rpcResult.data} rows`)
    return ok(undefined)
  }

  async fetchConversation(userId: string, peerId: string, limit: number = 50): Promise<Result<SignalMessageRow[]>> {
    return this.runQuery<SignalMessageRow[]>(
      () => supabase
        .from('signal_messages')
        .select('*')
        .or(
          `and(sender_id.eq.${userId},recipient_id.eq.${peerId}),` +
          `and(sender_id.eq.${peerId},recipient_id.eq.${userId})`
        )
        .order('created_at', { ascending: false })
        .limit(limit),
      'fetchConversation', [],
    )
  }

  async fetchGroupConversation(groupId: string, limit: number = 50): Promise<Result<SignalMessageRow[]>> {
    return this.runQuery<SignalMessageRow[]>(
      () => supabase
        .from('signal_messages')
        .select('*')
        .eq('group_id', groupId)
        .order('created_at', { ascending: false })
        .limit(limit),
      'fetchGroupConversation', [],
    )
  }

  isAvailable(): boolean {
    return navigator.onLine
  }

  private fireNotif(recipientId: string, messageType: string): void {
    if (messageType !== 'message' && messageType !== 'initial' && messageType !== 'request') return

    fireNotification({
      user_id: recipientId,
      title: 'ADTMC',
      body: 'New Message',
      type: 'signal_message',
    })
  }
}
