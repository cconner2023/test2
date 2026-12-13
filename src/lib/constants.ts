export const SYNC = {
  MAX_RETRIES: 5,
  BATCH_SIZE: 20,
  INITIAL_BACKOFF_MS: 1000,
  MAX_BACKOFF_MS: 30000,
  PERIODIC_CHECK_MS: 30000,
} as const

export const SECURITY = {
  MIN_PASSWORD_LENGTH: 12,
  SALT_BYTES: 16,
  PIN_MAX_ATTEMPTS: 3,
  LOCKOUT_BASE_SECONDS: 30,
  LOCKOUT_MAX_SECONDS: 300,
} as const

export const PASSWORD_RULES = [
  { label: `${SECURITY.MIN_PASSWORD_LENGTH}+ characters`, message: `Password must be at least ${SECURITY.MIN_PASSWORD_LENGTH} characters`, test: (p: string) => p.length >= SECURITY.MIN_PASSWORD_LENGTH },
  { label: 'Uppercase letter', message: 'Password must contain at least one uppercase letter', test: (p: string) => /[A-Z]/.test(p) },
  { label: 'Lowercase letter', message: 'Password must contain at least one lowercase letter', test: (p: string) => /[a-z]/.test(p) },
  { label: 'Number', message: 'Password must contain at least one digit', test: (p: string) => /[0-9]/.test(p) },
  { label: 'Special character', message: 'Password must contain at least one special character', test: (p: string) => /[^A-Za-z0-9]/.test(p) },
] as const

export function validatePasswordComplexity(password: string): string | null {
  return PASSWORD_RULES.find(r => !r.test(password))?.message ?? null
}

export const STORAGE = {
  DB_VERSION: 3,
  SYNC_CLEANUP_DAYS: 7,
} as const

export const SIGNAL = {
  PREKEY_BATCH_SIZE: 100,
  SIGNED_PREKEY_ROTATION_DAYS: 7,
  CURVE: 'P-256',
  MAX_SKIP: 256,
  MAX_DEVICES_PER_USER: 10,
  STALE_DEVICE_DAYS: 90,
  SIGNED_PREKEY_MAX_AGE_DAYS: 30,
  BACKUP_MAX_MESSAGES: 5000,
  BACKUP_MAX_BYTES: 5_000_000,
  BACKUP_DEBOUNCE_MS: 30_000,
  BACKUP_PBKDF2_ITERATIONS: 600_000,
} as const

export const VAULT = {
  DEVICE_ID: 'vault',
  PREKEY_BATCH_SIZE: 500,
  KDF_ITERATIONS: 600_000,
} as const
