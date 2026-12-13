import type { PropertyItem, HolderInfo, UnitOfIssue } from '../Types/PropertyTypes'
import { clipToWidth, toWinAnsi } from './pdfText'
export { downloadPdfBytes } from './downloadUtils'

export type DA2062Item = Pick<PropertyItem, 'name' | 'nomenclature' | 'nsn' | 'serial_number'> & {
  quantity?: number
  quantity_authorized?: number | null
  unit_of_issue?: UnitOfIssue | null
}

export interface DA2062Signature {
  printedName: string
  date: string
  image?: string
}

export interface DA2062Params {
  items: DA2062Item[]
  fromHolder: HolderInfo
  toHolder: HolderInfo
  handReceiptNumber: string
  date: string
  signature?: DA2062Signature
}

const ITEMS_PER_PAGE = 19

const COORDS = {
  from: { x: 220, y: 571, maxWidth: 211 },
  to:   { x: 440, y: 571, maxWidth: 213 },
  hrId: { x: 662, y: 571, maxWidth: 101 },

  table: {
    firstRowY: 492,
    rowHeight: 23.37,
    cols: {
      itemNo:  { cx: 40 },
      nsn:     { x: 57,  maxWidth: 145 },
      desc:    { x: 210, maxWidth: 298 },
      ui:      { cx: 582 },
      qtyAuth: { cx: 607 },
      qtyCols: { A: 632, B: 656, C: 681, D: 705, E: 730, F: 754 },
    },
  },

  signature: {
    textX: 636,
    imageX: 641,
    fontSize: 7,
    endGap: 8,
    sep: ' | ',
    image: { length: 46, thickness: 18 },
  },

  fontSize: { header: 8, body: 7 },
} as const

export async function generateDA2062(params: DA2062Params): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb, degrees } = await import('pdf-lib')

  const templateUrl = new URL('../Data/DA2062-1.pdf', import.meta.url).href
  const templateBytes = await fetch(templateUrl).then(r => r.arrayBuffer())
  const pdfDoc = await PDFDocument.load(templateBytes)

  const font = await pdfDoc.embedFont(StandardFonts.Helvetica)
  const black = rgb(0, 0, 0)

  const clean = (text: string) => toWinAnsi(text, font)
  const drawCentered = (page: import('pdf-lib').PDFPage, text: string, cx: number, y: number, size: number) => {
    const safe = clean(text)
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

  const sigImage = params.signature?.image
    ? await pdfDoc.embedPng(params.signature.image)
    : null

  const pages = pdfDoc.getPages()

  for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
    const page = pages[pageIdx]
    const startIdx = pageIdx * ITEMS_PER_PAGE
    const pageItems = params.items.slice(startIdx, startIdx + ITEMS_PER_PAGE)

    const hz = COORDS.fontSize.header
    page.drawText(clipToWidth(clean(params.fromHolder.displayName), font, hz, COORDS.from.maxWidth), {
      x: COORDS.from.x, y: COORDS.from.y,
      size: hz, font, color: black,
    })
    page.drawText(clipToWidth(clean(params.toHolder.displayName), font, hz, COORDS.to.maxWidth), {
      x: COORDS.to.x, y: COORDS.to.y,
      size: hz, font, color: black,
    })
    page.drawText(clipToWidth(clean(params.handReceiptNumber), font, hz, COORDS.hrId.maxWidth), {
      x: COORDS.hrId.x, y: COORDS.hrId.y,
      size: hz, font, color: black,
    })

    const { cols } = COORDS.table
    pageItems.forEach((item, i) => {
      const globalIdx = startIdx + i
      const y = COORDS.table.firstRowY - i * COORDS.table.rowHeight
      const sz = COORDS.fontSize.body

      drawCentered(page, String(globalIdx + 1), cols.itemNo.cx, y, sz)

      if (item.nsn) {
        page.drawText(clipToWidth(clean(item.nsn), font, sz, cols.nsn.maxWidth), {
          x: cols.nsn.x, y, size: sz, font, color: black,
        })
      }

      const desc = item.nomenclature || item.name
      const fullDesc = item.serial_number
        ? `${desc} (S/N: ${item.serial_number})`
        : desc
      page.drawText(clipToWidth(clean(fullDesc), font, sz, cols.desc.maxWidth), {
        x: cols.desc.x, y, size: sz, font, color: black,
      })

      drawCentered(page, item.unit_of_issue || 'EA', cols.ui.cx, y, sz)

      const qtyStr = String(item.quantity ?? 1)
      const authStr = String(item.quantity_authorized ?? item.quantity ?? 1)
      drawCentered(page, authStr, cols.qtyAuth.cx, y, sz)
      drawCentered(page, qtyStr, cols.qtyCols.A, y, sz)
    })

    const sig = params.signature
    if (sig && pageIdx === totalPages - 1 && pageItems.length > 0) {
      const S = COORDS.signature
      const lastItemY = COORDS.table.firstRowY - (pageItems.length - 1) * COORDS.table.rowHeight
      const endY = lastItemY - S.endGap

      const textLine = clean(sigImage
        ? `${sig.printedName}${S.sep}${sig.date}${S.sep}`
        : `${sig.printedName}${S.sep}${sig.date}`)
      const textWidth = font.widthOfTextAtSize(textLine, S.fontSize)
      const imageLen = sigImage ? S.image.length : 0
      const baseY = endY - (textWidth + imageLen)

      page.drawText(textLine, {
        x: S.textX, y: baseY, size: S.fontSize, font, color: black,
        rotate: degrees(90),
      })

      if (sigImage) {
        const { length, thickness } = S.image
        page.drawImage(sigImage, {
          x: S.imageX,
          y: baseY + textWidth,
          width: length,
          height: thickness,
          rotate: degrees(90),
        })
      }
    }
  }

  return pdfDoc.save()
}

