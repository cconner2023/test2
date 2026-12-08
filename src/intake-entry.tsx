import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createClient } from '@supabase/supabase-js'
import { IntakeForm } from './Components/Public/IntakeForm'
import { OutsideInviteView } from './Components/Public/OutsideInviteView'
import './intake.css'
import { isFramed } from './lib/frameGuard'
import { startViewportInsetTracking } from './lib/viewportInsets'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables for intake bundle')
}

const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
})

function parsePasscodeFromHash(): string {
  if (typeof window === 'undefined') return ''
  const hash = window.location.hash.replace(/^#/, '')
  const params = new URLSearchParams(hash)
  return params.get('p') ?? ''
}

function parseInvite(): { token: string; fragment: string } | null {
  if (typeof window === 'undefined') return null
  const token = new URLSearchParams(window.location.search).get('i')
  if (!token) return null
  const fragment = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('k') ?? ''
  return { token, fragment }
}

startViewportInsetTracking()

const root = document.getElementById('intake-root')
if (!root) throw new Error('intake-root mount node missing')

const invite = parseInvite()
const initialPasscode = parsePasscodeFromHash()

if (invite || initialPasscode) {
  try { window.history.replaceState(null, '', window.location.pathname) } catch { }
}

if (isFramed()) throw new Error('Refusing to render inside a frame')

createRoot(root).render(
  <StrictMode>
    {invite ? (
      <OutsideInviteView supabase={supabase} token={invite.token} fragment={invite.fragment} />
    ) : (
      <IntakeForm supabase={supabase} initialPasscode={initialPasscode} />
    )}
  </StrictMode>,
)
