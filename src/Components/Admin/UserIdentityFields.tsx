import { credentials, components, ranksByComponent, type Component } from '../../Data/User'
import { rankForComponent } from '../../Utilities/rank'
import { TextInput, PickerInput } from '@/Components/primitives/FormInputs'
import { UicPinInput } from '@/Components/DomainInputs'
import { FIELD_TEXT, FieldRow } from './FieldRow'

export interface UserIdentity {
  firstName: string
  lastName: string
  middleInitial: string
  credential: string
  component: string
  rank: string
  uic: string
}

export const isUicValid = (uic: string, required = false): boolean => uic.length === 6 || (!required && uic.length === 0)

export function UserIdentityFields({ values, onChange, uicRequired = false }: {
  values: UserIdentity
  onChange: (key: keyof UserIdentity, value: string) => void
  uicRequired?: boolean
}) {
  const ranks = ranksByComponent[values.component as Component] ?? []
  return (
    <>
      <UicPinInput value={values.uic} onChange={v => onChange('uic', v.toUpperCase())} placeholder={uicRequired ? 'UIC *' : 'UIC'} spread />
      <FieldRow label="First name">
        <TextInput bare inputClassName={FIELD_TEXT} ariaLabel="First name" value={values.firstName} onChange={v => onChange('firstName', v)} placeholder="Required" required />
      </FieldRow>
      <FieldRow label="Last name">
        <div className="flex items-stretch">
          <div className="flex-1 min-w-0">
            <TextInput bare inputClassName={FIELD_TEXT} ariaLabel="Last name" value={values.lastName} onChange={v => onChange('lastName', v)} placeholder="Required" required />
          </div>
          <div className="w-16 shrink-0 border-l border-primary/6">
            <TextInput bare inputClassName={FIELD_TEXT} ariaLabel="Middle initial" value={values.middleInitial} onChange={v => onChange('middleInitial', v.toUpperCase().slice(0, 1))} placeholder="MI" maxLength={1} />
          </div>
        </div>
      </FieldRow>
      <FieldRow label="Credential">
        <PickerInput value={values.credential} onChange={v => onChange('credential', v)} options={credentials} placeholder="None" />
      </FieldRow>
      <FieldRow label="Component">
        <PickerInput
          value={values.component}
          onChange={v => {
            onChange('component', v)
            onChange('rank', rankForComponent(ranksByComponent[v as Component], values.rank))
          }}
          options={components}
          placeholder="None"
        />
      </FieldRow>
      {values.component && (
        <FieldRow label="Rank">
          <PickerInput value={values.rank} onChange={v => onChange('rank', v)} options={ranks} placeholder="None" />
        </FieldRow>
      )}
    </>
  )
}
