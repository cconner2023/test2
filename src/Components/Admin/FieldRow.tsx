import type { ReactNode } from 'react'
import { FieldLabel } from '@/Components/primitives/FieldCell'
import { INSET, INSET_L } from '@/Components/primitives/rowDensity'

export const FIELD_TEXT = `w-full min-w-0 bg-transparent ${INSET} py-3 text-sm text-primary placeholder:text-tertiary focus:outline-none`

export function FieldRow({ label, note, hint, children }: {
  label: string
  note?: string
  hint?: string
  children: ReactNode
}) {
  return (
    <div className="border-b border-primary/6 last:border-b-0">
      <div className={`flex items-start ${INSET_L}`}>
        <FieldLabel className="w-24 pt-3.5">{label}</FieldLabel>
        <div className="flex-1 min-w-0">{children}</div>
      </div>
      {note && <p className={`${INSET} pb-2 text-[9pt] text-tertiary`}>{note}</p>}
      {hint && <p className={`${INSET} pb-2 text-[10pt] text-themeredred`}>{hint}</p>}
    </div>
  )
}
