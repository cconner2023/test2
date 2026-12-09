import { type MouseEvent, type RefObject } from 'react';
import { useIsMobile } from '@/Hooks/useIsMobile';
import {
    AccessoryBar,
    AnchoredPanel,
    useScrollSelectedIntoView,
} from '@/Components/primitives/InputAccessory';
import type { ActiveNode } from '../Hooks/useTemplateSession';

export const TEMPLATE_LIST_ID = 'template-step-options';
export const templateOptionId = (i: number) => `${TEMPLATE_LIST_ID}-opt-${i}`;

const PANEL_EST_H = 108;
const TYPE_HINT = 'Type your response, then press Enter';

interface TemplateOverlayProps {
    activeNode: ActiveNode;
    showDropdown: boolean;
    selectedChoiceIndex: number;
    onSelectOption: (value: string) => void;
    onDismissDropdown: () => void;
    onEndSession: () => void;
    anchorRef: RefObject<HTMLElement | null>;
}

interface StepShape {
    label: string;
    options: string[];
    isBranch: boolean;
    allowFreeText: boolean;
    showOptions: boolean;
    showHint: boolean;
    dismiss: () => void;
    dismissLabel: string;
}

function useStepShape({
    activeNode, showDropdown, onDismissDropdown, onEndSession,
}: TemplateOverlayProps): StepShape {
    const isChoice = activeNode.type === 'choice';
    const isBranch = activeNode.type === 'branch';
    const allowFreeText = isChoice && !activeNode.noInsert;
    const options = (isChoice || isBranch) && activeNode.options
        ? activeNode.options.filter((o) => o.trim() !== '')
        : [];
    const dismissOptions = allowFreeText && showDropdown;
    return {
        label: activeNode.label,
        options,
        isBranch,
        allowFreeText,
        showOptions: options.length > 0 && showDropdown,
        showHint: activeNode.type === 'step' || (allowFreeText && !showDropdown),
        dismiss: dismissOptions ? onDismissDropdown : onEndSession,
        dismissLabel: dismissOptions ? 'Dismiss options' : 'End template',
    };
}

const optionClass = (isFocused: boolean, isBranch: boolean) =>
    `shrink-0 text-[9pt] px-2.5 py-1 rounded-full font-medium active:scale-[0.97] transition-all ${
        isFocused
            ? isBranch
                ? 'bg-themepurple text-white ring-2 ring-themepurple/40'
                : 'bg-themeblue2 text-white ring-2 ring-themeblue2/40'
            : isBranch
                ? 'bg-themepurple/10 text-themepurple'
                : 'bg-themeblue2/10 text-themeblue2'
    }`;

const otherClass = (isFocused: boolean) =>
    `shrink-0 text-[9pt] px-2.5 py-1 rounded-full font-medium active:scale-[0.97] transition-all ${
        isFocused ? 'bg-tertiary/30 text-tertiary ring-2 ring-tertiary/30' : 'bg-tertiary/10 text-tertiary'
    }`;

export const TemplateOverlay = (props: TemplateOverlayProps) => {
    const mobile = useIsMobile();
    return mobile ? <TemplateAccessoryBar {...props} /> : <TemplatePanel {...props} />;
};

const useOptionButtons = (props: TemplateOverlayProps, shape: StepShape) => {
    const { selectedChoiceIndex, onSelectOption, onDismissDropdown } = props;
    const press = (fn: () => void) => (e: MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        fn();
    };
    const buttons = shape.options.map((option, idx) => (
        <button
            key={option}
            type="button"
            role="option"
            id={templateOptionId(idx)}
            data-opt={idx}
            aria-selected={idx === selectedChoiceIndex}
            onClick={press(() => onSelectOption(option))}
            className={optionClass(idx === selectedChoiceIndex, shape.isBranch)}
            tabIndex={-1}
        >
            {option}
        </button>
    ));
    if (shape.allowFreeText) {
        const idx = shape.options.length;
        buttons.push(
            <button
                key="__other"
                type="button"
                role="option"
                id={templateOptionId(idx)}
                data-opt={idx}
                aria-selected={idx === selectedChoiceIndex}
                onClick={press(onDismissDropdown)}
                className={otherClass(idx === selectedChoiceIndex)}
                tabIndex={-1}
            >
                Other
            </button>,
        );
    }
    return buttons;
};

const TemplateAccessoryBar = (props: TemplateOverlayProps) => {
    const shape = useStepShape(props);
    const buttons = useOptionButtons(props, shape);
    const scrollerRef = useScrollSelectedIntoView(props.selectedChoiceIndex, shape.label);

    return (
        <AccessoryBar onDismiss={shape.dismiss} dismissLabel={shape.dismissLabel}>
            <div className="flex-1 min-w-0 flex flex-col justify-center gap-1 py-0.5">
                <span className="text-[9pt] font-medium text-tertiary truncate">{shape.label}</span>
                {shape.showOptions ? (
                    <div
                        ref={scrollerRef}
                        role="listbox"
                        id={TEMPLATE_LIST_ID}
                        aria-label={shape.label}
                        className="flex items-center gap-1.5 overflow-x-auto touch-pan-xy"
                    >
                        {buttons}
                    </div>
                ) : (
                    <span className="text-[9pt] text-tertiary/80 truncate">{TYPE_HINT}</span>
                )}
            </div>
        </AccessoryBar>
    );
};

const TemplatePanel = (props: TemplateOverlayProps) => {
    const shape = useStepShape(props);
    const buttons = useOptionButtons(props, shape);
    const scrollerRef = useScrollSelectedIntoView(props.selectedChoiceIndex, shape.label);

    return (
        <AnchoredPanel
            anchorRef={props.anchorRef}
            estHeight={PANEL_EST_H}
            onDismiss={shape.dismiss}
            dismissLabel={shape.dismissLabel}
        >
            <div className="flex-1 min-w-0 px-3 py-2 flex flex-col gap-1.5">
                <span className="text-[10pt] font-medium text-tertiary truncate">{shape.label}</span>
                {shape.showOptions && (
                    <div
                        ref={scrollerRef}
                        role="listbox"
                        id={TEMPLATE_LIST_ID}
                        aria-label={shape.label}
                        className="flex flex-wrap gap-1.5"
                    >
                        {buttons}
                    </div>
                )}
                {shape.showHint && <p className="text-[9pt] text-tertiary/80">{TYPE_HINT}</p>}
            </div>
        </AnchoredPanel>
    );
};
