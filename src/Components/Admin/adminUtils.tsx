import { UserPlus } from 'lucide-react'
import { INSET } from '@/Components/primitives/rowDensity'
import { roleLabel } from '../../Utilities/roles'

export const formatLastActive = (isoString: string | null): string => {
  if (!isoString) return 'Never'
  const now = Date.now()
  const then = new Date(isoString).getTime()
  const diffMs = now - then
  if (diffMs < 0) return 'Just now'
  const mins = Math.floor(diffMs / 60_000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  if (days < 30) return `${days}d ago`
  const months = Math.floor(days / 30)
  if (months < 12) return `${months}mo ago`
  return `${Math.floor(months / 12)}y ago`
}

export const lastActiveColor = (isoString: string | null): string => {
  if (!isoString) return 'bg-tertiary/30'
  const hrs = (Date.now() - new Date(isoString).getTime()) / 3_600_000
  if (hrs < 24) return 'bg-themegreen'
  if (hrs < 168) return 'bg-themeyellow'
  return 'bg-tertiary/40'
}

export const ROLE_TONE: Record<string, string> = {
  medic: 'bg-themeblue2/10 text-themeblue2 border-themeblue2/30',
  supervisor: 'bg-themeyellow/10 text-themeyellow border-themeyellow/30',
  dev: 'bg-themepurple/10 text-themepurple border-themepurple/30',
  provider: 'bg-themegreen/10 text-themegreen border-themegreen/30',
}

export const RoleBadge = ({ role }: { role: string }) => (
  <span
    title={roleLabel(role)}
    className={`w-5 h-5 flex items-center justify-center rounded text-[9pt] font-bold border shrink-0 ${
      ROLE_TONE[role] ?? 'bg-tertiary/10 text-tertiary border-tertiary/30'
    }`}
  >
    {role.charAt(0).toUpperCase()}
  </span>
)

export const UicBadge = ({ uic }: { uic: string }) => (
  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9pt] font-medium border bg-themeyellow/10 text-themeyellow border-themeyellow/30">
    {uic}
  </span>
)

export const adminRowCls = (active: boolean): string =>
  `${INSET} py-3 border-l-2 transition-colors select-none ${
    active ? 'border-l-themeblue3 bg-themeblue3/8' : 'border-l-transparent hover:bg-secondary/5'
  }`

export const SupervisorCreatedBadge = () => (
  <span
    title="Created by supervisor"
    className="inline-flex items-center gap-0.5 h-5 px-1.5 rounded text-[9pt] font-medium border bg-themeyellow/10 text-themeyellow border-themeyellow/30 shrink-0"
  >
    <UserPlus size={10} />
    Sup
  </span>
)
