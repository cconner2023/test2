import { useRef, useState, type ReactNode, type SetStateAction } from 'react';
import { GripVertical, RotateCcw } from 'lucide-react';
import { ListItemRow } from '@/Components/primitives/ListItemRow';
import { ActionButton } from '@/Components/primitives/ActionButton';
import { FooterPill } from '@/Components/primitives/FooterPill';
import { TextSectionEditor } from './Provider/ProviderPaneSections';
import { type StackScreen } from './stackNav';
import { HISTORY_FIELDS, orderedHistoryFields, type NoteHistory, type HistoryKey } from '../Utilities/noteHistory';
import { beginPointerDrag } from '@/Utilities/GestureUtils';

type SetHistory = (next: SetStateAction<NoteHistory>) => void;

function HistoryRows({ value, onOpen, onReorder }: {
    value: NoteHistory;
    onOpen: (key: HistoryKey, anchor: DOMRect) => void;
    onReorder: (order: HistoryKey[]) => void;
}) {
    const fields = orderedHistoryFields(value);
    const dragRef = useRef<{ from: number; to: number; x: number; y: number } | null>(null);
    const [drag, setDrag] = useState<{ from: number; to: number; dx: number; dy: number } | null>(null);

    const live = useRef<{ move: (x: number, y: number) => void; end: () => void }>({ move: () => { }, end: () => { } });
    live.current = {
        move: (x, y) => {
            const d = dragRef.current;
            if (!d) return;
            const over = document.elementsFromPoint(x, y)
                .map(el => (el as HTMLElement).closest?.('[data-hx-index]') as HTMLElement | null)
                .find(el => el && Number(el.dataset.hxIndex) !== d.from);
            if (over) d.to = Number(over.dataset.hxIndex);
            setDrag({ from: d.from, to: d.to, dx: x - d.x, dy: y - d.y });
        },
        end: () => {
            const d = dragRef.current;
            if (d && d.from !== d.to) {
                const keys = fields.map(f => f.key);
                const [moved] = keys.splice(d.from, 1);
                keys.splice(d.to, 0, moved);
                onReorder(keys);
            }
            dragRef.current = null;
            setDrag(null);
        },
    };

    const onDragStart = (index: number, e: React.PointerEvent) => {
        dragRef.current = { from: index, to: index, x: e.clientX, y: e.clientY };
        setDrag({ from: index, to: index, dx: 0, dy: 0 });
        beginPointerDrag(e, {
            onMove: (x, y) => live.current.move(x, y),
            onEnd: () => live.current.end(),
        });
    };

    return (
        <div className="grid grid-cols-2 gap-3 md:gap-2">
            {fields.map((f, i) => {
                const text = value[f.key].trim();
                const isDragging = drag?.from === i;
                return (
                    <div
                        key={f.key}
                        data-hx-index={i}
                        className={`min-w-0 ${isDragging ? 'opacity-80 shadow-lg rounded-lg bg-themewhite2' : ''} ${drag && drag.to === i && !isDragging ? 'ring-1 ring-themeblue3/40 rounded-lg' : ''}`}
                        style={isDragging ? { transform: `translate(${drag.dx}px, ${drag.dy}px)`, zIndex: 50, position: 'relative' } : undefined}
                        onClick={(e) => onOpen(f.key, e.currentTarget.getBoundingClientRect())}
                    >
                        <ListItemRow
                            as="div"
                            className="py-2.5 active:scale-[0.98] transition-all cursor-pointer"
                            left={
                                <div
                                    className="shrink-0 text-tertiary touch-none cursor-grab active:cursor-grabbing"
                                    onPointerDown={(e) => onDragStart(i, e)}
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    <GripVertical size={16} />
                                </div>
                            }
                            center={
                                <>
                                    <p className="text-sm font-medium text-primary truncate">{f.label}</p>
                                    {text && (
                                        <p className="text-[9pt] mt-0.5 text-primary whitespace-pre-line break-words">{text}</p>
                                    )}
                                </>
                            }
                        />
                    </div>
                );
            })}
        </div>
    );
}

export function NoteHistorySection({ value, onChange, onOpenPane }: {
    value: NoteHistory;
    onChange: SetHistory;
    onOpenPane: (key: HistoryKey) => void;
}) {
    return (
        <HistoryRows
            value={value}
            onOpen={(key) => onOpenPane(key)}
            onReorder={(order) => onChange(prev => ({ ...prev, order }))}
        />
    );
}

export function historyPaneScreen(value: NoteHistory, onChange: SetHistory, headerActions: ReactNode): StackScreen {
    const set = (key: HistoryKey, v: string) => onChange(prev => ({ ...prev, [key]: v }));
    return {
        title: (p: { key: HistoryKey }) => HISTORY_FIELDS.find(f => f.key === p.key)?.label ?? 'History',
        headerActions,
        footer: (p: { key: HistoryKey }) => value[p.key].trim() ? (
            <FooterPill side="left">
                <ActionButton icon={RotateCcw} label="Reset" onClick={() => set(p.key, '')} />
            </FooterPill>
        ) : undefined,
        render: (p: { key: HistoryKey }) => (
            <TextSectionEditor
                value={value[p.key]}
                onChange={(v) => set(p.key, v)}
                placeholder={HISTORY_FIELDS.find(f => f.key === p.key)?.placeholder ?? ''}
            />
        ),
    };
}
