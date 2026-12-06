import { MedicationPage } from './MedicationPage'
import { ListItemRow } from '@/Components/primitives/ListItemRow'
import { ROW_META, useRowDensity } from '@/Components/primitives/rowDensity'
import { medList, type medListTypes } from '../Data/MedData'
import { tc3MedList } from '../Data/TC3MedData'

function MedicationListItem({ medication, onClick, divided }: {
    medication: medListTypes
    onClick: () => void
    divided: boolean
}) {
    const d = useRowDensity()
    return (
        <ListItemRow
            onClick={onClick}
            className={`${d.pad} ${d.press} transition-all hover:bg-themeblue2/5 ${divided ? 'border-t border-tertiary/8' : ''}`}
            center={
                <>
                    <p className={`${d.label} font-medium text-primary truncate`}>{medication.icon}</p>
                    <p className={`${ROW_META} truncate mt-0.5`}>{medication.text}</p>
                </>
            }
        />
    )
}

interface MedicationContentProps {
    selectedMedication: medListTypes | null
    onMedicationSelect: (medication: medListTypes) => void
    tc3Mode: boolean
}

export function MedicationContent({
    selectedMedication,
    onMedicationSelect,
    tc3Mode,
}: MedicationContentProps) {
    const list = tc3Mode ? tc3MedList : medList

    if (selectedMedication) {
        return (
            <div className="px-4 py-3 md:p-5 pb-12">
                <MedicationPage medication={selectedMedication} />
            </div>
        )
    }

    return (
        <div className="py-1 pb-4">
            {list.map((medication, idx) => (
                <MedicationListItem
                    key={`med-${medication.icon}`}
                    medication={medication}
                    onClick={() => onMedicationSelect(medication)}
                    divided={idx > 0}
                />
            ))}
        </div>
    )
}
