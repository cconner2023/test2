import { Check } from 'lucide-react'
import { PasswordInput } from '@/Components/primitives/FormInputs'
import { INSET } from '@/Components/primitives/rowDensity'
import { PASSWORD_RULES } from '../../lib/constants'

interface ResetPasswordFormProps {
  value: string
  onChange: (value: string) => void
  minLength?: number
}

export function PasswordRulesList({ value }: { value: string }) {
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-1">
      {PASSWORD_RULES.map((rule) => {
        const met = rule.test(value)
        return (
          <li
            key={rule.label}
            className={`flex items-center gap-1.5 text-[9pt] transition-colors ${met ? 'text-themegreen' : 'text-tertiary'}`}
          >
            <Check size={12} className={`shrink-0 transition-opacity ${met ? 'opacity-100' : 'opacity-30'}`} />
            {rule.label}
          </li>
        )
      })}
    </ul>
  )
}

export function ResetPasswordForm({ value, onChange, minLength = 12 }: ResetPasswordFormProps) {
  return (
    <>
      <PasswordInput
        value={value}
        onChange={onChange}
        placeholder={`New password (min ${minLength} chars)`}
      />
      <div className={`${INSET} pt-3`}>
        <PasswordRulesList value={value} />
      </div>
    </>
  )
}
