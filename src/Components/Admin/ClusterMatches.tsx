import { ErrorDisplay } from '@/Components/primitives/ErrorDisplay'
import type { AdminClinic, AdminUser } from '../../lib/adminService'
import type { AccountRequest } from '../../lib/accountRequestService'

interface MatchRow {
  id: string
  rank?: string | null
  first_name: string | null
  last_name: string | null
  email: string
}

function MatchStrip<T extends MatchRow>({ type, title, hint, rows, onPick }: {
  type: 'info' | 'warning'
  title: string
  hint: string
  rows: T[]
  onPick: (row: T) => void
}) {
  if (rows.length === 0) return null
  return (
    <ErrorDisplay
      strip
      type={type}
      title={title}
      message={
        <>
          <p className="mb-1.5">{hint}</p>
          {rows.map(r => (
            <button
              key={r.id}
              type="button"
              onClick={() => onPick(r)}
              className="block w-full py-1 text-left text-[10pt] text-primary hover:text-themeblue2 transition-colors active:scale-95"
            >
              {[r.rank, r.first_name, r.last_name].filter(Boolean).join(' ') || r.email}
            </button>
          ))}
        </>
      }
    />
  )
}

export function ClusterMatches({ clinic, users, requests, onAssign, onSelectRequest }: {
  clinic: AdminClinic
  users: AdminUser[]
  requests: AccountRequest[]
  onAssign: (user: AdminUser) => void
  onSelectRequest: (request: AccountRequest) => void
}) {
  const owns = (uic: string | null | undefined) => !!uic && clinic.uics.includes(uic.toUpperCase())
  const unassigned = users.filter(u => !u.clinic_id && owns(u.uic))
  const pending = requests.filter(r => r.request_type === 'new_account' && owns(r.uic))

  return (
    <>
      <MatchStrip
        type="info"
        title={`${unassigned.length} user${unassigned.length === 1 ? '' : 's'} with these UICs and no home cluster`}
        hint="Tap a user to add them to this cluster."
        rows={unassigned}
        onPick={onAssign}
      />
      <MatchStrip
        type="warning"
        title={`${pending.length} pending request${pending.length === 1 ? '' : 's'} with these UICs`}
        hint="Tap a request to review it."
        rows={pending}
        onPick={onSelectRequest}
      />
    </>
  )
}
