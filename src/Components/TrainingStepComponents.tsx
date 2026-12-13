import { AlertTriangle, Info, OctagonAlert } from 'lucide-react'
import type { PerformanceStep } from '../Data/TrainingData'
import type { TcccSection } from '../Data/TcccModules'

export function TcccSheetHeader({ section }: { section: TcccSection }) {
    const { task, condition, standard, equipment, notes } = section
    if (!task && !condition && !standard && !equipment && !notes?.length) return null
    const line = (label: string, text?: string) =>
        text ? (
            <p className="text-[9pt] text-tertiary leading-relaxed">
                <span className="font-semibold uppercase tracking-wider">{label}: </span>
                {text}
            </p>
        ) : null
    return (
        <>
            {(task || condition || standard || equipment) && (
                <div className="mb-2 space-y-0.5">
                    {line('Task', task)}
                    {line('Condition', condition)}
                    {line('Standard', standard)}
                    {line('Equipment', equipment)}
                </div>
            )}
            {notes?.map((n, i) => (
                <StepCallout key={i} type="note" text={n} />
            ))}
        </>
    )
}

export function StepCallout({ type, text }: { type: 'danger' | 'warning' | 'caution' | 'note'; text: string }) {
    const styles = {
        danger: { bar: 'border-themered', text: 'text-themered', icon: <OctagonAlert size={13} className="text-themered shrink-0" />, label: 'DANGER' },
        warning: { bar: 'border-themeyellow', text: 'text-themeyellow', icon: <AlertTriangle size={13} className="text-themeyellow shrink-0" />, label: 'WARNING' },
        caution: { bar: 'border-orange-500', text: 'text-orange-500', icon: <AlertTriangle size={13} className="text-orange-500 shrink-0" />, label: 'CAUTION' },
        note: { bar: 'border-themeblue2', text: 'text-themeblue2', icon: <Info size={13} className="text-themeblue2 shrink-0" />, label: 'NOTE' },
    }
    const s = styles[type]

    return (
        <div className={`pl-3 mt-1.5 border-l-2 ${s.bar}`}>
            <div className="flex items-center gap-1.5">
                {s.icon}
                <p className={`text-[9pt] font-bold tracking-wider ${s.text}`}>{s.label}</p>
            </div>
            <p className="text-[10pt] text-primary">{text}</p>
        </div>
    )
}

export function PerformanceStepItem({ step }: { step: PerformanceStep }) {
    return (
        <div className={`${step.isSubStep ? 'ml-6' : ''}`}>
            <div className="flex items-start gap-2 py-1.5">
                <span className="text-[9pt] text-tertiary font-mono min-w-6 shrink-0 text-right whitespace-nowrap mt-px">
                    {step.number}
                </span>
                <p className="text-sm text-primary flex-1">{step.text}</p>
            </div>
            {step.danger && <StepCallout type="danger" text={step.danger} />}
            {step.warning && <StepCallout type="warning" text={step.warning} />}
            {step.caution && <StepCallout type="caution" text={step.caution} />}
            {step.note && <StepCallout type="note" text={step.note} />}
        </div>
    )
}

export { SectionHeader } from '@/Components/primitives/Section'
