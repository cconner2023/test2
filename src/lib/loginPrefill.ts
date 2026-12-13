
const LAST_EMAIL_KEY = 'adtmc_last_signin_email'
const REQUEST_DRAFT_KEY = 'adtmc_account_request_draft'

const DRAFT_TTL_MS = 14 * 24 * 60 * 60 * 1000

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
  }
}

function drop(key: string) {
  try {
    localStorage.removeItem(key)
  } catch {
  }
}


export function rememberSignInEmail(email: string) {
  const trimmed = email.trim()
  if (trimmed) write(LAST_EMAIL_KEY, trimmed)
}

export function getRememberedEmail(): string {
  return read(LAST_EMAIL_KEY)?.trim() ?? ''
}

export function forgetRememberedEmail() {
  drop(LAST_EMAIL_KEY)
}


export interface DerivedName {
  firstName: string
  lastName: string
  middleInitial: string
}

const AFFILIATION_SUFFIXES = new Set(['mil', 'civ', 'ctr'])

function titleCase(token: string): string {
  return token.replace(/[a-z]+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1))
}

export function parseNameFromEmail(email: string): DerivedName {
  const blank: DerivedName = { firstName: '', lastName: '', middleInitial: '' }

  const local = email.trim().toLowerCase().split('@')[0]
  if (!local) return blank

  const parts = local
    .split('.')
    .map((p) => p.replace(/\d+$/, '').trim())
    .filter(Boolean)

  while (parts.length > 2 && AFFILIATION_SUFFIXES.has(parts[parts.length - 1])) {
    parts.pop()
  }
  if (parts.length < 2) return blank

  const first = parts[0]
  const last = parts[parts.length - 1]
  const middle = parts.length > 2 ? parts[1] : ''

  return {
    firstName: first.length > 1 ? titleCase(first) : '',
    lastName: last.length > 1 ? titleCase(last) : '',
    middleInitial: middle ? middle.charAt(0).toUpperCase() : '',
  }
}

export function componentFromEmail(email: string): string {
  const domain = email.trim().toLowerCase().split('@')[1]
  if (!domain) return ''
  if (/(^|\.)army\.mil$/.test(domain)) return 'USA'
  if (/(^|\.)navy\.mil$/.test(domain)) return 'USN'
  if (/(^|\.)(usmc|marines)\.mil$/.test(domain)) return 'USMC'
  if (/(^|\.)af\.mil$/.test(domain)) return 'USAF'
  return ''
}


export interface AccountRequestDraft {
  email: string
  firstName: string
  lastName: string
  middleInitial: string
  credential: string
  component: string
  rank: string
  uic: string
  notes: string
  savedAt: number
}

export type AccountRequestDraftFields = Omit<AccountRequestDraft, 'savedAt'>

export function saveRequestDraft(fields: AccountRequestDraftFields) {
  const hasContent = Object.values(fields).some((v) => v.trim())
  if (!hasContent) {
    clearRequestDraft()
    return
  }
  write(REQUEST_DRAFT_KEY, JSON.stringify({ ...fields, savedAt: Date.now() }))
}

export function readRequestDraft(): AccountRequestDraftFields | null {
  const raw = read(REQUEST_DRAFT_KEY)
  if (!raw) return null
  try {
    const { savedAt, ...fields } = JSON.parse(raw) as AccountRequestDraft
    if (!savedAt || Date.now() - savedAt > DRAFT_TTL_MS) {
      clearRequestDraft()
      return null
    }
    return {
      email: fields.email ?? '',
      firstName: fields.firstName ?? '',
      lastName: fields.lastName ?? '',
      middleInitial: fields.middleInitial ?? '',
      credential: fields.credential ?? '',
      component: fields.component ?? '',
      rank: fields.rank ?? '',
      uic: fields.uic ?? '',
      notes: fields.notes ?? '',
    }
  } catch {
    clearRequestDraft()
    return null
  }
}

export function clearRequestDraft() {
  drop(REQUEST_DRAFT_KEY)
}
