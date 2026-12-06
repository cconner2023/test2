import { useState } from 'react'
import type { AlgorithmOptions, dispositionType } from '../Types/AlgorithmTypes'
import type { CardState } from '../Hooks/useAlgorithm'
import { DecisionMakingItem } from './DecisionMakingItem'
import { MedicationSections } from './MedicationPage'
import { PaneSurface } from '@/Components/primitives/PaneCard'
import { findTriggeringDecisionMaking } from '../Utilities/NoteFormatter'
import type { medListTypes } from '../Data/MedData'

interface DecisionMakingProps {
    algorithmOptions?: AlgorithmOptions[];
    cardStates?: CardState[];
    disposition: dispositionType;
}

export function DecisionMaking({
    algorithmOptions = [],
    cardStates = [],
    disposition,
}: DecisionMakingProps) {
    const [selectedMedication, setSelectedMedication] = useState<medListTypes | null>(null)

    const decisionMakingContent = findTriggeringDecisionMaking(
        algorithmOptions, cardStates, disposition.type, disposition.text,
    )

    return (
        <div className="space-y-7">
            {decisionMakingContent.map((item, index) => (
                <DecisionMakingItem
                    key={index}
                    item={item}
                    onMedicationClick={setSelectedMedication}
                />
            ))}

            <PaneSurface
                isOpen={!!selectedMedication}
                onClose={() => setSelectedMedication(null)}
                title={selectedMedication?.text ?? ''}
                desktopZIndex={40}
            >
                {selectedMedication && (
                    <div className="px-4 py-3">
                        <MedicationSections medication={selectedMedication} />
                    </div>
                )}
            </PaneSurface>
        </div>
    )
}
