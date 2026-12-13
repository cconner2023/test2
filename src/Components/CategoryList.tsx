import type { catDataTypes, subCatDataTypes, SearchResultType } from '../Types/CatTypes'
import { catData } from '../Data/CatData'
import { useAppAnimate } from '../Utilities/AnimationConfig'
import { useNavigationStore } from '../stores/useNavigationStore'
import { SectionHeader, SectionCard } from '@/Components/primitives/Section'
import { useFeatureGate } from '../lib/featureGate'

export interface GuidelineItemData {
    text?: string
    id?: number
    icon?: string
}

export function SymptomGuidelines({
    symptom,
    category,
    onNavigate,
    guidelineToResult,
}: {
    symptom: subCatDataTypes
    category: catDataTypes
    onNavigate: (result: SearchResultType) => void
    guidelineToResult: (
        type: 'gen' | 'medcom' | 'stp' | 'DDX',
        item: GuidelineItemData,
        index: number,
        symptom: subCatDataTypes,
        category: catDataTypes
    ) => SearchResultType
}) {
    const kbEnabled = useFeatureGate('knowledgeBase')

    const genItems = symptom.gen as GuidelineItemData[] | undefined
    const genText = genItems?.filter(item => item.text)

    const sections: { key: string; label: string; type: 'gen' | 'medcom' | 'stp' | 'DDX'; items: GuidelineItemData[] }[] = []

    const ddxItems = symptom.DDX as GuidelineItemData[] | undefined
    if (ddxItems && ddxItems.length > 0) {
        sections.push({ key: 'ddx', label: 'Differentials (DDx)', type: 'DDX', items: ddxItems })
    }

    const medcomItems = symptom.medcom as GuidelineItemData[] | undefined
    if (kbEnabled && medcomItems && medcomItems.length > 0) {
        sections.push({ key: 'medcom', label: 'MEDCOM Training', type: 'medcom', items: medcomItems })
    }

    const stpItems = symptom.stp as GuidelineItemData[] | undefined
    if (kbEnabled && stpItems && stpItems.length > 0) {
        sections.push({ key: 'stp', label: 'STP Training', type: 'stp', items: stpItems })
    }

    return (
        <div className="space-y-5">
            <div className="text-primary">
                <div className="hidden md:block text-[14pt] font-semibold leading-tight mb-1">
                    {symptom.text}
                </div>
                <div className="text-[9pt] font-semibold text-tertiary uppercase tracking-wider">
                    {category.text}
                </div>
                {symptom.description && (
                    <div className="text-[10pt] text-secondary leading-relaxed mt-2">
                        {symptom.description}
                    </div>
                )}
            </div>

            {genText && genText.length > 0 && (
                <div>
                    <div className="mb-2">
                        <SectionHeader>General Information</SectionHeader>
                    </div>
                    <SectionCard>
                        {genText.map((item, index) => (
                            <div
                                key={`gen-${item.id || index}`}
                                onClick={() => onNavigate(guidelineToResult('gen', item, index, symptom, category))}
                                className="flex items-center px-4 py-3.5 text-[10pt] text-tertiary cursor-pointer transition-all active:scale-95 hover:bg-themeblue2/5"
                            >
                                {item.text}
                            </div>
                        ))}
                    </SectionCard>
                </div>
            )}

            {sections.map((section) => {
                const isTraining = section.type === 'medcom' || section.type === 'stp'
                const isDDX = section.type === 'DDX'

                return (
                    <div key={section.key}>
                        <div className="mb-2">
                            <SectionHeader>{section.label}</SectionHeader>
                        </div>
                        <SectionCard>
                            {section.items.map((item, index) => (
                                <div
                                    key={`${section.key}-${item.id || index}`}
                                    {...(!isDDX ? { onClick: () => onNavigate(guidelineToResult(section.type, item, index, symptom, category)) } : {})}
                                    className={`flex items-center px-4 py-3.5 text-[10pt] text-tertiary transition-all ${isDDX ? '' : 'cursor-pointer active:scale-95 hover:bg-themeblue2/5'}`}
                                >
                                    {isTraining && item.icon && (
                                        <span className="text-tertiary mr-1.5 text-[9pt]">{item.icon}</span>
                                    )}
                                    <span className="flex-1">{item.text}</span>
                                </div>
                            ))}
                        </SectionCard>
                    </div>
                )
            })}
        </div>
    )
}

function NavigationRow({
    icon,
    text,
    onClick,
    className = '',
    extraContentClassName = '',
}: {
    icon: string
    text: string
    onClick: () => void
    className?: string
    extraContentClassName?: string
}) {
    return (
        <div
            className={`flex py-3 px-2 w-full cursor-pointer min-w-0 ${className}`}
            onClick={onClick}
        >
            <div className="px-3 py-2 flex text-[10pt] font-bold items-center justify-center shrink-0 bg-themeblue3 text-white rounded-md">
                {icon}
            </div>
            <div className={`h-full flex-1 min-w-0 p-[4px_10px_4px_10px] text-primary text-[10pt] flex items-center truncate ${extraContentClassName}`}>
                {text}
            </div>
        </div>
    )
}

interface CategoryListProps {
    onNavigate: (result: SearchResultType) => void
    desktopMode?: boolean
    mobilePanel?: 'main' | 'subcategory' | 'guidelines'
}

export function CategoryList({
    onNavigate,
    desktopMode = false,
    mobilePanel,
}: CategoryListProps) {
    const selectedCategory = useNavigationStore((s) => s.selectedCategory)
    const selectedSymptom = useNavigationStore((s) => s.selectedSymptom)
    const [parentRef] = useAppAnimate('fast')

    const categoryToResult = (category: catDataTypes): SearchResultType => ({
        type: 'category',
        id: category.id,
        text: category.text,
        data: { categoryRef: category }
    })

    const symptomToResult = (symptom: subCatDataTypes, category: catDataTypes): SearchResultType => ({
        type: 'CC',
        id: symptom.id,
        text: symptom.text,
        data: {
            categoryId: category.id,
            symptomId: symptom.id,
            categoryRef: category,
            symptomRef: symptom
        }
    })

    const guidelineToResult = (
        type: 'gen' | 'medcom' | 'stp' | 'DDX',
        item: GuidelineItemData,
        index: number,
        symptom: subCatDataTypes,
        category: catDataTypes
    ): SearchResultType => ({
        type: type === 'DDX' ? 'DDX' : 'training',
        id: item.id || index,
        text: item.text ?? '',
        data: {
            categoryId: category.id,
            symptomId: symptom.id,
            categoryRef: category,
            symptomRef: symptom,
            guidelineType: type === 'DDX' ? undefined : type,
            guidelineId: item.id || index
        }
    })

    if (mobilePanel) {
        switch (mobilePanel) {
            case 'main':
                return (
                    <div className="flex flex-col h-full w-full">
                        <div className="flex-1 overflow-y-auto pb-4 bg-themewhite">
                            {catData.map((category) => (
                                category && (
                                    <NavigationRow
                                        key={category.id}
                                        icon={category.icon}
                                        text={category.text}
                                        onClick={() => onNavigate(categoryToResult(category))}
                                        className="rounded-md border-b border-themewhite2/90 hover:bg-themewhite2"
                                    />
                                )
                            ))}
                        </div>
                    </div>
                )
            case 'subcategory':
                return (
                    <div className="flex flex-col h-full w-full">
                        <div className="h-full flex-1 overflow-y-auto pb-4 bg-themewhite">
                            {selectedCategory?.contents?.map((symptom) => (
                                symptom && (
                                    <NavigationRow
                                        key={symptom.id}
                                        icon={symptom.icon || "?"}
                                        text={symptom.text || "Untitled Symptom"}
                                        onClick={() => onNavigate(symptomToResult(symptom, selectedCategory))}
                                        className="rounded-sm border-b border-themewhite2/70"
                                        extraContentClassName="bg-themewhite"
                                    />
                                )
                            ))}
                        </div>
                    </div>
                )
            case 'guidelines':
                return (
                    <div className="flex flex-col h-full w-full">
                        {selectedSymptom && selectedCategory ? (
                            <div className="flex-1 overflow-y-auto p-4">
                                <SymptomGuidelines
                                    symptom={selectedSymptom}
                                    category={selectedCategory}
                                    onNavigate={onNavigate}
                                    guidelineToResult={guidelineToResult}
                                />
                            </div>
                        ) : null}
                    </div>
                )
        }
    }

    if (desktopMode) {
        return (
            <div ref={parentRef} className="h-full w-full">
                {(!catData || !Array.isArray(catData)) ? (
                    <div key="error" className="h-full flex items-center justify-center text-primary">
                        Error loading category data
                    </div>
                ) : (
                    <div key="desktop-nav" className="flex flex-col h-full w-full">
                        <div className="flex-1 overflow-y-auto pb-4">
                            {!selectedCategory && catData.map((category) => (
                                category && (
                                    <NavigationRow
                                        key={category.id}
                                        icon={category.icon}
                                        text={category.text}
                                        onClick={() => onNavigate(categoryToResult(category))}
                                        className="rounded-md border-b border-themewhite2/90 hover:bg-themewhite2"
                                    />
                                )
                            ))}

                            {selectedCategory && !selectedSymptom && (
                                <>
                                    {selectedCategory.contents?.map((symptom) => (
                                        symptom && (
                                            <NavigationRow
                                                key={symptom.id}
                                                icon={symptom.icon || "?"}
                                                text={symptom.text || "Untitled Symptom"}
                                                onClick={() => onNavigate(symptomToResult(symptom, selectedCategory))}
                                                className="rounded-sm border-b border-themewhite2/70 hover:bg-themewhite2"
                                            />
                                        )
                                    ))}
                                </>
                            )}

                            {selectedSymptom && selectedCategory && (
                                <SymptomGuidelines
                                    symptom={selectedSymptom}
                                    category={selectedCategory}
                                    onNavigate={onNavigate}
                                    guidelineToResult={guidelineToResult}
                                />
                            )}
                        </div>
                    </div>
                )}
            </div>
        )
    }

    return null
}
