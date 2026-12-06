import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { useIsMobile } from '../../../Hooks/useIsMobile'
import { CertOverlayFields } from '../../Certifications/CertOverlayFields'
import { emptyCertForm, type CertFormData } from '../../Certifications/certHelpers'

interface CertComposeProps {
  onSave: (form: CertFormData) => void
  onHeaderActions?: (node: ReactNode | null) => void
}

export function CertCompose({ onSave, onHeaderActions }: CertComposeProps) {
  const isMobile = useIsMobile()
  const [form, setForm] = useState<CertFormData>(emptyCertForm)

  const ready = !!form.title.trim()

  const headerActions = useMemo(() => (
    <PillButton
      icon={Check}
      iconSize={18}
      accent="success"
      disabled={!ready}
      onClick={() => onSave(form)}
      label="Save certification"
    />
  ), [ready, form, onSave])

  useEffect(() => {
    onHeaderActions?.(headerActions)
    return () => onHeaderActions?.(null)
  }, [headerActions, onHeaderActions])

  return (
    <div className="px-4 py-4">
      <CertOverlayFields
        form={form}
        setForm={setForm}
        isMobile={isMobile}
        datalistId="supervisor-cert-compose-titles"
        hidePrimary
      />
    </div>
  )
}
