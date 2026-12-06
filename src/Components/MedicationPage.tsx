import type { medListTypes } from "../Data/MedData"
import { Section } from '@/Components/primitives/Section'

interface MedicationPageProps {
    medication: medListTypes
    onBack?: () => void
}

function IconList({ items }: { items: Array<{ icon: string; text: string }> }) {
    return (
        <>
            {items.map((item, idx) => (
                <div
                    key={idx}
                    className={`flex items-baseline gap-3 px-4 py-3 ${idx > 0 ? 'border-t border-tertiary/8' : ''}`}
                >
                    <span className="shrink-0 text-sm font-semibold text-secondary">
                        {item.icon.replace(/^Class\s+/, '')}
                    </span>
                    <p className="flex-1 min-w-0 text-sm text-secondary leading-relaxed">{item.text}</p>
                </div>
            ))}
        </>
    )
}

export function MedicationSections({ medication }: { medication: medListTypes }) {
    const sections = [
        { key: 'trade', title: 'Trade Name', content: medication.icon?.trim() || null },
        { key: 'indication', title: 'Indication', content: medication.indication?.trim() || null },
        { key: 'contra', title: 'Contraindications', content: medication.contra?.trim() || null },
        { key: 'moi', title: 'Mechanism of Action', content: medication.moi?.trim() || null },
        { key: 'adult', title: 'Adult Dosing', content: medication.adult?.trim() || null },
        { key: 'peds', title: 'Pediatric Dosing', content: medication.peds?.trim() || null },
        { key: 'adverse', title: 'Adverse Reactions', content: medication.adverse?.trim() || null },
    ]

    const hasPreg = medication.preg && medication.preg.length > 0
    const hasAviation = medication.aviation && medication.aviation.length > 0

    return (
        <>
            {sections.map(({ key, title, content }) => content && (
                <Section key={key} title={title}>
                    <p className="text-sm text-secondary leading-relaxed">{content}</p>
                </Section>
            ))}

            {hasPreg && (
                <Section title="Pregnancy Considerations">
                    <IconList items={medication.preg!} />
                </Section>
            )}

            {hasAviation && (
                <Section title="Aviation Considerations">
                    <IconList items={medication.aviation!} />
                </Section>
            )}
        </>
    )
}

export function MedicationPage({ medication }: MedicationPageProps) {
    return <MedicationSections medication={medication} />
}
