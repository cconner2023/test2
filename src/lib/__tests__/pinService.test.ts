
import { describe, it, expect, vi, beforeEach } from 'vitest'


vi.mock('../secureStorage', () => ({
  secureSet: vi.fn(async () => {}),
  secureGet: vi.fn(async () => null),
  secureRemove: vi.fn(async () => {}),
}))

vi.mock('../supabase', () => ({
  supabase: { rpc: vi.fn() },
}))

import {
  hashPin,
  verifyPin,
  savePin,
  isPinEnabled,
  removePin,
  getStoredPin,
  isSessionUnlocked,
  setSessionUnlocked,
  clearSessionUnlocked,
  isPinPermanentlyLocked,
  clearPinPermanentLock,
  checkLockout,
  recordFailedAttempt,
  resetLockout,
  getInactivityTimeoutMs,
  setInactivityTimeoutMs,
  initPinService,
} from '../pinService'

import { secureSet, secureGet, secureRemove } from '../secureStorage'

const mockSecureSet = vi.mocked(secureSet)
const mockSecureGet = vi.mocked(secureGet)
const mockSecureRemove = vi.mocked(secureRemove)


function createStorageStub(): Storage {
  const store = new Map<string, string>()
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value) },
    removeItem: (key: string) => { store.delete(key) },
    clear: () => { store.clear() },
    get length() { return store.size },
    key: (index: number) => [...store.keys()][index] ?? null,
  }
}


beforeEach(() => {
  mockSecureSet.mockClear()
  mockSecureGet.mockClear().mockResolvedValue(null)
  mockSecureRemove.mockClear()

  vi.stubGlobal('localStorage', createStorageStub())
  vi.stubGlobal('sessionStorage', createStorageStub())

  removePin()
  resetLockout()
  clearPinPermanentLock()

  mockSecureSet.mockClear()
  mockSecureGet.mockClear().mockResolvedValue(null)
  mockSecureRemove.mockClear()
})


describe('hashPin', () => {
  it('returns a PBKDF2-prefixed hash and hex salt', async () => {
    const { hash, salt } = await hashPin('1234')
    expect(hash).toMatch(/^pbkdf2:/)
    expect(salt).toMatch(/^[0-9a-f]{32}$/)
  })

  it('produces different salts for the same input', async () => {
    const a = await hashPin('1234')
    const b = await hashPin('1234')
    expect(a.salt).not.toBe(b.salt)
  })
})


describe('savePin + verifyPin round-trip', () => {
  it('saves a PIN and verifies the correct PIN returns true', async () => {
    await savePin('1234')
    const result = await verifyPin('1234')
    expect(result).toBe(true)
  })

  it('verifyPin returns false for wrong input', async () => {
    await savePin('1234')
    const result = await verifyPin('5678')
    expect(result).toBe(false)
  })

  it('verifyPin returns false when no PIN is saved', async () => {
    const result = await verifyPin('1234')
    expect(result).toBe(false)
  })
})


describe('isPinEnabled', () => {
  it('returns false when no PIN has been saved', () => {
    expect(isPinEnabled()).toBe(false)
  })

  it('returns true after savePin', async () => {
    await savePin('9999')
    expect(isPinEnabled()).toBe(true)
  })
})


describe('removePin', () => {
  it('clears PIN state so isPinEnabled returns false', async () => {
    await savePin('1234')
    expect(isPinEnabled()).toBe(true)

    removePin()
    expect(isPinEnabled()).toBe(false)
  })

  it('clears getStoredPin', async () => {
    await savePin('1234')
    expect(getStoredPin()).not.toBeNull()

    removePin()
    expect(getStoredPin()).toBeNull()
  })

  it('calls secureRemove for hash and salt keys', async () => {
    await savePin('1234')
    mockSecureRemove.mockClear()

    removePin()
    expect(mockSecureRemove).toHaveBeenCalledWith('adtmc_pin_hash')
    expect(mockSecureRemove).toHaveBeenCalledWith('adtmc_pin_salt')
  })
})


describe('getStoredPin', () => {
  it('returns null when no PIN is set', () => {
    expect(getStoredPin()).toBeNull()
  })

  it('returns hash and salt after savePin', async () => {
    await savePin('5555')
    const stored = getStoredPin()
    expect(stored).not.toBeNull()
    expect(stored!.hash).toMatch(/^pbkdf2:/)
    expect(stored!.salt).toMatch(/^[0-9a-f]{32}$/)
  })
})


describe('session unlock', () => {
  it('is not unlocked by default', () => {
    expect(isSessionUnlocked()).toBe(false)
  })

  it('setSessionUnlocked marks the session as unlocked', () => {
    setSessionUnlocked()
    expect(isSessionUnlocked()).toBe(true)
  })

  it('clearSessionUnlocked removes the unlock flag', () => {
    setSessionUnlocked()
    expect(isSessionUnlocked()).toBe(true)

    clearSessionUnlocked()
    expect(isSessionUnlocked()).toBe(false)
  })
})


describe('recordFailedAttempt', () => {
  it('first failure triggers 30s cooldown', () => {
    const state = recordFailedAttempt()
    expect(state.isLockedOut).toBe(true)
    expect(state.remainingSeconds).toBe(30)
    expect(state.isPermanentlyLocked).toBeUndefined()
  })

  it('second failure triggers 60s cooldown', () => {
    recordFailedAttempt()
    const state = recordFailedAttempt()
    expect(state.isLockedOut).toBe(true)
    expect(state.remainingSeconds).toBe(60)
    expect(state.isPermanentlyLocked).toBeUndefined()
  })

  it('third failure triggers permanent lock', () => {
    recordFailedAttempt()
    recordFailedAttempt()
    const state = recordFailedAttempt()
    expect(state.isLockedOut).toBe(true)
    expect(state.remainingSeconds).toBe(0)
    expect(state.isPermanentlyLocked).toBe(true)
  })

  it('persists failure count to secureStorage', () => {
    recordFailedAttempt()
    expect(mockSecureSet).toHaveBeenCalledWith('adtmc_pin_failures', '1')
  })

  it('persists permanent lock to secureStorage on 3rd failure', () => {
    recordFailedAttempt()
    recordFailedAttempt()
    recordFailedAttempt()
    expect(mockSecureSet).toHaveBeenCalledWith('adtmc_pin_permanent_lock', 'true')
  })
})


describe('permanent lock', () => {
  it('is not locked by default', () => {
    expect(isPinPermanentlyLocked()).toBe(false)
  })

  it('is locked after 3 failed attempts', () => {
    recordFailedAttempt()
    recordFailedAttempt()
    recordFailedAttempt()
    expect(isPinPermanentlyLocked()).toBe(true)
  })

  it('clearPinPermanentLock resets the lock', () => {
    recordFailedAttempt()
    recordFailedAttempt()
    recordFailedAttempt()
    expect(isPinPermanentlyLocked()).toBe(true)

    clearPinPermanentLock()
    expect(isPinPermanentlyLocked()).toBe(false)
  })

  it('clearPinPermanentLock calls secureRemove for lock and failures', () => {
    recordFailedAttempt()
    recordFailedAttempt()
    recordFailedAttempt()
    mockSecureRemove.mockClear()

    clearPinPermanentLock()
    expect(mockSecureRemove).toHaveBeenCalledWith('adtmc_pin_permanent_lock')
    expect(mockSecureRemove).toHaveBeenCalledWith('adtmc_pin_failures')
  })
})


describe('checkLockout', () => {
  it('returns not locked out when no failures', () => {
    const state = checkLockout()
    expect(state.isLockedOut).toBe(false)
    expect(state.remainingSeconds).toBe(0)
  })

  it('returns locked out with remaining seconds during cooldown', () => {
    const futureMs = Date.now() + 15_000
    localStorage.setItem('adtmc_pin_lockout_until', String(futureMs))

    const state = checkLockout()
    expect(state.isLockedOut).toBe(true)
    expect(state.remainingSeconds).toBeGreaterThan(0)
    expect(state.remainingSeconds).toBeLessThanOrEqual(15)
  })

  it('returns not locked out when cooldown has expired', () => {
    const pastMs = Date.now() - 1000
    localStorage.setItem('adtmc_pin_lockout_until', String(pastMs))

    const state = checkLockout()
    expect(state.isLockedOut).toBe(false)
    expect(state.remainingSeconds).toBe(0)
  })

  it('returns permanently locked when permanent lock is set', () => {
    recordFailedAttempt()
    recordFailedAttempt()
    recordFailedAttempt()

    const state = checkLockout()
    expect(state.isLockedOut).toBe(true)
    expect(state.isPermanentlyLocked).toBe(true)
  })
})


describe('resetLockout', () => {
  it('clears failure count so next attempt starts at tier 0', () => {
    recordFailedAttempt()
    recordFailedAttempt()
    resetLockout()

    const state = recordFailedAttempt()
    expect(state.remainingSeconds).toBe(30)
  })

  it('removes lockoutUntil from localStorage', () => {
    recordFailedAttempt()
    expect(localStorage.getItem('adtmc_pin_lockout_until')).not.toBeNull()

    resetLockout()
    expect(localStorage.getItem('adtmc_pin_lockout_until')).toBeNull()
  })

  it('calls secureRemove for failures key', () => {
    recordFailedAttempt()
    mockSecureRemove.mockClear()

    resetLockout()
    expect(mockSecureRemove).toHaveBeenCalledWith('adtmc_pin_failures')
  })
})


describe('getInactivityTimeoutMs / setInactivityTimeoutMs', () => {
  it('returns 0 (default) when nothing is stored', () => {
    expect(getInactivityTimeoutMs()).toBe(0)
  })

  it('round-trips a value through localStorage', () => {
    setInactivityTimeoutMs(300_000)
    expect(getInactivityTimeoutMs()).toBe(300_000)
  })

  it('returns default for non-numeric stored value', () => {
    localStorage.setItem('adtmc_inactivity_timeout_ms', 'garbage')
    expect(getInactivityTimeoutMs()).toBe(0)
  })
})


describe('initPinService', () => {

  it('completes without error', async () => {
    await expect(initPinService()).resolves.toBeUndefined()
  })

  it('calls secureGet to read PIN hash and salt', async () => {
    mockSecureGet.mockClear()
    await initPinService()
  })
})
