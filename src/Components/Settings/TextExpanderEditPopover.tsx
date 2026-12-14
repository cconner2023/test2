import { useState, useCallback, useEffect, useMemo, type ReactNode } from 'react';
import { Check, Trash2 } from 'lucide-react';
import { PillButton } from '@/Components/primitives/HeaderPill';
import { OverlayHeaderMenu } from '@/Components/primitives/OverlayHeaderMenu';
import { ContentStack } from './contentPrimitives';
import type { TextExpander } from '../../Data/User';
import type { TemplateNode } from '../../Data/TemplateTypes';
import {
    StepFields,
    StepListEditor,
    StepsFooter,
    getList,
    setList,
    makeNode,
    nodeTypeLabel,
    pathKey,
    pruneSteps,
    trimEnds,
    type ListPath,
} from './TemplateBuilder';
import type { CardMorphHost } from '@/Components/primitives/OverlayStack';
import type { StackNav } from '@/Components/stackNav';
import { TextInput, PickerInput } from '@/Components/primitives/FormInputs';

export type ExpanderScope = 'personal' | 'clinic';

export type TextExpanderEditState =
    | { mode: 'new'; anchor: DOMRect | null; source: ExpanderScope; seed?: TextExpander }
    | { mode: 'edit'; expander: TextExpander; anchor: DOMRect | null; source: ExpanderScope };

interface Props {
    state: TextExpanderEditState | null;
    existingAbbrs: string[];
    isSupervisorRole?: boolean;
    onClose: () => void;
    onSave: (expander: TextExpander, source: ExpanderScope, originalAbbr?: string, originalSource?: ExpanderScope) => void;
    cardHost?: CardMorphHost;
}

const SCOPE_OPTIONS = [
    { value: 'personal', label: 'Personal' },
    { value: 'clinic', label: 'Cluster' },
] as const;

const seedSteps = (seed: TextExpander): TemplateNode[] => {
    if (seed.template && seed.template.length > 0) return seed.template;
    if (seed.expansion) return [{ type: 'text', content: seed.expansion }];
    return [];
};

export const TextExpanderEditPopover = ({
    state, existingAbbrs, isSupervisorRole = false, onClose, onSave, cardHost,
}: Props) => {
    const isOpen = !!state;
    const isNew = state?.mode === 'new';
    const editing = state?.mode === 'edit' ? state.expander : null;
    const originalSource = state?.source ?? 'personal';

    const [abbr, setAbbr] = useState('');
    const [source, setSource] = useState<ExpanderScope>('personal');
    const [steps, setSteps] = useState<TemplateNode[]>([]);
    const [selection, setSelection] = useState<Record<string, number>>({});
    const [abbrError, setAbbrError] = useState('');

    useEffect(() => {
        if (!state) return;
        const seed = state.mode === 'edit' ? state.expander : state.seed ?? { abbr: '', expansion: '' };
        setAbbr(seed.abbr ?? '');
        setSource(state.source);
        setSteps(seedSteps(seed));
        setSelection({});
        setAbbrError('');
    }, [state]);

    const body = useMemo(() => trimEnds(pruneSteps(steps)), [steps]);

    const handleSave = useCallback(() => {
        if (!state) return;
        const trimmed = abbr.trim();
        if (!trimmed) { setAbbrError('Abbreviation required'); return; }
        if (/\s/.test(trimmed)) { setAbbrError('No spaces allowed'); return; }

        const selfAbbr = (!isNew && source === originalSource) ? (editing?.abbr ?? '') : '';
        const otherAbbrs = existingAbbrs
            .filter(a => a.toLowerCase() !== selfAbbr.toLowerCase())
            .map(a => a.toLowerCase());
        if (otherAbbrs.includes(trimmed.toLowerCase())) {
            setAbbrError('Abbreviation already exists');
            return;
        }

        if (body.length === 0) return;

        const only = body.length === 1 ? body[0] : null;
        const entry: TextExpander = only && only.type === 'text'
            ? { abbr: trimmed, expansion: only.content }
            : { abbr: trimmed, expansion: '', template: body };

        onSave(entry, source, isNew ? undefined : editing?.abbr, isNew ? undefined : originalSource);
    }, [state, abbr, source, originalSource, body, existingAbbrs, editing, isNew, onSave]);

    const selectedAt = useCallback((path: ListPath) => selection[pathKey(path)] ?? -1, [selection]);
    const select = useCallback((path: ListPath, index: number) =>
        setSelection(prev => ({ ...prev, [pathKey(path)]: index })), []);

    const writeList = useCallback((path: ListPath, next: TemplateNode[]) =>
        setSteps(prev => setList(prev, path, next)), []);

    const openStep = useCallback((path: ListPath, index: number, nav: StackNav, fresh?: boolean) => {
        select(path, index);
        nav.push('step', { path, index, fresh });
    }, [select]);

    const addStep = useCallback((path: ListPath, type: TemplateNode['type'], nav: StackNav) => {
        const index = getList(steps, path).length;
        setSteps(prev => setList(prev, path, [...getList(prev, path), makeNode(type)]));
        openStep(path, index, nav, true);
    }, [steps, openStep]);

    const removeStep = useCallback((path: ListPath, index: number) => {
        writeList(path, getList(steps, path).filter((_, i) => i !== index));
        const current = selectedAt(path);
        select(path, index === current ? -1 : current > index ? current - 1 : current);
    }, [steps, writeList, selectedAt, select]);

    const saveDisabled = body.length === 0 || !abbr.trim();

    const headerFields: ReactNode = (
        <>
            {isSupervisorRole && (
                <PickerInput
                    value={source}
                    onChange={(v) => setSource(v as ExpanderScope)}
                    options={SCOPE_OPTIONS}
                    placeholder="Scope"
                />
            )}
            <TextInput
                value={abbr}
                onChange={(v) => { setAbbr(v); setAbbrError(''); }}
                placeholder="e.g. htn, sob, cva"
                hint={abbrError || null}
            />
        </>
    );

    const renderQueue = (path: ListPath, nav: StackNav) => (
        <StepListEditor
            nodes={getList(steps, path)}
            selected={selectedAt(path)}
            onOpen={(index) => openStep(path, index, nav)}
            onSelect={(index) => select(path, index)}
            onChange={(next) => writeList(path, next)}
            header={path.length === 0 ? headerFields : undefined}
        />
    );

    const renderFooter = (path: ListPath, nav: StackNav) =>
        <StepsFooter onAdd={(type) => addStep(path, type, nav)} />;

    type StepParams = { path: ListPath; index: number; fresh?: boolean };

    const screens = {
        steps: {
            title: isNew ? 'New template' : 'Edit template',
            flush: true,
            footer: (_p: unknown, nav: StackNav) => renderFooter([], nav),
            headerActions: !saveDisabled
                ? <PillButton icon={Check} iconSize={18} accent="success" label="Save" onClick={handleSave} />
                : undefined,
            render: (_p: unknown, nav: StackNav) => renderQueue([], nav),
        },
        path: {
            title: (p: { path: ListPath }) => {
                const last = p.path[p.path.length - 1];
                return last ? `Path: ${last.option}` : 'Path';
            },
            flush: true,
            footer: (p: { path: ListPath }, nav: StackNav) => renderFooter(p.path, nav),
            headerActions: (_p: { path: ListPath }, nav: StackNav) => (
                <PillButton icon={Check} iconSize={18} accent="success" label="Done" onClick={() => nav.pop()} />
            ),
            render: (p: { path: ListPath }, nav: StackNav) => renderQueue(p.path, nav),
        },
        step: {
            title: (p: StepParams) => {
                const node = getList(steps, p.path)[p.index];
                if (!node) return 'Step';
                return `${p.fresh ? 'Insert' : 'Edit'} ${nodeTypeLabel(node.type)}`;
            },
            flush: true,
            headerLeft: (p: StepParams, nav: StackNav) => (
                <OverlayHeaderMenu
                    align="left"
                    items={[{
                        key: 'delete',
                        label: 'Delete',
                        icon: Trash2,
                        destructive: true,
                        onAction: () => { removeStep(p.path, p.index); nav.pop(); },
                    }]}
                />
            ),
            headerActions: (_p: StepParams, nav: StackNav) => (
                <PillButton icon={Check} iconSize={18} accent="success" label="Done" onClick={() => nav.pop()} />
            ),
            render: (p: StepParams, nav: StackNav) => {
                const list = getList(steps, p.path);
                const node = list[p.index];
                if (!node) return null;
                return (
                    <div className="pb-8">
                        <StepFields
                            node={node}
                            onChange={(next) => writeList(p.path, list.map((n, i) => i === p.index ? next : n))}
                            root={steps}
                            onDrill={(option) => nav.push('path', { path: [...p.path, { index: p.index, option }] })}
                        />
                    </div>
                );
            },
        },
    };

    return (
        <ContentStack
            isOpen={isOpen}
            onClose={onClose}
            initial={{ key: 'steps' }}
            screens={screens}
            cardHost={cardHost}
        />
    );
};
