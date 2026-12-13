import { describe, it, expect } from 'vitest'

describe('import order', () => {
  it('systemIdentity can load before useMessagingStore', async () => {
    const sys = await import('../systemIdentity')
    const { useMessagingStore } = await import('../../../stores/useMessagingStore')
    expect(useMessagingStore.getState().peerProfiles[sys.SYSTEM_USER_ID]?.firstName).toBe('System')
  })
})
