import { X } from 'lucide-react'
import { INSET } from '@/Components/primitives/rowDensity'
import { UicPinInput } from '@/Components/DomainInputs'

export function UicListInput({ uics, draft, onChange, onDraftChange }: {
  uics: string[]
  draft: string
  onChange: (uics: string[]) => void
  onDraftChange: (draft: string) => void
}) {
  const type = (value: string) => {
    const uic = value.toUpperCase()
    if (uic.length < 6) { onDraftChange(uic); return }
    if (!uics.includes(uic)) onChange([...uics, uic])
    onDraftChange('')
  }

  return (
    <>
      {uics.length > 0 && (
        <div className={`${INSET} py-3 flex flex-wrap gap-1.5 border-b border-primary/6`}>
          {uics.map(uic => (
            <span key={uic} className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-themeblue2/10 text-themeblue2 text-[10pt] font-medium border border-themeblue2/30">
              {uic}
              <button
                type="button"
                aria-label={`Remove ${uic}`}
                onClick={() => onChange(uics.filter(u => u !== uic))}
                className="hover:text-themeredred transition-colors active:scale-95"
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
      <UicPinInput value={draft} onChange={type} placeholder="Add UIC" spread />
    </>
  )
}
