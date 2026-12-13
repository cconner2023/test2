import type { PropertyItem, HolderInfo, UnitOfIssue } from '../Types/PropertyTypes'
import { clipToWidth, toWinAnsi } from './pdfText'
export { downloadPdfBytes } from './downloadUtils'

export type DA3161Item = Pick<PropertyItem, 'name' | 'nomenclature' | 'nsn' | 'serial_number'> & {
  quantity?: number
  reasonCode?: string
  unit_of_issue?: UnitOfIssue | null
}

export interface DA3161Params {
  items: DA3161Item[]
  fromHolder: HolderInfo
  sendTo?: string
  requestNo: string
  date: string
}

const ITEMS_PER_PAGE = 14

const COORDS = {
  turnInMark: { cx: 287.5, y: 567, size: 9 },
  reqFrom: { x: 33, y: 521 },
  sendTo:  { x: 33, y: 545 },
  reqNo:   { x: 429, y: 569 },
  dateRqd: { x: 338, y: 545 },
  row: { firstY: 429, height: 24 },
  cols: {
    itemNoCx: 50,
    stock: 75,
    desc: 183, descW: 144,
    uiCx: 348,
    qtyCx: 395,
    codeCx: 449,
  },
  bottom: { dateX: 104, dateY: 54, byX: 183, byY: 53 },
  fontSize: 7,
} as const

export async function generateDA3161(params: DA3161Params): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib')

  const templateUrl = new URL('../Data/DA3161.pdf', import.meta.url).href
  const templateBytes = await fetch(templateUrl).then((r) => r.arrayBuffer())
  const pdfDoc = await PDFDocument.load(templateBytes)

  const font = await pdfDoc.embedFont(StandardFonts.Helvetica)
  const black = rgb(0, 0, 0)
  const sz = COORDS.fontSize

  const draw = (page: import('pdf-lib').PDFPage, text: string, x: number, y: number, maxWidth?: number) => {
    const safe = toWinAnsi(text, font)
    page.drawText(maxWidth ? clipToWidth(safe, font, sz, maxWidth) : safe, { x, y, size: sz, font, color: black })
  }
  const drawCentered = (page: import('pdf-lib').PDFPage, text: string, cx: number, y: number, size: number = sz) => {
    const safe = toWinAnsi(text, font)
    const w = font.widthOfTextAtSize(safe, size)
    page.drawText(safe, { x: cx - w / 2, y, size, font, color: black })
  }

  const totalPages = Math.max(1, Math.ceil(params.items.length / ITEMS_PER_PAGE))

  if (totalPages > 1) {
    const srcDoc = await PDFDocument.load(templateBytes)
    for (let p = 1; p < totalPages; p++) {
      const [copied] = await pdfDoc.copyPages(srcDoc, [0])
      pdfDoc.addPage(copied)
    }
  }

  const pages = pdfDoc.getPages()

  for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
    const page = pages[pageIdx]
    const startIdx = pageIdx * ITEMS_PER_PAGE
    const pageItems = params.items.slice(startIdx, startIdx + ITEMS_PER_PAGE)

    drawCentered(page, 'X', COORDS.turnInMark.cx, COORDS.turnInMark.y, COORDS.turnInMark.size)
    draw(page, params.fromHolder.displayName, COORDS.reqFrom.x, COORDS.reqFrom.y, 244)
    if (params.sendTo) draw(page, params.sendTo, COORDS.sendTo.x, COORDS.sendTo.y, 244)
    draw(page, params.requestNo, COORDS.reqNo.x, COORDS.reqNo.y, 158)
    draw(page, params.date, COORDS.dateRqd.x, COORDS.dateRqd.y)

    const { cols } = COORDS
    pageItems.forEach((item, i) => {
      const globalIdx = startIdx + i
      const y = COORDS.row.firstY - i * COORDS.row.height

      drawCentered(page, String(globalIdx + 1), cols.itemNoCx, y)
      if (item.nsn) draw(page, item.nsn, cols.stock, y, 100)
      const base = item.nomenclature || item.name
      const desc = item.serial_number ? `${base} (S/N: ${item.serial_number})` : base
      draw(page, desc, cols.desc, y, cols.descW)
      drawCentered(page, item.unit_of_issue || 'EA', cols.uiCx, y)
      drawCentered(page, String(item.quantity ?? 1), cols.qtyCx, y)
      drawCentered(page, item.reasonCode || 'EX', cols.codeCx, y)
    })

    if (pageIdx === totalPages - 1) {
      draw(page, params.date, COORDS.bottom.dateX, COORDS.bottom.dateY)
      draw(page, params.fromHolder.displayName, COORDS.bottom.byX, COORDS.bottom.byY, 108)
    }
  }

  return pdfDoc.save()
}
