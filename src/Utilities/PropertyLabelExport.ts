import { renderBarcodeSymbol } from './barcodeCodec'
import { encodeScanTagLatin1, type ScanTagKind } from './scanTags'
import { clipToWidth, toWinAnsi } from './pdfText'
export { downloadPdfBytes } from './downloadUtils'

const PT = 72

export interface LabelItem {
  id: string
  name: string
  nsn: string | null
}

export interface LabelGeometry {
  pageW: number
  pageH: number
  marginLeft: number
  marginTop: number
  labelW: number
  labelH: number
  colPitch: number
  rowPitch: number
  cols: number
  rows: number
}

export type LabelPresetKey = 'standard' | 'fileFolder'

const STANDARD: LabelGeometry = {
  pageW: 8.5 * PT, pageH: 11 * PT,
  marginLeft: 0.1875 * PT, marginTop: 0.5 * PT,
  labelW: 2.625 * PT, labelH: 1 * PT,
  colPitch: 2.75 * PT, rowPitch: 1 * PT,
  cols: 3, rows: 10,
}

const FILE_FOLDER: LabelGeometry = {
  pageW: 8.5 * PT, pageH: 11 * PT,
  marginLeft: 0.3 * PT, marginTop: 0.5 * PT,
  labelW: 3.4375 * PT, labelH: 0.6667 * PT,
  colPitch: 3.65 * PT, rowPitch: 0.6667 * PT,
  cols: 2, rows: 15,
}

export const LABEL_PRESETS: Record<LabelPresetKey, LabelGeometry> = {
  standard: STANDARD,
  fileFolder: FILE_FOLDER,
}

export interface LabelSheetParams {
  items: LabelItem[]
  geometry: LabelPresetKey | LabelGeometry
  startOffset?: number
  kind?: ScanTagKind
}

function renderTagPng(id: string, kind: ScanTagKind): string {
  const text = encodeScanTagLatin1(kind, id)
  if (!text) throw new Error('Label id is not a uuid')
  const canvas = document.createElement('canvas')
  renderBarcodeSymbol(canvas, { text, binary: true }, { scale: 16, padding: 2 })
  return canvas.toDataURL('image/png')
}

export async function generateLabelSheet(params: LabelSheetParams): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib')
  const g = typeof params.geometry === 'string' ? LABEL_PRESETS[params.geometry] : params.geometry
  const perPage = g.cols * g.rows
  const black = rgb(0, 0, 0)
  const gray = rgb(0.35, 0.35, 0.35)

  const kind: ScanTagKind = params.kind ?? 'item'
  const pdfDoc = await PDFDocument.create()
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold)
  const fontReg = await pdfDoc.embedFont(StandardFonts.Helvetica)

  const imgCache = new Map<string, any>()
  async function imgFor(id: string) {
    let img = imgCache.get(id)
    if (!img) {
      img = await pdfDoc.embedPng(renderTagPng(id, kind))
      imgCache.set(id, img)
    }
    return img
  }

  const pad = 4
  const offset = Math.min(perPage - 1, Math.max(0, params.startOffset ?? 0))

  const nameSize = Math.min(9, Math.max(6, g.labelH * 0.16))
  const nsnSize = Math.max(5.5, nameSize - 1.5)

  let page = pdfDoc.addPage([g.pageW, g.pageH])
  for (let i = 0; i < params.items.length; i++) {
    const cellIndex = offset + i
    const pageNo = Math.floor(cellIndex / perPage)
    if (pageNo > 0 && cellIndex % perPage === 0) {
      page = pdfDoc.addPage([g.pageW, g.pageH])
    }
    const slot = cellIndex % perPage
    const col = slot % g.cols
    const row = Math.floor(slot / g.cols)

    const cellLeft = g.marginLeft + col * g.colPitch
    const cellTopY = g.pageH - (g.marginTop + row * g.rowPitch)

    const item = params.items[i]
    const dmSize = g.labelH - pad * 2
    const img = await imgFor(item.id)

    page.drawImage(img, {
      x: cellLeft + pad,
      y: cellTopY - pad - dmSize,
      width: dmSize,
      height: dmSize,
    })

    const textX = cellLeft + pad * 2 + dmSize
    const textW = g.labelW - (textX - cellLeft) - pad
    page.drawText(clipToWidth(toWinAnsi(item.name, fontBold), fontBold, nameSize, textW), {
      x: textX,
      y: cellTopY - pad - nameSize,
      size: nameSize,
      font: fontBold,
      color: black,
    })
    if (item.nsn) {
      page.drawText(clipToWidth(toWinAnsi(`NSN ${item.nsn}`, fontReg), fontReg, nsnSize, textW), {
        x: textX,
        y: cellTopY - pad - nameSize - 2 - nsnSize,
        size: nsnSize,
        font: fontReg,
        color: gray,
      })
    }
  }

  return pdfDoc.save()
}
