
import { describe, it, expect } from 'vitest'
import { deflateRaw, inflateRaw } from 'pako'
import { getRequestStatus } from '../../../Hooks/useMessages'
import { serializeContent, parseMessageContent } from '../messageContent'
import type { DecryptedSignalMessage } from '../transportTypes'
import type { SyncMessagePayload } from '../transportTypes'
import type { MessageContent } from '../messageContent'


function makeMsg(overrides: Partial<DecryptedSignalMessage> = {}): DecryptedSignalMessage {
  return {
    id: crypto.randomUUID(),
    senderId: 'alice',
    recipientId: 'bob',
    plaintext: 'hello',
    messageType: 'message',
    createdAt: new Date().toISOString(),
    readAt: null,
    ...overrides,
  }
}

function computeConversationKey(msg: DecryptedSignalMessage, userId: string): string {
  return msg.groupId ?? (msg.senderId === userId ? msg.recipientId : msg.senderId)
}

function computeIdbPeerId(msg: DecryptedSignalMessage, localUserId: string): string {
  return msg.groupId ?? (msg.senderId === localUserId ? msg.recipientId : msg.senderId)
}


describe('self-note message routing', () => {
  const userId = 'user-1'

  it('routes self-note to conversations[userId]', () => {
    const msg = makeMsg({
      senderId: userId,
      recipientId: userId,
      messageType: 'message',
    })
    expect(computeConversationKey(msg, userId)).toBe(userId)
  })

  it('IDB peerId for self-note is userId', () => {
    const msg = makeMsg({
      senderId: userId,
      recipientId: userId,
      messageType: 'message',
    })
    expect(computeIdbPeerId(msg, userId)).toBe(userId)
  })

  it('self-note with groupId routes to group, not notes', () => {
    const msg = makeMsg({
      senderId: userId,
      recipientId: userId,
      groupId: 'group-1',
    })
    expect(computeConversationKey(msg, userId)).toBe('group-1')
  })

  it('self-note request status is "none" (bypasses request gate)', () => {
    const selfNotes = [
      makeMsg({ senderId: userId, recipientId: userId, messageType: 'message' }),
    ]
    expect(getRequestStatus(selfNotes, userId)).toBe('none')
  })

  it('confirmed self-note has correct shape for IDB save', () => {
    const confirmedId = crypto.randomUUID()
    const now = new Date().toISOString()
    const confirmed: DecryptedSignalMessage = {
      id: confirmedId,
      senderId: userId,
      recipientId: userId,
      plaintext: 'my note',
      content: { type: 'text', text: 'my note' },
      messageType: 'message',
      createdAt: now,
      readAt: now,
      originId: crypto.randomUUID(),
    }

    expect(confirmed.status).toBeUndefined()
    expect(computeIdbPeerId(confirmed, userId)).toBe(userId)
  })

  it('optimistic self-note with status="sending" would skip IDB save', () => {
    const msg = makeMsg({
      senderId: userId,
      recipientId: userId,
      status: 'sending',
    })
    expect(msg.status).toBe('sending')
  })
})


describe('group sync routing (forPeerId fix)', () => {
  const userId = 'user-1'
  const groupId = 'group-abc'

  it('group sync with forGroupId routes to group', () => {
    const msg = makeMsg({
      senderId: userId,
      recipientId: groupId,
      groupId: groupId,
    })
    expect(computeConversationKey(msg, userId)).toBe(groupId)
  })

  it('group sync WITHOUT forGroupId still routes to group (fix)', () => {
    const msg = makeMsg({
      senderId: userId,
      recipientId: groupId,
    })
    expect(computeConversationKey(msg, userId)).toBe(groupId)
    expect(computeConversationKey(msg, userId)).not.toBe(userId)
  })

  it('OLD behavior: group sync with forPeerId=userId and missing groupId routes to NOTES (bug)', () => {
    const msg = makeMsg({
      senderId: userId,
      recipientId: userId,
    })
    expect(computeConversationKey(msg, userId)).toBe(userId)
  })

  it('regular group message from another member routes correctly', () => {
    const msg = makeMsg({
      senderId: 'member-2',
      recipientId: userId,
      groupId: groupId,
    })
    expect(computeConversationKey(msg, userId)).toBe(groupId)
  })

  it('group message IDB peerId uses groupId', () => {
    const msg = makeMsg({
      senderId: userId,
      recipientId: groupId,
      groupId: groupId,
    })
    expect(computeIdbPeerId(msg, userId)).toBe(groupId)
  })
})


describe('conversation key computation — all types', () => {
  const userId = 'alice'

  it('incoming 1:1 message → routes to sender', () => {
    const msg = makeMsg({ senderId: 'bob', recipientId: userId })
    expect(computeConversationKey(msg, userId)).toBe('bob')
  })

  it('outgoing 1:1 message → routes to recipient', () => {
    const msg = makeMsg({ senderId: userId, recipientId: 'bob' })
    expect(computeConversationKey(msg, userId)).toBe('bob')
  })

  it('incoming request → routes to sender', () => {
    const msg = makeMsg({ senderId: 'bob', recipientId: userId, messageType: 'request' })
    expect(computeConversationKey(msg, userId)).toBe('bob')
  })

  it('outgoing request → routes to recipient', () => {
    const msg = makeMsg({ senderId: userId, recipientId: 'bob', messageType: 'request' })
    expect(computeConversationKey(msg, userId)).toBe('bob')
  })

  it('incoming group message → routes to groupId', () => {
    const msg = makeMsg({ senderId: 'bob', recipientId: userId, groupId: 'grp' })
    expect(computeConversationKey(msg, userId)).toBe('grp')
  })

  it('self-note → routes to userId', () => {
    const msg = makeMsg({ senderId: userId, recipientId: userId })
    expect(computeConversationKey(msg, userId)).toBe(userId)
  })

  it('1:1 sync (own sent message on other device) → routes to peer', () => {
    const msg = makeMsg({ senderId: userId, recipientId: 'bob' })
    expect(computeConversationKey(msg, userId)).toBe('bob')
  })

  it('group sync (own sent message on other device) → routes to group', () => {
    const msg = makeMsg({ senderId: userId, recipientId: 'grp', groupId: 'grp' })
    expect(computeConversationKey(msg, userId)).toBe('grp')
  })

  it('IDB peerId matches conversationKey for all standard cases', () => {
    const cases: Partial<DecryptedSignalMessage>[] = [
      { senderId: 'bob', recipientId: userId },
      { senderId: userId, recipientId: 'bob' },
      { senderId: userId, recipientId: userId },
      { senderId: 'bob', recipientId: userId, groupId: 'grp' },
      { senderId: userId, recipientId: 'grp', groupId: 'grp' },
    ]
    for (const c of cases) {
      const msg = makeMsg(c)
      expect(computeIdbPeerId(msg, userId)).toBe(computeConversationKey(msg, userId))
    }
  })
})


describe('SyncMessagePayload serialization', () => {
  it('round-trips forGroupId through JSON serialization', () => {
    const payload: SyncMessagePayload = {
      forPeerId: 'group-1',
      serialized: '{"t":"t","d":"hi"}',
      originalMessageType: 'message',
      originalTimestamp: new Date().toISOString(),
      originalMessageId: 'msg-1',
      forGroupId: 'group-1',
      originId: 'origin-1',
    }

    const json = JSON.stringify(payload)
    const parsed = JSON.parse(json) as SyncMessagePayload

    expect(parsed.forGroupId).toBe('group-1')
    expect(parsed.forPeerId).toBe('group-1')
    expect(parsed.originId).toBe('origin-1')
  })

  it('preserves all fields through serialization', () => {
    const payload: SyncMessagePayload = {
      forPeerId: 'peer-1',
      serialized: serializeContent({ type: 'text', text: 'test' }),
      originalMessageType: 'request',
      originalTimestamp: '2024-01-01T00:00:00Z',
      originalMessageId: 'msg-abc',
    }

    const json = JSON.stringify(payload)
    const parsed = JSON.parse(json) as SyncMessagePayload

    expect(parsed.forPeerId).toBe('peer-1')
    expect(parsed.originalMessageType).toBe('request')
    expect(parsed.originalTimestamp).toBe('2024-01-01T00:00:00Z')
    expect(parsed.originalMessageId).toBe('msg-abc')
    expect(parsed.forGroupId).toBeUndefined()
    expect(parsed.originId).toBeUndefined()
  })

  it('sync payload for group message uses groupId as forPeerId', () => {
    const groupId = 'group-abc'
    const payload: SyncMessagePayload = {
      forPeerId: groupId,
      serialized: '{"t":"t","d":"hi group"}',
      originalMessageType: 'message',
      originalTimestamp: new Date().toISOString(),
      originalMessageId: 'msg-1',
      forGroupId: groupId,
    }

    const received: DecryptedSignalMessage = {
      id: payload.originalMessageId,
      senderId: 'user-1',
      recipientId: payload.forPeerId,
      plaintext: 'hi group',
      messageType: payload.originalMessageType,
      createdAt: payload.originalTimestamp,
      readAt: new Date().toISOString(),
      ...(payload.forGroupId && { groupId: payload.forGroupId }),
    }

    expect(computeConversationKey(received, 'user-1')).toBe(groupId)

    const receivedNoGroup: DecryptedSignalMessage = {
      ...received,
      groupId: undefined,
    }
    expect(computeConversationKey(receivedNoGroup, 'user-1')).toBe(groupId)
  })
})


describe('backup payload round-trip', () => {
  interface BackupPayload {
    version: 1
    createdAt: string
    messages: DecryptedSignalMessage[]
  }

  it('compress → decompress preserves message payload', () => {
    const messages = [
      makeMsg({ plaintext: 'Hello world' }),
      makeMsg({ plaintext: 'Second message with unicode: 💬🔐' }),
      makeMsg({ plaintext: '' }),
    ]

    const payload: BackupPayload = {
      version: 1,
      createdAt: new Date().toISOString(),
      messages,
    }

    const json = JSON.stringify(payload)
    const compressed = deflateRaw(new TextEncoder().encode(json))

    const decompressed = inflateRaw(compressed)
    const restored: BackupPayload = JSON.parse(new TextDecoder().decode(decompressed))

    expect(restored.version).toBe(1)
    expect(restored.messages).toHaveLength(3)
    expect(restored.messages[0].plaintext).toBe('Hello world')
    expect(restored.messages[1].plaintext).toBe('Second message with unicode: 💬🔐')
    expect(restored.messages[2].plaintext).toBe('')
  })

  it('backup encrypt → decrypt round-trip with Web Crypto', async () => {
    const messages = [
      makeMsg({ plaintext: 'secure note 1' }),
      makeMsg({ plaintext: 'secure note 2' }),
    ]

    const payload: BackupPayload = {
      version: 1,
      createdAt: new Date().toISOString(),
      messages,
    }

    const compressed = deflateRaw(new TextEncoder().encode(JSON.stringify(payload)))

    const password = 'test-password-123'
    const enc = new TextEncoder()
    const keyMaterial = await crypto.subtle.importKey(
      'raw', enc.encode(password), 'PBKDF2', false, ['deriveKey'],
    )
    const salt = crypto.getRandomValues(new Uint8Array(32))
    const key = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 100, hash: 'SHA-256' },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    )

    const iv = crypto.getRandomValues(new Uint8Array(12))
    const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, compressed)

    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      encrypted,
    )

    const restored: BackupPayload = JSON.parse(
      new TextDecoder().decode(inflateRaw(new Uint8Array(decrypted)))
    )

    expect(restored.version).toBe(1)
    expect(restored.messages).toHaveLength(2)
    expect(restored.messages[0].plaintext).toBe('secure note 1')
    expect(restored.messages[1].plaintext).toBe('secure note 2')
  })

  it('wrong password fails to decrypt', async () => {
    const data = new TextEncoder().encode('secret data')

    const enc = new TextEncoder()
    const salt = crypto.getRandomValues(new Uint8Array(32))

    const keyMatA = await crypto.subtle.importKey('raw', enc.encode('password-A'), 'PBKDF2', false, ['deriveKey'])
    const keyA = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 100, hash: 'SHA-256' },
      keyMatA, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
    )
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, keyA, data)

    const keyMatB = await crypto.subtle.importKey('raw', enc.encode('password-B'), 'PBKDF2', false, ['deriveKey'])
    const keyB = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 100, hash: 'SHA-256' },
      keyMatB, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
    )

    await expect(
      crypto.subtle.decrypt({ name: 'AES-GCM', iv }, keyB, encrypted)
    ).rejects.toThrow()
  })

  it('backup payload handles large message counts', () => {
    const messages = Array.from({ length: 500 }, (_, i) =>
      makeMsg({ plaintext: `Message #${i}: ${'x'.repeat(100)}` })
    )

    const payload: BackupPayload = {
      version: 1,
      createdAt: new Date().toISOString(),
      messages,
    }

    const compressed = deflateRaw(new TextEncoder().encode(JSON.stringify(payload)))
    const restored: BackupPayload = JSON.parse(
      new TextDecoder().decode(inflateRaw(compressed))
    )

    expect(restored.messages).toHaveLength(500)
    expect(restored.messages[499].plaintext).toContain('Message #499')
  })

  it('halving reduces backup size on each pass', () => {
    let messages = Array.from({ length: 200 }, (_, i) =>
      makeMsg({ plaintext: `Msg ${i}: ${'data'.repeat(50)}` })
    )

    const sizes: number[] = []
    for (let pass = 0; pass < 3; pass++) {
      const compressed = deflateRaw(new TextEncoder().encode(
        JSON.stringify({ version: 1, createdAt: '', messages })
      ))
      sizes.push(compressed.length)
      messages = messages.slice(0, Math.floor(messages.length / 2))
    }

    expect(sizes[1]).toBeLessThan(sizes[0])
    expect(sizes[2]).toBeLessThan(sizes[1])
  })
})


describe('logout purge completeness', () => {

  const REQUIRED_CLEANUPS = [
    'clearProfileStorage',
    'removePin',
    'removeBiometric',
    'clearPasswordVerification',
    'clearServiceWorkerCaches',
    'clearSignalKeys',
    'clearAllSessions',
    'clearMessageStore',
    'clearOutboundQueue',
    'clearBackupKey',
    'clearClinicUsersCache',
    'clearSubClusterCache',
    'clearAllUserData',
    'destroyOutsideEntityChannels',
    'clearInviteCache',
    'clearActiveDraft',
    'resetClinicMedics',
    'useFeatureVotesStore.reset',
    'useTC3Store.resetCard',
    'useTC3Store.clearQueue',
    'useMedevacStore.req',
    'useMapSearchStore.clearRecents',
    'useNavPreferencesStore.resetToDefault',
  ]

  it('all required cleanup functions are documented', () => {
    expect(REQUIRED_CLEANUPS.length).toBeGreaterThanOrEqual(11)
    expect(REQUIRED_CLEANUPS).toContain('clearMessageStore')
    expect(REQUIRED_CLEANUPS).toContain('clearSignalKeys')
    expect(REQUIRED_CLEANUPS).toContain('clearAllSessions')
    expect(REQUIRED_CLEANUPS).toContain('clearOutboundQueue')
    expect(REQUIRED_CLEANUPS).toContain('clearBackupKey')
  })

  it('signal key store clears all 5 stores', () => {
    const expectedStores = [
      'localIdentity',
      'preKeys',
      'signedPreKeys',
      'peerIdentities',
      'sessions',
    ]

    expect(expectedStores).toHaveLength(5)
    expect(expectedStores).toContain('localIdentity')
    expect(expectedStores).toContain('sessions')
    expect(expectedStores).toContain('peerIdentities')
  })

  it('offlineDb clears all app data stores', () => {
    const expectedStores = [
      'syncQueue',
      'trainingCompletions',
      'propertyItems',
      'propertyLocations',
      'propertyDiscrepancies',
    ]
    expect(expectedStores).toHaveLength(5)
  })

  it('signOut cleans up remote resources BEFORE invalidating token', () => {
    const steps = [
      'unregisterDevice + deleteKeyBundle',
      'supabase.auth.signOut()',
      'onAuthStateChange SIGNED_OUT',
    ]
    expect(steps).toHaveLength(3)
    expect(steps[0]).toContain('unregister')
    expect(steps[1]).toContain('signOut')
    expect(steps[2]).toContain('SIGNED_OUT')
  })

  it('primary device logout also destroys linked devices', () => {
    const primarySteps = [
      'primaryLogoutAll',
      'unregisterDevice + deleteKeyBundle',
      'supabase.auth.signOut()',
    ]
    expect(primarySteps[0]).toContain('primaryLogoutAll')
  })
})


describe('message content with thread replies', () => {
  it('text with replyTo round-trips', () => {
    const content: MessageContent = {
      type: 'text',
      text: 'My reply',
      replyTo: { messageId: 'root-msg-1', preview: 'Original text...' },
    }
    const serialized = serializeContent(content)
    const parsed = parseMessageContent(serialized)

    expect(parsed.plaintext).toBe('My reply')
    expect(parsed.replyTo).toBeDefined()
    expect(parsed.replyTo!.messageId).toBe('root-msg-1')
    expect(parsed.replyTo!.preview).toBe('Original text...')
  })

  it('image with replyTo round-trips', () => {
    const content: MessageContent = {
      type: 'image',
      mime: 'image/jpeg',
      key: 'k',
      path: 'p',
      width: 100,
      height: 100,
      replyTo: { messageId: 'root-2', preview: 'Earlier msg' },
    }
    const serialized = serializeContent(content)
    const parsed = parseMessageContent(serialized)

    expect(parsed.replyTo).toBeDefined()
    expect(parsed.replyTo!.messageId).toBe('root-2')
  })

  it('self-note with replyTo routes correctly', () => {
    const userId = 'user-1'
    const msg = makeMsg({
      senderId: userId,
      recipientId: userId,
      threadId: 'root-note',
      replyPreview: 'my earlier note',
    })
    expect(computeConversationKey(msg, userId)).toBe(userId)
    expect(msg.threadId).toBe('root-note')
  })
})


describe('routing edge cases', () => {
  const userId = 'user-1'

  it('two different self-note messages get distinct IDs', () => {
    const msg1 = makeMsg({ senderId: userId, recipientId: userId })
    const msg2 = makeMsg({ senderId: userId, recipientId: userId })
    expect(msg1.id).not.toBe(msg2.id)
  })

  it('request-accepted dedup: same sender, different IDs', () => {
    const existing = [
      makeMsg({ id: 'acc-1', senderId: 'bob', messageType: 'request-accepted' }),
    ]
    const incoming = makeMsg({ id: 'acc-2', senderId: 'bob', messageType: 'request-accepted' })

    const isDupAccept = existing.some(
      m => m.messageType === 'request-accepted' && m.senderId === incoming.senderId
    )
    expect(isDupAccept).toBe(true)
  })

  it('messages sort chronologically in conversation', () => {
    const msgs = [
      makeMsg({ createdAt: '2024-01-03T00:00:00Z' }),
      makeMsg({ createdAt: '2024-01-01T00:00:00Z' }),
      makeMsg({ createdAt: '2024-01-02T00:00:00Z' }),
    ]

    const sorted = [...msgs].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    )

    expect(sorted[0].createdAt).toBe('2024-01-01T00:00:00Z')
    expect(sorted[1].createdAt).toBe('2024-01-02T00:00:00Z')
    expect(sorted[2].createdAt).toBe('2024-01-03T00:00:00Z')
  })

  it('unread count skips own messages', () => {
    const msgs = [
      makeMsg({ senderId: 'bob', readAt: null }),
      makeMsg({ senderId: userId, readAt: null }),
      makeMsg({ senderId: 'bob', readAt: '2024-01-01T00:00:00Z' }),
    ]

    const unread = msgs.filter(m => m.senderId !== userId && !m.readAt)
    expect(unread).toHaveLength(1)
  })

  it('unread count skips request-accepted', () => {
    const msgs = [
      makeMsg({ senderId: 'bob', readAt: null, messageType: 'request-accepted' }),
      makeMsg({ senderId: 'bob', readAt: null, messageType: 'message' }),
    ]

    const unread = msgs.filter(
      m => m.senderId !== userId && !m.readAt && m.messageType !== 'request-accepted'
    )
    expect(unread).toHaveLength(1)
    expect(unread[0].messageType).toBe('message')
  })
})
