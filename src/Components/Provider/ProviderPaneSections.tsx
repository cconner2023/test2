import { ExpandableInput } from '@/Components/primitives/ExpandableInput';
import { useMergedNoteContent } from '../../Hooks/useMergedNoteContent';

/**
 * Right-pane text editor for the provider note's plain-text sections (HPI /
 * Assessment) on desktop — the template builder's RowTextarea field (borderless
 * min-h-[4rem] textarea) minus the label header (the pane header already titles the
 * section), routed through ExpandableInput so it stays text-template aware
 * (abbreviation expansion + template sessions). Binds live to the drawer's lifted section state,
 * so the center summary card reflects edits. PE and Plan are NOT edited here — those
 * stay live-mounted in the center (their exam/plan text must stay synced from a
 * template apply, which only their mounted component can generate).
 */

// Matches ProviderTemplateEditPopover.RowTextarea's textarea class.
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
