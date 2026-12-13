import type { PropertyItem, UnitOfIssue } from '../Types/PropertyTypes'
import { clipToWidth, toWinAnsi } from './pdfText'
export { downloadPdfBytes } from './downloadUtils'

export type DD1750Item = Pick<PropertyItem, 'name' | 'nomenclature' | 'nsn' | 'serial_number'> & {
  quantity?: number
  unit_of_issue?: UnitOfIssue | null
}

export interface DD1750Params {
  zoneName: string
  packedBy?: string
  reviewedBy?: string
  date: string
  items: DD1750Item[]
}

const ITEMS_PER_PAGE = 22

const COORDS = {
  packedBy: { x: 185, y: 723 },
  noBoxes:  { cx: 320, y: 723 },
  endItem:  { x: 52, y: 672 },
  date:     { x: 412, y: 681 },
  pageNum:  { cx: 470, y: 659 },
  pageTot:  { cx: 520, y: 659 },
  reviewedBy: { x: 55, y: 44 },

  table: {
    firstRowY: 605,
    rowHeight: 23.5,
    cols: {
      boxNo:    { cx: 67 },
      contents: { x: 92,  maxWidth: 268 },
      ui:       { cx: 382 },
      initial:  { cx: 427 },
      total:    { cx: 537 },
    },
  },

  fontSize: { header: 9, body: 8 },
} as const

export async function generateDD1750(params: DD1750Params): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib')

  const templateUrl = new URL('../Data/DD1750.pdf', import.meta.url).href
  const templateBytes = await fetch(templateUrl).then((r) => r.arrayBuffer())
  const pdfDoc = await PDFDocument.load(templateBytes, { ignoreEncryption: true })

  try { pdfDoc.getForm().flatten() } catch { }

  while (pdfDoc.getPageCount() > 1) pdfDoc.removePage(1)

  const totalPages = Math.max(1, Math.ceil(params.items.length / ITEMS_PER_PAGE))
  for (let p = 1; p < totalPages; p++) {
    const [copy] = await pdfDoc.copyPages(pdfDoc, [0])
    pdfDoc.addPage(copy)
  }

  const font = await pdfDoc.embedFont(StandardFonts.Helvetica)
  const black = rgb(0, 0, 0)

  const clean = (text: string) => toWinAnsi(text, font)
  const drawCentered = (page: import('pdf-lib').PDFPage, text: string, cx: number, y: number, size: number) => {
    const safe = clean(text)
    const w = font.widthOfTextAtSize(safe, size)
    page.drawText(safe, { x: cx - w / 2, y, size, font, color: black })
  }

  const pages = pdfDoc.getPages()

  for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
    const page = pages[pageIdx]
    const startIdx = pageIdx * ITEMS_PER_PAGE
    const pageItems = params.items.slice(startIdx, startIdx + ITEMS_PER_PAGE)
    const hz = COORDS.fontSize.header

    if (params.packedBy) {
      page.drawText(clean(params.packedBy), { x: COORDS.packedBy.x, y: COORDS.packedBy.y, size: hz, font, color: black })
    }
    drawCentered(page, '1', COORDS.noBoxes.cx, COORDS.noBoxes.y, hz)
    page.drawText(clean(params.zoneName), { x: COORDS.endItem.x, y: COORDS.endItem.y, size: hz, font, color: black })
    page.drawText(clean(params.date), { x: COORDS.date.x, y: COORDS.date.y, size: hz, font, color: black })
    drawCentered(page, String(pageIdx + 1), COORDS.pageNum.cx, COORDS.pageNum.y, hz)
    drawCentered(page, String(totalPages), COORDS.pageTot.cx, COORDS.pageTot.y, hz)
    if (params.reviewedBy) {
      page.drawText(clean(params.reviewedBy), { x: COORDS.reviewedBy.x, y: COORDS.reviewedBy.y, size: hz, font, color: black })
    }

    const { cols } = COORDS.table
    pageItems.forEach((item, i) => {
      const y = COORDS.table.firstRowY - i * COORDS.table.rowHeight
      const sz = COORDS.fontSize.body
      const qty = String(item.quantity ?? 1)

      drawCentered(page, String(startIdx + i + 1), cols.boxNo.cx, y, sz)

      const nom = item.nomenclature || item.name
      const contents = [
        item.nsn ? item.nsn : null,
        nom,
        item.serial_number ? `(S/N: ${item.serial_number})` : null,
      ].filter(Boolean).join('  ')
      page.drawText(clipToWidth(clean(contents), font, sz, cols.contents.maxWidth), { x: cols.contents.x, y, size: sz, font, color: black })

      drawCentered(page, item.unit_of_issue || 'EA', cols.ui.cx, y, sz)

      drawCentered(page, qty, cols.initial.cx, y, sz)
      drawCentered(page, qty, cols.total.cx, y, sz)
    })
  }

  return pdfDoc.save()
}
