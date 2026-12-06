import { Fragment, useState, type ReactNode } from 'react';
import { Maximize2 } from 'lucide-react';
import { PaneSurface } from '@/Components/primitives/PaneCard';
import { useAuth } from '@/Hooks/useAuth';
import { canUseHotkey, hotkeyKeys } from '@/Hooks/useDesktopHotkeys';
import type { GuideBlock, GuideButtonRef, GuideChapter, GuideHotkey, GuideInline } from '../../Data/UserGuide';
import { GuideIconRegistry } from './guideIcons';

interface UserGuideBodyProps {
    chapters: GuideChapter[];
    isMobile: boolean;
    onAction?: (action: string) => void;
}

interface PreviewState {
    src: string;
    alt: string;
    caption?: string;
}

const resolveGuideSrc = (src: string): string =>
    /^(https?:|data:|blob:|\/)/.test(src) ? src : `${import.meta.env.BASE_URL}userGuide/${src}`;

function GuideFigure({ block, src, thumb, onOpen }: { block: Extract<GuideBlock, { kind: 'image' }>; src: string; thumb?: boolean; onOpen?: () => void }) {
    const [failed, setFailed] = useState(false);
    return (
        <figure className={`float-right mb-2 ${thumb ? 'w-24 ml-3' : 'w-2/5 max-w-[280px] ml-5'}`}>
            {failed ? (
                <div className={`flex flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-tertiary/25 bg-tertiary/5 ${thumb ? 'h-20 px-1' : 'h-40'}`}>
                    <p className="text-[8.5pt] text-tertiary text-center leading-tight">Image pending</p>
                </div>
            ) : (
                <button
                    type="button"
                    onClick={onOpen}
                    aria-label={`Enlarge image: ${block.alt}`}
                    className="relative block w-full cursor-zoom-in rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-themeblue2/50 active:scale-95 transition-transform"
                >
                    <img
                        src={resolveGuideSrc(src)}
                        alt={block.alt}
                        loading="lazy"
                        onError={() => setFailed(true)}
                        className="w-full rounded-xl border border-tertiary/15 transition-opacity hover:opacity-90"
                    />
                    <span className="absolute bottom-1 right-1 inline-flex items-center justify-center w-5 h-5 rounded-full bg-themeblue2 text-white shadow-md">
                        <Maximize2 className="w-3 h-3" />
                    </span>
                </button>
            )}
            {block.caption && !thumb && (
                <figcaption className="mt-1 text-[9pt] text-tertiary leading-snug">{block.caption}</figcaption>
            )}
        </figure>
    );
}

function GuidePreviewImg({ preview }: { preview: PreviewState }) {
    const [failed, setFailed] = useState(false);
    return failed ? (
        <div className="flex flex-col items-center justify-center gap-1.5 h-48 rounded-xl border border-dashed border-tertiary/25 bg-tertiary/5">
            <p className="text-[9pt] text-tertiary">Image pending · {preview.src}</p>
        </div>
    ) : (
        <img src={resolveGuideSrc(preview.src)} alt={preview.alt} onError={() => setFailed(true)} className="w-full rounded-xl" />
    );
}

const GUIDE_BTN_STYLES: Record<NonNullable<Exclude<GuideButtonRef, string>['variant']>, string> = {
    default: 'bg-themeblue2/8 text-primary',
    danger: 'bg-themeredred/8 text-themeredred',
    success: 'bg-themeblue2 text-white',
};

const humanizeIcon = (key: string) => key.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

function GuideButtonGlyph({ btn }: { btn: GuideButtonRef }) {
    const b = typeof btn === 'string' ? { icon: btn } : btn;
    const Icon = GuideIconRegistry[b.icon];
    const label = b.label ?? `${humanizeIcon(b.icon)} button`;
    return (
        <span
            role="img"
            aria-label={label}
            title={label}
            className={`inline-flex items-center justify-center align-middle w-[1.55em] h-[1.55em] mx-[0.15em] -my-[0.2em] rounded-full ${GUIDE_BTN_STYLES[b.variant ?? 'default']}`}
        >
            <Icon className="w-[0.95em] h-[0.95em]" />
        </span>
    );
}

const GUIDE_KBD_CLS =
    'min-w-6 h-6 px-1.5 inline-flex items-center justify-center rounded-md bg-themewhite border border-tertiary/20 border-b-2 font-[inherit] text-[10pt] font-semibold text-tertiary';

function GuideHotkeyRows({ items, onAction }: { items: GuideHotkey[]; onAction?: (action: string) => void }) {
    const { isAuthenticated, isSupervisorRole, isDevRole, clinicId } = useAuth();
    const rows = items
        .map((item) => ({ ...item, keys: hotkeyKeys(item.action) }))
        .filter((item): item is GuideHotkey & { keys: string[] } =>
            !!item.keys && canUseHotkey(item.action, { isAuthenticated, isSupervisorRole, isDevRole, clinicId }));
    if (rows.length === 0) return null;
    const rowCls = 'w-full flex items-center gap-3 py-1.5 pl-3 pr-2 border-l-2 border-themeblue2/30 text-left';
    return (
        <ul className="mb-2.5 space-y-1">
            {rows.map((row) => {
                const inner = (
                    <>
                        <span className="flex items-center gap-1 shrink-0">
                            {row.keys.map((k) => <kbd key={k} className={GUIDE_KBD_CLS}>{k}</kbd>)}
                        </span>
                        <span className="min-w-0 truncate text-[10pt] text-secondary">{row.label}</span>
                    </>
                );
                return (
                    <li key={row.action}>
                        {onAction ? (
                            <button
                                type="button"
                                onClick={() => onAction(row.action)}
                                aria-label={`Open ${row.label}`}
                                className={`${rowCls} rounded-r-lg hover:bg-secondary/5 active:scale-[0.99] transition-all`}
                            >
                                {inner}
                            </button>
                        ) : (
                            <div className={rowCls}>{inner}</div>
                        )}
                    </li>
                );
            })}
        </ul>
    );
}

function renderInline(content: GuideInline): ReactNode {
    if (typeof content === 'string') return content;
    return content.map((seg, i) =>
        typeof seg === 'string'
            ? <Fragment key={i}>{seg}</Fragment>
            : <GuideButtonGlyph key={i} btn={seg.btn} />,
    );
}

export function UserGuideBody({ chapters, isMobile, onAction }: UserGuideBodyProps) {
    const [preview, setPreview] = useState<PreviewState | null>(null);

    const renderImage = (block: Extract<GuideBlock, { kind: 'image' }>, key: number): ReactNode => {
        const src = isMobile ? block.srcMobile ?? block.src : block.src;
        return (
            <GuideFigure
                key={key}
                block={block}
                src={src}
                thumb={isMobile}
                onOpen={() => setPreview({ src, alt: block.alt, caption: block.caption })}
            />
        );
    };

    const renderBlock = (block: GuideBlock, key: number): ReactNode => {
        switch (block.kind) {
            case 'image':
                return renderImage(block, key);
            case 'sub':
                return <p key={key} className="text-[10pt] font-semibold text-tertiary mt-4 mb-1.5">{block.text}</p>;
            case 'p':
                return <p key={key} className="text-[10pt] text-secondary leading-relaxed mb-2.5">{renderInline(block.text)}</p>;
            case 'list':
                return (
                    <ul key={key} className="mb-2.5 space-y-2">
                        {block.items.map((item, i) => (
                            <li key={i} className="pl-3 border-l-2 border-themeblue2/30 text-[10pt] text-secondary leading-relaxed">
                                {renderInline(item)}
                            </li>
                        ))}
                    </ul>
                );
            case 'steps':
                return (
                    <ol key={key} className="mb-2.5 space-y-2">
                        {block.items.map((item, i) => (
                            <li key={i} className="pl-3 border-l-2 border-themeblue2/30 text-[10pt] text-secondary leading-relaxed">
                                {renderInline(item)}
                            </li>
                        ))}
                    </ol>
                );
            case 'hotkeys':
                return <GuideHotkeyRows key={key} items={block.items} onAction={onAction} />;
            case 'note':
                return (
                    <p key={key} className="text-[10pt] text-secondary leading-relaxed mb-2.5 ml-5 pl-3 border-l-2 border-themeblue2/15">
                        {renderInline(block.text)}
                    </p>
                );
        }
    };

    return (
        <>
            <article className="px-5 md:px-6 py-4 max-w-[64rem]">
                {chapters.map((chapter) => (
                    <section key={chapter.id} className="mb-7">
                        <p className="text-[9pt] font-semibold text-themeblue2 uppercase tracking-wider mb-3">
                            {chapter.label}
                        </p>
                        {chapter.sections.map((section) => (
                            <div key={section.id} id={`guide-${section.id}`} data-guide-anchor={section.id} className="scroll-mt-24 mb-6">
                                <h2 className="text-[9pt] font-semibold text-primary uppercase tracking-wider mb-2.5">{section.title}</h2>
                                <div className="overflow-hidden">
                                    {section.blocks?.map((block, i) => renderBlock(block, i))}
                                </div>
                                {section.subsections?.map((sub) => (
                                    <div key={sub.id} id={`guide-${sub.id}`} data-guide-anchor={sub.id} className="scroll-mt-24 mt-5">
                                        <h3 className="text-[10pt] font-semibold text-primary mb-1.5">{sub.title}</h3>
                                        <div className="overflow-hidden">
                                            {sub.blocks.map((block, i) => renderBlock(block, i))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ))}
                    </section>
                ))}
            </article>

            <PaneSurface
                isOpen={!!preview}
                onClose={() => setPreview(null)}
                title={preview?.alt || preview?.caption || ''}
                maxHeight={88}
                width={760}
            >
                {preview && (
                    <div className="p-2">
                        <GuidePreviewImg preview={preview} />
                        {preview.caption && (
                            <p className="mt-2 px-1 text-[9.5pt] text-tertiary leading-snug">{preview.caption}</p>
                        )}
                    </div>
                )}
            </PaneSurface>
        </>
    );
}
