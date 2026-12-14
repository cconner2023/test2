import { ChevronDown, ChevronRight, ChevronUp, GitBranch, Plus, TextCursor, Type, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { TemplateNode, TextNode, StepNode, ChoiceNode, BranchNode } from '../../Data/TemplateTypes';
import { getChoiceLabels, findChoiceByLabel } from '../../Utilities/templateEngine';
import { FooterActions } from '@/Components/primitives/FooterActions';
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu';
import { ListItemRow } from '@/Components/primitives/ListItemRow';
import { PillButton } from '@/Components/primitives/HeaderPill';
import { TextInput, TextArea, PickerInput } from '@/Components/primitives/FormInputs';
import { useRowDensity, ROW_META, INSET } from '@/Components/primitives/rowDensity';
import { SettingsToggleRow } from './SettingsToggleRow';


const HINT = {
    text: 'Static text to insert',
    label: 'Field label',
    options: 'Options (one per line)',
    linkedChoice: 'Link to a Choice field',
} as const;

export type Seg = { index: number; option: string };
export type ListPath = Seg[];

export const pathKey = (path: ListPath): string =>
    path.map(s => `${s.index}:${s.option}`).join('/');

export const getList = (root: TemplateNode[], path: ListPath): TemplateNode[] => {
    let nodes = root;
    for (const seg of path) {
        const n = nodes[seg.index];
        if (!n || n.type !== 'branch') return [];
        nodes = n.branches[seg.option] ?? [];
    }
    return nodes;
};

export const setList = (root: TemplateNode[], path: ListPath, next: TemplateNode[]): TemplateNode[] => {
    if (path.length === 0) return next;
    const [seg, ...rest] = path;
    const n = root[seg.index];
    if (!n || n.type !== 'branch') return root;
    const child = setList(n.branches[seg.option] ?? [], rest, next);
    const updated: BranchNode = { ...n, branches: { ...n.branches, [seg.option]: child } };
    const out = [...root];
    out[seg.index] = updated;
    return out;
};

export const makeNode = (type: TemplateNode['type']): TemplateNode => {
    switch (type) {
        case 'text':   return { type: 'text', content: '' } satisfies TextNode;
        case 'step':   return { type: 'step', label: '' } satisfies StepNode;
        case 'choice': return { type: 'choice', label: '', options: [] } satisfies ChoiceNode;
        case 'branch': return { type: 'branch', triggerField: '', branches: {} } satisfies BranchNode;
    }
};

const isInlineBranch = (node: BranchNode): boolean => !!(node.label || node.options?.length);

const branchResolves = (nodes: TemplateNode[], index: number): boolean => {
    const node = nodes[index];
    if (node.type !== 'branch') return true;
    if (isInlineBranch(node) || !node.triggerField) return true;
    const triggerAt = nodes.findIndex(n => n.type === 'choice' && n.label === node.triggerField);
    return triggerAt === -1 || triggerAt < index;
};

const moveStep = (nodes: TemplateNode[], from: number, to: number): TemplateNode[] => {
    const next = [...nodes];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    return next;
};

const canMoveStep = (nodes: TemplateNode[], from: number, to: number): boolean => {
    if (to < 0 || to >= nodes.length) return false;
    const next = moveStep(nodes, from, to);
    return next.every((_, i) => branchResolves(next, i));
};

export const pruneSteps = (nodes: TemplateNode[]): TemplateNode[] => {
    const out: TemplateNode[] = [];
    for (const node of nodes) {
        switch (node.type) {
            case 'text':
                if (node.content.trim()) out.push(node);
                break;
            case 'step':
                if (node.label.trim()) out.push({ ...node, label: node.label.trim() });
                break;
            case 'choice': {
                const options = node.options.map(o => o.trim()).filter(Boolean);
                if (node.label.trim() && options.length > 0) {
                    out.push({ ...node, label: node.label.trim(), options });
                }
                break;
            }
            case 'branch': {
                const inline = isInlineBranch(node);
                if (!inline && !node.triggerField) break;
                const branches: Record<string, TemplateNode[]> = {};
                for (const [option, children] of Object.entries(node.branches)) {
                    branches[option] = pruneSteps(children);
                }
                const options = node.options?.map(o => o.trim()).filter(Boolean);
                out.push(inline
                    ? { ...node, options, branches }
                    : { ...node, branches });
                break;
            }
        }
    }
    return out;
};

export const trimEnds = (nodes: TemplateNode[]): TemplateNode[] => {
    const out = [...nodes];
    const first = out[0];
    if (first?.type === 'text') {
        const content = first.content.replace(/^\s+/, '');
        if (content) out[0] = { ...first, content };
        else out.shift();
    }
    const last = out[out.length - 1];
    if (last?.type === 'text') {
        const content = last.content.replace(/\s+$/, '');
        if (content) out[out.length - 1] = { ...last, content };
        else out.pop();
    }
    return out;
};

const STEP_TYPES: Array<{ type: TemplateNode['type']; label: string; icon: LucideIcon }> = [
    { type: 'text', label: 'Text', icon: Type },
    { type: 'step', label: 'Step', icon: TextCursor },
    { type: 'choice', label: 'Choice', icon: ChevronDown },
    { type: 'branch', label: 'Branch', icon: GitBranch },
];

const nodeIcon = (type: TemplateNode['type']): LucideIcon =>
    STEP_TYPES.find(t => t.type === type)?.icon ?? Type;

const nodeTint = (type: TemplateNode['type']) => {
    switch (type) {
        case 'text':   return 'bg-tertiary/10 text-tertiary';
        case 'step':   return 'bg-themeblue2/15 text-themeblue2';
        case 'choice': return 'bg-themeblue2/15 text-themeblue2';
        case 'branch': return 'bg-themepurple/15 text-themepurple';
    }
};

const nodePreview = (node: TemplateNode): string => {
    switch (node.type) {
        case 'text':
            return node.content
                ? node.content.length > 60 ? node.content.slice(0, 57) + '...' : node.content
                : 'Empty text';
        case 'step':
            return node.label || 'Untitled step';
        case 'choice':
            return node.label
                ? `${node.label}: ${node.options.filter(o => o.trim()).join(' | ')}${node.noInsert ? '  ·  no insert' : ''}`
                : 'Untitled choice';
        case 'branch':
            return node.label
                ? `"${node.label}" (inline)`
                : node.triggerField
                    ? `on "${node.triggerField}"`
                    : 'Unconfigured branch';
    }
};

export const nodeTypeLabel = (type: TemplateNode['type']): string =>
    STEP_TYPES.find(t => t.type === type)?.label.toLowerCase() ?? type;

export function StepsFooter({ onAdd }: { onAdd: (type: TemplateNode['type']) => void }) {
    const items: ContextMenuItem[] = STEP_TYPES.map(t => ({
        key: t.type,
        label: t.label,
        icon: t.icon,
        onAction: () => onAdd(t.type),
    }));
    return <FooterActions items={items} collapseIcon={Plus} collapseLabel="Add step" />;
}

function StepQueue({
    nodes, selected, onOpen, onRemove, onMove,
}: {
    nodes: TemplateNode[];
    selected: number;
    onOpen: (index: number) => void;
    onRemove: (index: number) => void;
    onMove: (from: number, to: number) => void;
}) {
    const row = useRowDensity();
    return (
        <div className="divide-y divide-primary/6 border-b border-primary/6">
            {nodes.map((node, i) => {
                const Icon = nodeIcon(node.type);
                const canUp = canMoveStep(nodes, i, i - 1);
                const canDown = canMoveStep(nodes, i, i + 1);
                return (
                    <ListItemRow
                        key={i}
                        as="div"
                        onClick={() => onOpen(i)}
                        className={`${row.pad} ${row.press} cursor-pointer transition-all ${i === selected ? 'bg-themeblue2/8' : ''}`}
                        left={
                            <span className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${nodeTint(node.type)}`}>
                                <Icon size={12} />
                            </span>
                        }
                        center={
                            <>
                                <p className={`${row.label} font-medium text-primary truncate`}>{nodePreview(node)}</p>
                                <p className={`${ROW_META} truncate`}>{nodeTypeLabel(node.type)}</p>
                            </>
                        }
                        right={
                            <div className="flex items-center shrink-0">
                                {i === selected && canUp && (
                                    <PillButton
                                        icon={ChevronUp}
                                        iconSize={18}
                                        label="Move up"
                                        onClick={(e) => { e.stopPropagation(); onMove(i, i - 1); }}
                                    />
                                )}
                                {i === selected && canDown && (
                                    <PillButton
                                        icon={ChevronDown}
                                        iconSize={18}
                                        label="Move down"
                                        onClick={(e) => { e.stopPropagation(); onMove(i, i + 1); }}
                                    />
                                )}
                                <PillButton
                                    icon={X}
                                    iconSize={18}
                                    label="Remove"
                                    onClick={(e) => { e.stopPropagation(); onRemove(i); }}
                                />
                            </div>
                        }
                    />
                );
            })}
        </div>
    );
}

export function StepFields({
    node, onChange, root, onDrill,
}: {
    node: TemplateNode;
    onChange: (n: TemplateNode) => void;
    root: TemplateNode[];
    onDrill: (option: string) => void;
}) {
    switch (node.type) {
        case 'text':
            return (
                <TextArea
                    value={node.content}
                    onChange={(v) => onChange({ ...node, content: v })}
                    placeholder={HINT.text}
                    autoGrow
                    rows={3}
                />
            );
        case 'step':
            return (
                <TextInput
                    value={node.label}
                    onChange={(v) => onChange({ ...node, label: v })}
                    placeholder={HINT.label}
                />
            );
        case 'choice':
            return <ChoiceFields node={node} onChange={onChange} />;
        case 'branch':
            return <BranchFields node={node} onChange={onChange} root={root} onDrill={onDrill} />;
    }
}

function ChoiceFields({ node, onChange }: { node: ChoiceNode; onChange: (n: ChoiceNode) => void }) {
    return (
        <>
            <TextInput
                value={node.label}
                onChange={(v) => onChange({ ...node, label: v })}
                placeholder={HINT.label}
            />
            <TextArea
                value={node.options.join('\n')}
                onChange={(v) => onChange({ ...node, options: v.split('\n') })}
                placeholder={HINT.options}
                autoGrow
                rows={3}
            />
            <SettingsToggleRow
                icon={Type}
                label="Insert chosen word"
                subtitle={node.noInsert
                    ? 'Off — selection only routes a linked branch; no text added'
                    : 'On — the picked option is typed into the note'}
                checked={!node.noInsert}
                onChange={() => onChange({ ...node, noInsert: !node.noInsert })}
            />
        </>
    );
}

const BRANCH_MODES = [
    { value: 'inline', label: 'Inline prompt' },
    { value: 'linked', label: 'Linked to choice' },
] as const;

function BranchFields({
    node, onChange, root, onDrill,
}: {
    node: BranchNode;
    onChange: (n: BranchNode) => void;
    root: TemplateNode[];
    onDrill: (option: string) => void;
}) {
    const isInline = isInlineBranch(node);
    const choiceLabels = getChoiceLabels(root).filter(Boolean);

    const setMode = (next: string) => {
        if (next === 'inline' && !isInline) {
            onChange({ ...node, label: '', options: [], triggerField: '', branches: {} });
        } else if (next === 'linked' && isInline) {
            onChange({ ...node, label: undefined, options: undefined, triggerField: '', branches: {} });
        }
    };

    return (
        <>
            <PickerInput
                value={isInline ? 'inline' : 'linked'}
                onChange={setMode}
                options={BRANCH_MODES}
                placeholder="Branch mode"
            />

            {isInline ? (
                <>
                    <TextInput
                        value={node.label ?? ''}
                        onChange={(v) => onChange({ ...node, label: v })}
                        placeholder={HINT.label}
                    />
                    <TextArea
                        value={(node.options ?? []).join('\n')}
                        onChange={(v) => {
                            const options = v.split('\n');
                            const branches: Record<string, TemplateNode[]> = {};
                            for (const option of options.filter(o => o.trim())) {
                                branches[option] = node.branches[option] ?? [];
                            }
                            onChange({ ...node, options, branches });
                        }}
                        placeholder={HINT.options}
                        autoGrow
                        rows={3}
                    />
                </>
            ) : (
                <PickerInput
                    value={node.triggerField}
                    onChange={(triggerField) => {
                        const choice = findChoiceByLabel(root, triggerField);
                        const branches: Record<string, TemplateNode[]> = {};
                        for (const option of (choice?.options ?? []).filter(o => o.trim())) {
                            branches[option] = node.branches[option] ?? [];
                        }
                        onChange({ ...node, triggerField, branches });
                    }}
                    options={choiceLabels}
                    placeholder={HINT.linkedChoice}
                />
            )}

            {Object.keys(node.branches).length > 0 && (
                <div className="divide-y divide-primary/6">
                    {Object.entries(node.branches).map(([option, children]) => (
                        <ListItemRow
                            key={option}
                            onClick={() => onDrill(option)}
                            className={`${INSET} py-3 active:bg-themeblue3/5 transition-colors`}
                            left={
                                <span className="w-7 h-7 rounded-full bg-themepurple/15 text-themepurple flex items-center justify-center shrink-0">
                                    <GitBranch size={12} />
                                </span>
                            }
                            center={
                                <>
                                    <p className="text-[10pt] font-medium text-primary truncate">{option}</p>
                                    <p className="text-[9pt] text-tertiary truncate">
                                        {children.length === 0 ? 'Empty path' : `${children.length} step${children.length === 1 ? '' : 's'}`}
                                    </p>
                                </>
                            }
                            right={<ChevronRight size={14} className="text-tertiary shrink-0" />}
                        />
                    ))}
                </div>
            )}
        </>
    );
}

export function StepListEditor({
    nodes, selected, onOpen, onSelect, onChange, header,
}: {
    nodes: TemplateNode[];
    selected: number;
    onOpen: (index: number) => void;
    onSelect: (index: number) => void;
    onChange: (next: TemplateNode[]) => void;
    header?: React.ReactNode;
}) {
    const removeAt = (index: number) => {
        onChange(nodes.filter((_, i) => i !== index));
        onSelect(index === selected ? -1 : selected > index ? selected - 1 : selected);
    };

    const move = (from: number, to: number) => {
        onChange(moveStep(nodes, from, to));
        onSelect(selected === from ? to : selected === to ? from : selected);
    };

    return (
        <div className="pb-8">
            {header}
            {nodes.length > 0 && (
                <StepQueue
                    nodes={nodes}
                    selected={selected}
                    onOpen={onOpen}
                    onRemove={removeAt}
                    onMove={move}
                />
            )}
        </div>
    );
}
