// Hooks/useDD689Export.ts — Export a note as a filled DD Form 689 PDF
import { useCallback, useRef } from 'react';
import type { DD689ExportParams } from '../Utilities/DD689Export';
import { usePdfExport, type PdfPreviewData } from './usePdfExport';

export type ExportStatus = 'idle' | 'generating' | 'done' | 'error';

function dd689Filename(params: DD689ExportParams, suffix = ''): string {
    const stem = params.symptomText?.replace(/[^a-zA-Z0-9]/g, '-') || 'note';
    return `DD689-${stem}${suffix}.pdf`;
}

/** Lazy-loads the DD689 PDF generator and returns preview data. */
export function useDD689Export() {
    const lastParams = useRef<DD689ExportParams | null>(null);

    const generateFn = useCallback(async (params: DD689ExportParams) => {
        lastParams.current = params;
        const { generateDD689Pdf } = await import('../Utilities/DD689Export');
        const bytes = await generateDD689Pdf(params);
        return { bytes, filename: dd689Filename(params) };
    }, []);

    const { status, preview, exportPdf, downloadPreview, clearPreview } = usePdfExport(generateFn);

    const buildRedacted = useCallback(async (): Promise<PdfPreviewData | null> => {
        const params = lastParams.current;
        if (!params) return null;
        const { generateDD689Pdf } = await import('../Utilities/DD689Export');
        const bytes = await generateDD689Pdf({ ...params, redact: true });
        return { bytes, filename: dd689Filename(params, '-redacted') };
    }, []);

    const clear = useCallback(() => {
        lastParams.current = null;
        clearPreview();
    }, [clearPreview]);

    return {
        exportDD689: exportPdf,
        exportStatus: status,
        dd689Preview: preview,
        downloadDD689: downloadPreview,
        clearDD689Preview: clear,
        buildRedactedDD689: buildRedacted,
    };
}
