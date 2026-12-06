/**
 * Hook for lazy-loading DA Form 3161 (Turn-In) PDF generation. Like useDA2062Export,
 * pdf-lib + the generator are only imported when the user actually exports. Generates
 * the filled 3161 and surfaces it for in-app preview (PdfPreview) rather than
 * auto-downloading; the user saves from there.
 */
import { useCallback } from 'react'
import type { DA3161Params } from '../Utilities/DA3161Export'
import { usePdfExport } from './usePdfExport'

export function useDA3161Export() {
  const generateFn = useCallback(async (params: DA3161Params) => {
    const { generateDA3161 } = await import('../Utilities/DA3161Export')
    const bytes = await generateDA3161(params)

    const who = params.fromHolder.displayName.replace(/[^a-zA-Z0-9]/g, '_') || 'turnin'
    const filename = `DA3161-TurnIn-${who}-${params.date.replace(/\//g, '-')}.pdf`

    return { bytes, filename }
  }, [])

  const { status, error, preview, exportPdf: exportDA3161, downloadPreview: downloadDA3161, clearPreview: clearDA3161Preview } = usePdfExport(generateFn)

  return { exportDA3161, status, error, da3161Preview: preview, downloadDA3161, clearDA3161Preview }
}
