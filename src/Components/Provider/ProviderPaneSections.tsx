import { ExpandableInput } from '@/Components/primitives/ExpandableInput';
import { useMergedNoteContent } from '../../Hooks/useMergedNoteContent';

const INPUT_BASE =
  'w-full bg-transparent text-base md:text-sm text-primary placeholder:text-tertiary ' +
  'focus:outline-none resize-none min-h-[4rem] leading-5';

const INPUT_CLASS = `${INPUT_BASE} py-2 pb-3`;

const INPUT_CLASS_FLUSH = `${INPUT_BASE} px-0 py-1.5`;

export function TextSectionEditor({
  value, onChange, placeholder, flush = false, multiline = true,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  flush?: boolean;
  multiline?: boolean;
}) {
  const { expanders } = useMergedNoteContent();
  return (
    <label className="block">
      <ExpandableInput
        value={value}
        onChange={onChange}
        expanders={expanders}
        multiline={multiline}
        hideClear
        className={flush ? INPUT_CLASS_FLUSH : INPUT_CLASS}
        placeholder={placeholder}
      />
    </label>
  );
}
