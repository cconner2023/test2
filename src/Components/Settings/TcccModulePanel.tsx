import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { EmptyState } from '@/Components/primitives/EmptyState'
import { SectionHeader, CardLabel } from '@/Components/primitives/Section'
import { Z } from '@/Components/primitives/BaseOverlay'
import { PaneSurface } from '@/Components/primitives/PaneCard'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { useIsMobile } from '@/Hooks/useIsMobile'
import { StepCallout, PerformanceStepItem, TcccSheetHeader } from '../TrainingStepComponents'
import { tcccModules, getTcccModule, type TcccModule } from '../../Data/TcccModules'

export type TcccView = 'tccc' | 'tccc-detail'

function TcccList({
    onSelectModule,
}: {
    onSelectModule: (moduleKey: string) => void
}) {
    const modules = tcccModules

    return (
        <div className="px-5 py-4 space-y-5">
            <p className="text-[10pt] text-tertiary">
                Tactical Combat Casualty Care — self-contained training modules. Each is a gradable
                component referenced by one or more ICTL tasks.
            </p>

            {modules.length === 0 ? (
                <EmptyState title="No TCCC modules yet" />
            ) : (
                <div>
                    {modules.map((m, idx) => {
                        const ready = !m.pending
                        const Row = ready ? 'button' : 'div'
                        return (
                            <Row
                                key={m.key}
                                onClick={ready ? () => onSelectModule(m.key) : undefined}
                                className={`flex items-center gap-3 w-full px-4 py-3.5 text-left transition-all
                                    ${idx > 0 ? 'border-t border-tertiary/8' : ''}
                                    ${ready
                                        ? 'active:scale-95 hover:bg-themeblue2/5 cursor-pointer'
                                        : ''
                                    }`}
                            >
                                <div className="flex-1 min-w-0">
                                    <p className={`text-sm font-medium truncate ${ready ? 'text-primary' : 'text-tertiary'}`}>
                                        {m.name}
                                    </p>
                                    {m.module && <p className="text-[9pt] text-tertiary mt-0.5">{m.module}</p>}
                                </div>
                                {ready && <ChevronRight size={16} className="text-tertiary shrink-0" />}
                            </Row>
                        )
                    })}
                </div>
            )}
        </div>
    )
}

function CheckOnLearning({ items }: { items: { q: string; a: string }[] }) {
    const isMobile = useIsMobile()
    const [open, setOpen] = useState(false)
    const [index, setIndex] = useState(0)

    const current = items[Math.min(index, items.length - 1)]
    const step = (delta: number) => setIndex(i => (i + delta + items.length) % items.length)

    const nav = (
        <>
            <PillButton icon={ChevronLeft} iconSize={18} onClick={() => step(-1)} label="Previous question" />
            <PillButton icon={ChevronRight} iconSize={18} onClick={() => step(1)} label="Next question" />
        </>
    )
    const heading = <p className="text-sm font-medium text-primary leading-snug">{current.q}</p>
    const answer = (
        <div className="px-4 pb-4">
            <p className="text-[10pt] text-primary leading-relaxed">{current.a}</p>
        </div>
    )

    return (
        <>
            <div>
                {items.map((qa, i) => (
                    <button
                        key={i}
                        onClick={() => {
                            setIndex(i)
                            setOpen(true)
                        }}
                        className={`flex items-center gap-3 w-full px-4 py-3 text-left transition-all
                            active:scale-95 hover:bg-themeblue2/5 ${i > 0 ? 'border-t border-tertiary/8' : ''}`}
                    >
                        <p className="flex-1 min-w-0 text-[10pt] text-primary leading-snug">{qa.q}</p>
                        <ChevronRight size={16} className="text-tertiary shrink-0" />
                    </button>
                ))}
            </div>

            {isMobile ? (
                <PaneSurface isOpen={open} onClose={() => setOpen(false)} title={current.q} titleNode={heading} maxHeight={90} zIndex={Z.SHEET} actions={nav}>
                    {answer}
                </PaneSurface>
            ) : (
                <PaneSurface
                    isOpen={open}
                    onClose={() => setOpen(false)}
                    title="Check on learning"
                    actions={nav}
                >
                    <div className="px-4 pt-1 pb-2">{heading}</div>
                    {answer}
                </PaneSurface>
            )}
        </>
    )
}

function TcccModuleDetail({ module }: { module: TcccModule }) {
    const d = module.didactic
    return (
        <div className="px-4 py-3 md:p-5 pb-12">
            <div className="mb-4">
                <h3 className="text-lg font-semibold text-primary">{module.name}</h3>
                {module.module && <p className="text-[10pt] text-tertiary mt-0.5">{module.module}</p>}
            </div>

            {module.derived && (
                <div className="mb-4">
                    <StepCallout
                        type="note"
                        text={`Step detail is derived from the TCCC didactic module, not a JTS assessment checklist.${module.source ? ` Source: ${module.source}` : ''}`}
                    />
                </div>
            )}

            {module.sections.map(section => (
                <div key={section.key} className="mb-5">
                    <SectionHeader>{section.title}</SectionHeader>
                    <TcccSheetHeader section={section} />
                    {section.steps.map(step => (
                        <PerformanceStepItem key={step.number} step={step} />
                    ))}
                </div>
            ))}

            {d?.complications && d.complications.length > 0 && (
                <div className="mb-5">
                    <CardLabel label="Complications">
                        <ul className="space-y-1">
                            {d.complications.map((c, i) => (
                                <li key={i} className="text-[10pt] text-primary pl-3 border-l-2 border-orange-500">{c}</li>
                            ))}
                        </ul>
                    </CardLabel>
                </div>
            )}

            {d?.keyPoints && d.keyPoints.length > 0 && (
                <div className="mb-5">
                    <CardLabel label="Key Points">
                        <ul className="space-y-1">
                            {d.keyPoints.map((k, i) => (
                                <li key={i} className="text-[10pt] text-primary pl-3 border-l-2 border-themeblue2">{k}</li>
                            ))}
                        </ul>
                    </CardLabel>
                </div>
            )}

            {d?.checkOnLearning && d.checkOnLearning.length > 0 && (
                <div className="mb-5">
                    <CardLabel label="Check on Learning">
                        <CheckOnLearning items={d.checkOnLearning} />
                    </CardLabel>
                </div>
            )}
        </div>
    )
}

interface TcccModulePanelProps {
    view: TcccView
    selectedModuleKey: string | null
    onSelectModule: (moduleKey: string) => void
}

export function TcccModulePanel({ view, selectedModuleKey, onSelectModule }: TcccModulePanelProps) {
    if (view === 'tccc-detail' && selectedModuleKey) {
        const module = getTcccModule(selectedModuleKey)
        if (module) return <TcccModuleDetail module={module} />
    }
    return <TcccList onSelectModule={onSelectModule} />
}
