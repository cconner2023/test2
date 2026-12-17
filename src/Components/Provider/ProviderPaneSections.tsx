import { RotateCcw } from 'lucide-react';
import { ExpandableInput } from '@/Components/primitives/ExpandableInput';
import { OverlayHeaderMenu } from '@/Components/primitives/OverlayHeaderMenu';
import { useMergedNoteContent } from '../../Hooks/useMergedNoteContent';
import type { SeedMark } from '../../Utilities/noteSeed';

export function resetHeaderMenu(populated: boolean, onReset: () => void, label = 'Section actions') {
  return populated ? (
    <OverlayHeaderMenu
      items={[{ key: 'reset', label: 'Reset', icon: RotateCcw, destructive: true, onAction: onReset }]}
      align="left"
      label={label}
    />
  ) : null;
}

const INPUT_BASE =
  'w-full bg-transparent text-base md:text-sm text-primary placeholder:text-tertiary ' +
  'focus:outline-none resize-none min-h-[4rem] leading-5';

const INPUT_CLASS = `${INPUT_BASE} py-2 pb-3`;

const INPUT_CLASS_FLUSH = `${INPUT_BASE} px-0 py-1.5`;

export function TextSectionEditor({
  value, onChange, placeholder, flush = false, multiline = true, marks,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  flush?: boolean;
  multiline?: boolean;
  marks?: SeedMark[];
}) {
  const { expanders } = useMergedNoteContent();
  return (
    <label className="block">
      <ExpandableInput
        value={value}
        onChange={onChange}
        expanders={expanders}
        multiline={multiline}
        triggerFlush
        marks={marks}
        className={flush ? INPUT_CLASS_FLUSH : INPUT_CLASS}
        placeholder={placeholder}
      />
    </label>
  );
}
