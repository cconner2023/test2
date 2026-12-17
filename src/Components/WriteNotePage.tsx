import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import type { dispositionType, AlgorithmOptions } from '../Types/AlgorithmTypes';
import type { CardState } from '../Hooks/useAlgorithm';
import { useNoteEditor } from '../Hooks/useNoteEditor';
import { useUserProfile } from '../Hooks/useUserProfile';
import { getColorClasses } from '../Utilities/ColorUtilities';
import { NoteBarcodeGenerator } from './Barcode';
import { DecisionMaking } from './DecisionMaking';
import { NoteWizardFooter } from './WriteNoteHelpers';
import { PanelFade } from '@/Components/primitives/PanelFade';
import { useAlgorithmMetrics } from '../Hooks/useAlgorithmMetrics';
import { useMergedNoteContent } from '../Hooks/useMergedNoteContent';
import { Plus, Check, Info, Save, GraduationCap } from 'lucide-react';
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog';
import { NoteExportPane, useNoteExportFlow } from './NoteExportPane';
import { NoteOutputSections, noteExportOptions } from './NoteOutputSections';
import { findTriggeringDecisionMaking } from '../Utilities/NoteFormatter';
import { useEditInProvider } from '../Hooks/useEditInProvider';
import { EmptyState } from '@/Components/primitives/EmptyState';
import { getBlocksForFocusedExam, getCategoryFromSymptomCode } from '../Data/PhysicalExamData';
import type { CategoryLetter } from '../Data/PhysicalExamData';
import { composeAlgorithmNoteRouting } from '../Utilities/algorithmNoteRouting';
import {
    EMPTY_SEED, applyDdxSeed, applyHpiSeed, applyPeSeed, applyPlanSeed, linkedFindings, planSeedMarks, remapMarks,
    type NoteSeed, type SeedMark,
} from '../Utilities/noteSeed';
import { MarkedText } from './MarkedText';
import { useBetaFlag } from '../lib/betaFeatures';
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu';
import { useSavedNotesStore } from '../stores/useSavedNotesStore';
import { SAVED_NOTES_CAP } from '../lib/savedNotesDb';
import { emitCopied } from '../lib/copyFeedback';
import { useNavigationStore, type AlgorithmNoteDraft, type RestoredNote } from '../stores/useNavigationStore';
import { PaneSurface } from '@/Components/primitives/PaneCard';
import { StackPane, StackSheet } from '@/Components/primitives/PaneStack';
import { useStack } from '@/Components/primitives/useStack';
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill';
import { type StackScreen } from './stackNav';
import { usePaneRetarget, type PaneTarget } from '@/Hooks/usePaneRetarget';
import { TextSectionEditor, resetHeaderMenu } from './Provider/ProviderPaneSections';
import { usePEPaneScreens, PECenter, makeTemplatePEState, defaultItemState } from './Provider/ProviderPESections';
import { usePlanPaneScreens } from './Provider/ProviderPlanSections';
import { generatePEText, parsePEText } from './PhysicalExam';
import { generatePlanText, parsePlanState } from './Plan';
import type { PlanState } from '../Types/PlanTypes';
import { NoteHistorySection, historyPaneScreen } from './NoteHistorySection';
import { ddxPaneScreen } from './NoteDdxSection';
import { availableDdxFor } from '../Utilities/ddx';

const SECTION_LABEL_CLASS = 'text-[9pt] font-semibold text-primary uppercase tracking-wider';
const CARD_CLASS = 'relative rounded-2xl bg-themewhite2 overflow-hidden';

function TextSectionCard({ addLabel, value, marks = [], onOpen }: {
    addLabel: string;
    value: string;
    marks?: SeedMark[];
    onOpen: () => void;
}) {
    return value ? (
        <div
            onClick={onOpen}
            className={`${CARD_CLASS} cursor-pointer active:scale-[0.99] transition-all`}
        >
            <div className="px-4 py-3 text-sm text-primary whitespace-pre-wrap max-h-64 overflow-y-auto">
                <MarkedText text={value} marks={marks} />
            </div>
        </div>
    ) : (
        <EmptyState
            title={addLabel}
            action={{ icon: Plus, label: addLabel, onClick: () => onOpen() }}
        />
    );
}

interface WriteNoteProps {
    isVisible: boolean;
    disposition: dispositionType & { addendum?: string };
    algorithmOptions?: AlgorithmOptions[];
    cardStates?: CardState[];
    onExpansionChange: (expanded: boolean) => void;
    selectedSymptom?: {
        icon: string;
        text: string;
    };
    isMobile?: boolean;
    initialPage?: number;
    restore?: RestoredNote;
}

export const WriteNotePage = ({
    isVisible,
    disposition,
    algorithmOptions = [],
    cardStates = [],
    onExpansionChange,
    selectedSymptom = { icon: '', text: '' },
    isMobile = false,
    initialPage = 0,
    restore,
}: WriteNoteProps) => {
    const { profile } = useUserProfile();
    const { logNow } = useAlgorithmMetrics();
    const setAlgorithmNoteDraft = useNavigationStore(s => s.setAlgorithmNoteDraft);
    const [draft] = useState<AlgorithmNoteDraft | undefined>(() => {
        if (restore) return undefined;
        const held = useNavigationStore.getState().algorithmNoteDraft;
        return held && held.symptomIcon === selectedSymptom.icon ? held : undefined;
    });
    const [logged, setLogged] = useState(draft?.logged ?? false);
    const savedNotes = useSavedNotesStore(s => s.notes);
    const saveNote = useSavedNotesStore(s => s.save);
    const editInProvider = useEditInProvider();
    const savedIdRef = useRef(restore?.savedNoteId ?? draft?.savedNoteId);
    const { orderTags, instructionTags, orderSets } = useMergedNoteContent();
    const colors = getColorClasses(disposition.type);
    const [includeDecisionMaking, setIncludeDecisionMaking] = useState(
        restore?.includeDecisionMaking ?? draft?.includeDecisionMaking ?? true,
    );
    const [dmConfirmOpen, setDmConfirmOpen] = useState(false);
    const [dmOpen, setDmOpen] = useState(false);
    const dmContent = useMemo(
        () => findTriggeringDecisionMaking(algorithmOptions, cardStates, disposition.type, disposition.text),
        [algorithmOptions, cardStates, disposition.type, disposition.text],
    );

    const visiblePages = useMemo(() => [
        { id: 'edit' as const, label: 'Write Note' },
        { id: 'fullnote' as const, label: 'Full Note' },
    ], []);

    const editor = useNoteEditor({
        algorithmOptions,
        cardStates,
        includeAlgorithm: true,
        includeDecisionMaking,
        dispositionType: disposition.type,
        dispositionText: disposition.text,
        selectedSymptom,
        visiblePages,
        isMobile,
        initialPage,
        colors,
        restore,
        draft,
    });

    const {
        chiefComplaint, setChiefComplaint,
        note, setNote, previewNote,
        peNote, setPeNote,
        peState, setPeState,
        planNote, setPlanNote,
        assessmentNote, setAssessmentNote,
        history, setHistory,
        selectedDdx, setSelectedDdx, customDdx, setCustomDdx,
        encodedValue, setEncodedValue,
        currentPage, currentPageId, slideDirection,
        handleNext, handlePageBack,
        handleSwipeStart, handleSwipeMove, handleSwipeEnd,
        handleCopy, handleShare, handleExportDD689, handleExportSF600,
        exportStatus, sf600ExportStatus,
        dd689Preview, downloadDD689, clearDD689Preview, buildRedactedDD689,
        sf600Preview, downloadSF600, clearSF600Preview,
        profile: editorProfile, authUserId,
    } = editor;

    const exportFlow = useNoteExportFlow({
        onSF600: handleExportSF600,
        onDD689: handleExportDD689,
        sf600Preview,
        dd689Preview,
        generating: sf600ExportStatus === 'generating' || exportStatus === 'generating',
        downloadSF600,
        downloadDD689,
        clearSF600Preview,
        clearDD689Preview,
        buildRedactedDD689,
    });
    const startExport = exportFlow.start;

    useEffect(() => {
        if (isVisible) return;
        setDmOpen(false);
        setDmConfirmOpen(false);
        exportFlow.reset();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isVisible]);

    const symptomCode = selectedSymptom?.icon || 'A-1';

    const noteRoutingEnabled = useBetaFlag('algorithmNoteRouting')
        && editorProfile?.seedAlgorithmNote === true;
    const availableDdx = useMemo(
        () => availableDdxFor(algorithmOptions, cardStates, disposition),
        [algorithmOptions, cardStates, disposition],
    );
    const algoRouting = useMemo<NoteSeed>(
        () => noteRoutingEnabled
            ? {
                ...composeAlgorithmNoteRouting(algorithmOptions, cardStates, selectedSymptom?.text, disposition),
                ddx: availableDdx.length === 1 ? availableDdx : [],
            }
            : EMPTY_SEED,
        [noteRoutingEnabled, algorithmOptions, cardStates, selectedSymptom?.text, disposition, availableDdx],
    );
    const templateBlockKeys = useMemo(() => {
        const cat = (getCategoryFromSymptomCode(symptomCode) || 'A') as CategoryLetter;
        return getBlocksForFocusedExam(cat, symptomCode).blocks.map(b => b.key);
    }, [symptomCode]);

    const [selectedBlockKeys, setSelectedBlockKeys] = useState<string[]>(() => {
        const seeded = restore?.peState?.blockKeys ?? draft?.peState?.blockKeys;
        return seeded?.length ? seeded : templateBlockKeys;
    });

    const [noteMarks, setNoteMarks] = useState<SeedMark[]>(draft?.hpiMarks ?? []);
    const changeNote = (next: string) => {
        setNoteMarks(remapMarks(note, next, noteMarks));
        setNote(next);
    };

    const assessmentSeededRef = useRef(!!restore);
    useEffect(() => {
        if (assessmentSeededRef.current || !algoRouting.assessmentText) return;
        assessmentSeededRef.current = true;
        setAssessmentNote(prev => (prev ? prev : algoRouting.assessmentText));
    }, [algoRouting.assessmentText, setAssessmentNote]);

    const setDdx = useCallback((next: { selected: string[]; custom: string[] }) => {
        setSelectedDdx(next.selected);
        setCustomDdx(next.custom);
    }, [setSelectedDdx, setCustomDdx]);

    const [paneScreen, setPaneScreen] = useState<PaneTarget | null>(null);
    const paneNavRef = usePaneRetarget(paneScreen);
    const closePane = useCallback(() => setPaneScreen(null), []);
    const paneVisible = isVisible && paneScreen !== null && currentPageId === 'edit';
    useEffect(() => {
        if (!isVisible || currentPageId !== 'edit') setPaneScreen(null);
    }, [isVisible, currentPageId]);

    const [planState, setPlanState] = useState<PlanState | null>(draft?.planState ?? null);

    const paneSeededRef = useRef(false);
    const seedRef = useRef<NoteSeed>(draft?.seed ?? EMPTY_SEED);
    useEffect(() => {
        let pe = peState;
        let blocks = selectedBlockKeys;
        let plan = planState;
        let peChanged = false;
        if (!paneSeededRef.current) {
            paneSeededRef.current = true;
            if (!pe && (restore || draft) && peNote) {
                pe = parsePEText(peNote, (getCategoryFromSymptomCode(symptomCode) || 'A') as CategoryLetter);
                blocks = pe.blockKeys ?? [];
            } else if (!pe) {
                pe = makeTemplatePEState(blocks, Object.fromEntries(blocks.map(k => [k, defaultItemState()])));
                peChanged = true;
            }
            if (!plan && planNote) plan = parsePlanState(planNote, orderTags, instructionTags);
        }
        if (noteRoutingEnabled && !restore && seedRef.current !== algoRouting) {
            const prev = seedRef.current;
            seedRef.current = algoRouting;

            const hpi = applyHpiSeed({ text: note, marks: noteMarks }, prev.hpiClauses, algoRouting.hpiClauses);
            setNote(hpi.text);
            setNoteMarks(hpi.marks);
            setSelectedDdx(current => applyDdxSeed(current, prev.ddx, algoRouting.ddx));

            if (pe) {
                const merged = applyPeSeed(pe, blocks, prev, algoRouting, templateBlockKeys);
                if (merged.state !== pe) peChanged = true;
                pe = merged.state;
                blocks = merged.blockKeys;
            }

            const currentPlan = plan ?? parsePlanState('', orderTags, instructionTags);
            const mergedPlan = applyPlanSeed(
                currentPlan,
                parsePlanState(prev.planText, orderTags, instructionTags),
                parsePlanState(algoRouting.planText, orderTags, instructionTags),
            );
            if (mergedPlan !== currentPlan) {
                plan = mergedPlan;
                setPlanNote(generatePlanText(mergedPlan));
            }
        }
        if (pe !== peState) setPeState(pe);
        if (blocks !== selectedBlockKeys) setSelectedBlockKeys(blocks);
        if (peChanged && pe) setPeNote(generatePEText(pe));
        if (plan !== planState) setPlanState(plan);
    }, [restore, draft, note, noteMarks, peNote, peState, planNote, planState, symptomCode, selectedBlockKeys, templateBlockKeys, noteRoutingEnabled, algoRouting, orderTags, instructionTags, setNote, setPeState, setPeNote, setPlanNote, setSelectedDdx]);

    const hpiMarks = noteRoutingEnabled ? noteMarks : [];
    const seededFindings = useMemo(() => linkedFindings(peState?.items ?? {}, algoRouting), [peState, algoRouting]);
    const ddxItems = [...selectedDdx, ...customDdx];
    const ddxText = ddxItems.map((d, i) => `${i + 1}. ${d}`).join('; ');
    const ddxMarks = algoRouting.ddx.filter(d => selectedDdx.includes(d)).map(d => {
        const at = ddxItems.indexOf(d);
        const start = ddxItems.slice(0, at).reduce((n, p, i) => n + `${i + 1}. ${p}; `.length, `${at + 1}. `.length);
        return { id: d, start, end: start + d.length };
    });
    const planMarks = useMemo(() => planSeedMarks(planNote, algoRouting.planText), [planNote, algoRouting.planText]);

    const { screens: pePaneScreens, reorder: reorderPe, toggleSystem: togglePeSystem } = usePEPaneScreens({
        peState,
        selectedBlockKeys,
        onPeStateChange: setPeState,
        onBlockKeysChange: setSelectedBlockKeys,
        onPeNoteChange: setPeNote,
        onClose: closePane,
    });
    const { screens: planPaneScreens } = usePlanPaneScreens({
        planState,
        orderTags,
        instructionTags,
        orderSets,
        onPlanStateChange: setPlanState,
        onPlanNoteChange: setPlanNote,
        onClose: closePane,
    });

    const doneHeaderAction = (
        <PillButton icon={Check} iconSize={18} accent="success" onClick={closePane} label="Done" />
    );

    const paneScreens: Record<string, StackScreen> = {
        ...pePaneScreens,
        ...planPaneScreens,
        's-cc': {
            title: 'Chief Complaint',
            headerLeft: resetHeaderMenu(!!chiefComplaint.trim(), () => setChiefComplaint('')),
            headerActions: doneHeaderAction,
            render: () => (
                <TextSectionEditor
                    value={chiefComplaint}
                    onChange={setChiefComplaint}
                    placeholder="Chief complaint"
                    multiline={false}
                />
            ),
        },
        's-hpi': {
            title: 'History of Present Illness',
            headerLeft: resetHeaderMenu(!!note.trim(), () => changeNote('')),
            headerActions: doneHeaderAction,
            render: () => <TextSectionEditor value={note} onChange={changeNote} marks={hpiMarks} placeholder="Chief complaint, onset, duration, character, associated symptoms..." />,
        },
        's-hx': historyPaneScreen(history, setHistory, doneHeaderAction),
        's-ddx': ddxPaneScreen(
            { available: availableDdx, selected: selectedDdx, custom: customDdx, onChange: setDdx },
            doneHeaderAction,
        ),
    };

    const paneStack = useStack({
        isOpen: paneVisible,
        initial: paneScreen ?? { key: 's-hpi' },
        screens: paneScreens,
        navRef: paneNavRef,
    });

    const liveDraftRef = useRef<AlgorithmNoteDraft | null>(null);
    liveDraftRef.current = restore ? null : {
        symptomIcon: selectedSymptom.icon,
        chiefComplaint,
        hpi: note,
        peNote,
        peState,
        planNote,
        history,
        selectedDdx,
        customDdx,
        includeDecisionMaking,
        hpiMarks: noteMarks,
        planState,
        seed: seedRef.current,
        savedNoteId: savedIdRef.current,
        logged,
    };
    const wasVisibleRef = useRef(isVisible);
    useEffect(() => {
        if (wasVisibleRef.current && !isVisible && liveDraftRef.current) {
            const live = useNavigationStore.getState().selectedSymptom?.icon;
            if (live === selectedSymptom.icon) setAlgorithmNoteDraft(liveDraftRef.current);
        }
        wasVisibleRef.current = isVisible;
    }, [isVisible, selectedSymptom.icon, setAlgorithmNoteDraft]);

    const handleLog = useCallback(async () => {
        if (logged) return;
        setLogged(true);
        await logNow(selectedSymptom.icon);
    }, [logged, logNow, selectedSymptom.icon]);

    const handleSave = useCallback(async (): Promise<boolean> => {
        if (!encodedValue) return false;
        const id = await saveNote({
            id: savedIdRef.current,
            userId: authUserId ?? null,
            encodedText: encodedValue,
            symptomIcon: selectedSymptom.icon,
            symptomText: selectedSymptom.text,
            dispositionType: disposition.type,
            dispositionText: disposition.text,
        });
        if (id) savedIdRef.current = id;
        return !!id;
    }, [encodedValue, saveNote, authUserId, selectedSymptom.icon, selectedSymptom.text, disposition.type, disposition.text]);

    const finishOptions = useMemo<ContextMenuItem[]>(() => {
        const isUpdate = !!savedIdRef.current && savedNotes.some(n => n.id === savedIdRef.current);
        const saveLabel = isUpdate
            ? 'Update My Notes'
            : savedNotes.length >= SAVED_NOTES_CAP ? 'Save (replaces oldest)' : 'Save to My Notes';
        const close = () => onExpansionChange(false);
        const opts: ContextMenuItem[] = [];
        if (encodedValue) {
            opts.push({ key: 'save', label: saveLabel, icon: Save, onAction: async () => {
                if (await handleSave()) emitCopied('Saved to My Notes');
            } });
        }
        if (!logged) {
            opts.push({ key: 'log', label: 'Log training', icon: GraduationCap, onAction: () => {
                void handleLog();
                emitCopied('Training logged');
            } });
        }
        opts.push(...noteExportOptions({
            onExportSF600: () => { if (previewNote) startExport('sf600'); },
            onExportDD689: () => { if (encodedValue) startExport('dd689'); },
            onShare: handleShare,
            onEditInProvider: encodedValue ? async () => {
                await editInProvider(encodedValue, { beforeOpen: close });
            } : undefined,
        }));
        return opts;
    }, [savedNotes, encodedValue, previewNote, logged, handleSave, handleLog, handleShare, onExpansionChange, editInProvider, startExport]);

    const handleAdvance = () => {
        if (dmContent.length === 0) { handleNext(); return; }
        setDmConfirmOpen(true);
    };

    return (
        <>
        <PaneSurface
            isOpen={isVisible}
            onClose={() => onExpansionChange(false)}
            title={visiblePages[currentPage]?.label ?? ''}
            onBack={currentPage > 0 ? handlePageBack : undefined}
            rightContent={dmContent.length > 0 ? (
                <HeaderPill>
                    <PillButton icon={Info} iconSize={18} onClick={() => setDmOpen(true)} label="Decision making" />
                </HeaderPill>
            ) : undefined}
            width={480}
            maxHeight={90}
            zIndex={1100}
            desktopZIndex={70}
            cascadeNested
        >
            <div
                className="min-h-[60svh]"
                style={{ touchAction: isMobile ? 'pan-y' : 'auto' }}
                onTouchStart={isMobile ? handleSwipeStart : undefined}
                onTouchMove={isMobile ? handleSwipeMove : undefined}
                onTouchEnd={isMobile ? handleSwipeEnd : undefined}
                onTouchCancel={isMobile ? handleSwipeEnd : undefined}
            >
                <PanelFade motionKey={currentPageId} direction={slideDirection === 'right' ? 'back' : 'forward'}>
                    <div className={`w-full px-4 pt-4 pb-8 ${currentPageId !== 'edit' ? 'hidden' : ''}`}>
                        <div className="space-y-4">
                                <div className="space-y-2">
                                    <p className={SECTION_LABEL_CLASS}>Chief Complaint</p>
                                    <TextSectionCard
                                        addLabel="Add chief complaint"
                                        value={chiefComplaint}
                                        onOpen={() => setPaneScreen({ key: 's-cc' })}
                                    />
                                </div>

                                <div className="space-y-2">
                                    <p className={SECTION_LABEL_CLASS}>History of Present Illness</p>
                                    <TextSectionCard
                                        addLabel="Add HPI"
                                        value={note}
                                        marks={hpiMarks}
                                        onOpen={() => setPaneScreen({ key: 's-hpi' })}
                                    />
                                    <NoteHistorySection
                                        value={history}
                                        onChange={setHistory}
                                        onOpenPane={(key) => setPaneScreen({ key: 's-hx', params: { key } })}
                                    />
                                </div>

                                <PECenter
                                    selectedBlockKeys={selectedBlockKeys}
                                    items={peState?.items ?? {}}
                                    seeded={seededFindings}
                                    vitals={peState?.vitals ?? {}}
                                    onToggleSystem={togglePeSystem}
                                    onOpenBlock={(blockKey) => setPaneScreen({ key: 's-pe-block', params: { blockKey } })}
                                    onOpenVitals={() => setPaneScreen({ key: 's-pe-vitals' })}
                                    onReorder={reorderPe}
                                    additional={peState?.additional ?? ''}
                                    onOpenFreeText={() => setPaneScreen({ key: 's-pe-freetext' })}
                                />

                                <div className="space-y-2">
                                    <p className={SECTION_LABEL_CLASS}>Differential Diagnosis</p>
                                    {ddxItems.length > 0 ? (
                                        <div
                                            onClick={() => setPaneScreen({ key: 's-ddx' })}
                                            className={`${CARD_CLASS} cursor-pointer active:scale-[0.99] transition-all`}
                                        >
                                            <div className="px-4 py-3 text-sm text-primary whitespace-pre-wrap max-h-64 overflow-y-auto">
                                                <MarkedText text={ddxText} marks={ddxMarks} />
                                            </div>
                                        </div>
                                    ) : (
                                        <EmptyState
                                            title="Add differential"
                                            action={{
                                                icon: Plus,
                                                label: 'Add differential',
                                                onClick: () => setPaneScreen({ key: 's-ddx' }),
                                            }}
                                        />
                                    )}
                                </div>

                                <div className="space-y-2">
                                    <p className={SECTION_LABEL_CLASS}>Plan</p>
                                    {planNote ? (
                                        <div
                                            onClick={() => setPaneScreen({ key: 's-plan' })}
                                            className={`${CARD_CLASS} cursor-pointer active:scale-[0.99] transition-all`}
                                        >
                                            <div className="px-4 py-3 text-sm text-primary whitespace-pre-wrap max-h-64 overflow-y-auto">
                                                <MarkedText text={planNote} marks={planMarks} />
                                            </div>
                                        </div>
                                    ) : (
                                        <EmptyState
                                            title="Add plan"
                                            action={{ icon: Plus, label: 'Add plan', onClick: () => setPaneScreen({ key: 's-plan' }) }}
                                        />
                                    )}
                                </div>
                            </div>
                        </div>

                    <div className={`w-full px-2 pt-2 pb-8 ${currentPageId !== 'fullnote' ? 'hidden' : ''}`}>
                                <div className="space-y-4 mx-2 mt-2">
                                    <NoteOutputSections
                                        previewNote={previewNote}
                                        onCopyNote={() => handleCopy(previewNote)}
                                        onCopyEncoded={() => handleCopy(encodedValue)}
                                        barcode={
                                            <NoteBarcodeGenerator
                                                algorithmOptions={algorithmOptions}
                                                cardStates={cardStates}
                                                noteOptions={{
                                                    includeAlgorithm: true,
                                                    includeDecisionMaking,
                                                    assessmentNote,
                                                    selectedDdx,
                                                    customDdx,
                                                    customNote: note,
                                                    chiefComplaint,
                                                    physicalExamNote: peNote,
                                                    peState: peState ?? undefined,
                                                    planNote,
                                                    history,
                                                    user: profile,
                                                    userId: authUserId,
                                                }}
                                                symptomCode={selectedSymptom?.icon?.replace('-', '') || 'A1'}
                                                onEncodedValueChange={setEncodedValue}
                                                layout={encodedValue.length > 300 ? 'col' : 'row'}
                                            />
                                        }
                                    />

                            </div>
                    </div>
                </PanelFade>

            </div>
                <NoteWizardFooter
                    currentPage={currentPage} visiblePages={visiblePages} slideDirection={slideDirection}
                    handleNext={handleAdvance}
                    finishItems={finishOptions}
                />
                {!isMobile && (
                    <StackPane stack={paneStack} isOpen={paneVisible} onClose={closePane}>
                        {paneStack.body('')}
                    </StackPane>
                )}
                {!isMobile && <NoteExportPane flow={exportFlow} />}
                <ConfirmDialog
                    visible={dmConfirmOpen}
                    title="Include decision making in note?"
                    subtitle="Choose whether the algorithm's decision-making summary is composed into the final note."
                    variant="primary"
                    confirmLabel="Include DM"
                    cancelLabel="Exclude DM"
                    onConfirm={() => { setIncludeDecisionMaking(true); setDmConfirmOpen(false); handleNext(); }}
                    onCancel={() => { setIncludeDecisionMaking(false); setDmConfirmOpen(false); handleNext(); }}
                />
                <PaneSurface
                    isOpen={dmOpen}
                    onClose={() => setDmOpen(false)}
                    title="Decision Making"
                    eyebrow={`${disposition.type} · ${disposition.text}`}
                    maxHeight={80}
                    zIndex={1150}
                    desktopZIndex={75}
                >
                    <div className="px-4 py-3">
                        <DecisionMaking
                            algorithmOptions={algorithmOptions}
                            cardStates={cardStates}
                            disposition={disposition}
                        />
                    </div>
                </PaneSurface>
        </PaneSurface>
        {isMobile && paneStack.hasScreen && (
            <StackSheet stack={paneStack} isOpen={paneVisible} onClose={closePane} maxHeight={80}>
                {paneStack.body('')}
            </StackSheet>
        )}
        {isMobile && <NoteExportPane flow={exportFlow} />}
        </>
    );
};
