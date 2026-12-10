import { useState, useEffect, useRef, useCallback } from 'react';
import { useClusterLabel } from '../Utilities/clusterLabel';
import type { AlgorithmOptions } from '../Types/AlgorithmTypes';
import type { PEState } from '../Types/PETypes';
import type { CardState } from './useAlgorithm';
import { useNoteCapture } from './useNoteCapture';
import { useNoteShare } from './useNoteShare';
import { useDD689Export } from './useDD689Export';
import { useSF600Export } from './useSF600Export';
import { formatDob, nowStamp, type PatientIdentification, type SF600Stamp } from '../Utilities/SF600Export';
import type { DD689Extras } from '../Utilities/DD689Export';
import { useUserProfile } from './useUserProfile';
import { useAuthStore } from '../stores/useAuthStore';
import { usePageSwipe } from './usePageSwipe';
import { formatSignature } from '../Utilities/NoteFormatter';
import { getColorClasses } from '../Utilities/ColorUtilities';
import { UI_TIMING } from '../Utilities/constants';
import { copyWithHtml } from '../Utilities/clipboardUtils';
import type { AlgorithmNoteDraft, RestoredNote } from '../stores/useNavigationStore';
import { EMPTY_HISTORY, type NoteHistory } from '../Utilities/noteHistory';

type PageId = string;

export interface NoteEditorConfig {
    algorithmOptions: AlgorithmOptions[];
    cardStates: CardState[];
    includeAlgorithm: boolean;
    includeDecisionMaking?: boolean;
    dispositionType: string;
    dispositionText: string;
    selectedSymptom?: { icon: string; text: string };
    visiblePages: { id: string; label: string }[];
    isMobile: boolean;
    initialPage?: number;
    colors: ReturnType<typeof getColorClasses>;
    // Optional — WriteNotePage manages these externally
    shareSymptomText?: string;
    /** Reopened My Notes entry — initial editor content. */
    restore?: RestoredNote;
    draft?: AlgorithmNoteDraft;
}

export function useNoteEditor(config: NoteEditorConfig) {
    const {
        algorithmOptions,
        cardStates,
        includeAlgorithm,
        includeDecisionMaking = true,
        dispositionType,
        dispositionText,
        selectedSymptom,
        visiblePages,
        isMobile,
        initialPage = 0,
        colors: _colors,
        shareSymptomText,
        restore,
        draft,
    } = config;

    const { profile } = useUserProfile();
    const authUserId = useAuthStore(s => s.user?.id);
    // SF600 / DD689 facility line — cluster nickname, falling back to unit name.
    const formClinicName = useClusterLabel(useAuthStore(s => s.clinicId), profile.clinicName);

    // --- Note content state ---
    const seed = restore ?? draft;
    const [chiefComplaint, setChiefComplaint] = useState(seed?.chiefComplaint || (selectedSymptom?.text?.trim() ?? ''));
    const [note, setNote] = useState(seed?.hpi ?? '');
    const [previewNote, setPreviewNote] = useState('');
    const [peNote, setPeNote] = useState(seed?.peNote ?? '');
    const [peState, setPeState] = useState<PEState | null>(seed?.peState ?? null);
    const [planNote, setPlanNote] = useState(seed?.planNote ?? '');
    const [assessmentNote, setAssessmentNote] = useState(restore?.assessmentNote ?? '');
    const [history, setHistory] = useState<NoteHistory>(seed?.history ?? EMPTY_HISTORY);
    const [selectedDdx, setSelectedDdx] = useState<string[]>(seed?.selectedDdx ?? []);
    const [customDdx, setCustomDdx] = useState<string[]>(seed?.customDdx ?? []);
    const [encodedValue, setEncodedValue] = useState('');

    // --- Page navigation state ---
    const [currentPage, setCurrentPage] = useState(() =>
        initialPage >= 3 ? visiblePages.length - 1 : Math.min(initialPage, visiblePages.length - 1)
    );
    const currentPageId: PageId = visiblePages[currentPage]?.id ?? visiblePages[0]?.id ?? 'edit';
    const [slideDirection, setSlideDirection] = useState<'left' | 'right' | ''>('');

    // --- Refs ---
    const currentPageRef = useRef(currentPage);
    currentPageRef.current = currentPage;

    // --- Hooks ---
    const { generateNote } = useNoteCapture(algorithmOptions, cardStates);
    const signature = formatSignature(profile);
    const { shareNote, shareStatus } = useNoteShare();
    const { exportDD689, exportStatus, dd689Preview, downloadDD689, clearDD689Preview, buildRedactedDD689 } = useDD689Export();
    const { exportSF600, sf600ExportStatus, sf600Preview, downloadSF600, clearSF600Preview } = useSF600Export();

    // --- Preview note generation ---
    useEffect(() => {
        const result = generateNote(
            { includeAlgorithm, includeDecisionMaking, assessmentNote, selectedDdx, customDdx, customNote: note, chiefComplaint, physicalExamNote: peNote, planNote, history },
            dispositionType,
            dispositionText,
            selectedSymptom,
        );
        setPreviewNote(result.fullNote);
    }, [note, assessmentNote, selectedDdx, customDdx, peNote, planNote, history, chiefComplaint, generateNote, dispositionType, dispositionText, selectedSymptom, includeAlgorithm, includeDecisionMaking]);

    // --- Copy handler — confirmation is the shared CopiedModal, raised by copyWithHtml ---
    const handleCopy = useCallback((text: string) => {
        copyWithHtml(text);
    }, []);

    // --- Share handler ---
    const handleShare = useCallback(() => {
        if (!encodedValue) return;
        shareNote({
            encodedText: encodedValue,
            symptomText: shareSymptomText ?? selectedSymptom?.text ?? 'Note',
            dispositionType,
            dispositionText,
        }, isMobile);
    }, [encodedValue, selectedSymptom, dispositionType, dispositionText, isMobile, shareNote, shareSymptomText]);

    // --- DD689 PDF export handler ---
    const handleExportDD689 = useCallback((patient?: PatientIdentification, extras?: DD689Extras) => {
        if (!encodedValue) return;
        const authorParts = [
            profile.lastName,
            profile.firstName,
            profile.middleInitial,
            profile.credential,
            profile.rank,
        ].filter(Boolean);
        exportDD689({
            encodedValue,
            dispositionType,
            dispositionText,
            symptomText: shareSymptomText ?? selectedSymptom?.text ?? 'Note',
            clinicName: formClinicName || '',
            authorLine: authorParts.length ? authorParts.join(', ') : undefined,
            patient,
            ...extras,
        });
    }, [encodedValue, dispositionType, dispositionText, selectedSymptom, exportDD689, profile, shareSymptomText, formClinicName]);

    // --- SF600 PDF export handler ---
    const handleExportSF600 = useCallback((patient?: PatientIdentification, stamp: SF600Stamp = nowStamp()) => {
        if (!previewNote) return;
        const nameParts = [profile.lastName, profile.firstName, profile.middleInitial].filter(Boolean).join(' ');
        const suffix = [profile.credential, profile.rank, profile.component].filter(Boolean).join(', ');
        const sigName = suffix ? `${nameParts} ${suffix}` : nameParts;
        exportSF600({
            noteText: previewNote,
            date: formatDob(stamp.date),
            time: stamp.time,
            signatureName: sigName || undefined,
            patient,
            facility: formClinicName || undefined,
            history,
        });
    }, [previewNote, exportSF600, profile, formClinicName, history]);

    // --- Slide animation helper ---
    const handleSlideAnimation = useCallback((direction: 'left' | 'right') => {
        setSlideDirection(direction);
        setTimeout(() => setSlideDirection(''), UI_TIMING.SLIDE_ANIMATION);
    }, []);

    // --- Page navigation ---
    const handleNext = useCallback(() => {
        setCurrentPage(prev => {
            if (prev >= visiblePages.length - 1) return prev;
            handleSlideAnimation('left');
            return prev + 1;
        });
    }, [handleSlideAnimation, visiblePages.length]);

    const handlePageBack = useCallback(() => {
        setCurrentPage(prev => {
            if (prev <= 0) return prev;
            handleSlideAnimation('right');
            return prev - 1;
        });
    }, [handleSlideAnimation]);

    // --- Page swipe (mobile) ---
    const handleSwipeLeft = useCallback(() => {
        const page = currentPageRef.current;
        if (page < visiblePages.length - 1) {
            handleSlideAnimation('left');
            setCurrentPage(page + 1);
        }
    }, [handleSlideAnimation, visiblePages.length]);

    const handleSwipeRight = useCallback(() => {
        const page = currentPageRef.current;
        if (page > 0) {
            handleSlideAnimation('right');
            setCurrentPage(page - 1);
        }
    }, [handleSlideAnimation]);

    const { onTouchStart: handleSwipeStart, onTouchMove: handleSwipeMove, onTouchEnd: handleSwipeEnd } = usePageSwipe(
        handleSwipeLeft,
        handleSwipeRight,
        isMobile,
    );

    return {
        // Note state
        chiefComplaint, setChiefComplaint,
        note, setNote, previewNote,
        peNote, setPeNote,
        peState, setPeState,
        planNote, setPlanNote,
        assessmentNote, setAssessmentNote,
        history, setHistory,
        selectedDdx, setSelectedDdx,
        customDdx, setCustomDdx,
        encodedValue, setEncodedValue,

        // Page navigation
        currentPage, currentPageId, slideDirection,
        handleNext, handlePageBack, handleSlideAnimation,

        // Swipe
        handleSwipeLeft, handleSwipeRight,
        handleSwipeStart, handleSwipeMove, handleSwipeEnd,

        // Handlers
        handleCopy, handleShare, handleExportDD689, handleExportSF600,
        shareStatus, exportStatus, sf600ExportStatus,
        dd689Preview, downloadDD689, clearDD689Preview, buildRedactedDD689,
        sf600Preview, downloadSF600, clearSF600Preview,

        // Refs
        currentPageRef,

        // Profile / auth data (for barcode)
        profile, authUserId, signature, colors: _colors,
    };
}
