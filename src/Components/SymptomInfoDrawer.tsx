import { Sheet } from '@/Components/primitives/Sheet';
import { SymptomGuidelines } from './CategoryList';
import type { GuidelineItemData } from './CategoryList';
import type { catDataTypes, subCatDataTypes, SearchResultType } from '../Types/CatTypes';

interface SymptomInfoDrawerProps {
    isVisible: boolean;
    onClose: () => void;
    selectedSymptom: subCatDataTypes | null;
    selectedCategory: catDataTypes | null;
    onNavigate: (result: SearchResultType) => void;
}

export function SymptomInfoDrawer({
    isVisible,
    onClose,
    selectedSymptom,
    selectedCategory,
    onNavigate
}: SymptomInfoDrawerProps) {

    if (!isVisible || !selectedSymptom || !selectedCategory) return null;

    const guidelineToResult = (
        type: 'gen' | 'medcom' | 'stp' | 'DDX',
        item: GuidelineItemData,
        index: number,
        symptom: subCatDataTypes,
        category: catDataTypes
    ): SearchResultType => ({
        type: type === 'DDX' ? 'DDX' : 'training',
        id: item.id || index,
        icon: item.icon || (type === 'DDX' ? 'DDX' : '\u{1F4DD}'),
        text: item.text ?? '',
        data: {
            categoryId: category.id,
            symptomId: symptom.id,
            categoryRef: category,
            symptomRef: symptom,
            guidelineType: type === 'DDX' ? undefined : type,
            guidelineId: item.id || index
        }
    });

    return (
        <Sheet
            isOpen={isVisible}
            onClose={onClose}
            title={selectedSymptom.text || 'Symptom Info'}
            height="fit"
            maxHeight={90}
        >
            <div className="px-4 pb-6">
                <SymptomGuidelines
                    symptom={selectedSymptom}
                    category={selectedCategory}
                    onNavigate={onNavigate}
                    guidelineToResult={guidelineToResult}
                />
            </div>
        </Sheet>
    );
}
