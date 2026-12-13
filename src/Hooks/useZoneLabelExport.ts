import { useCallback } from 'react'
import type { LabelSheetParams } from '../Utilities/PropertyLabelExport'
import { usePdfExport } from './usePdfExport'

export function useZoneLabelExport() {
  const generateFn = useCallback(async (params: LabelSheetParams) => {
    const { generateLabelSheet } = await import('../Utilities/PropertyLabelExport')
    const bytes = await generateLabelSheet({ ...params, kind: 'zone' })
    const preset = typeof params.geometry === 'string' ? params.geometry : 'custom'
    const filename = `zone-labels-${preset}-${params.items.length}.pdf`
    return { bytes, filename }
  }, [])

  const { status, error, preview, exportPdf, downloadPreview, clearPreview } = usePdfExport(generateFn)

  return {
    exportZoneLabels: exportPdf,
    status,
    error,
    zoneLabelPreview: preview,
    downloadZoneLabels: downloadPreview,
    clearZoneLabelPreview: clearPreview,
  }
}
