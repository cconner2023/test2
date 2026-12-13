import { clipToWidth, toWinAnsi, wrapText } from './pdfText'
import { isNoteHeader } from './noteHeaders'
import { historyLine, type NoteHistory } from './noteHistory'
import { MONTHS_UPPER, toDateKey } from './dates'
export { downloadPdfBytes } from './downloadUtils'

export interface PatientIdentification {
  lastName: string
  firstName: string
  middleInitial: string
  dodid: string
  gender: '' | 'M' | 'F'
  dob: string
  rankGrade: string
}

export interface SF600Params {
  noteText: string
  date: string
  time?: string
  signatureName?: string
  patient?: PatientIdentification
  facility?: string
  history?: NoteHistory
}

const NAME_INITIAL = /^[A-Za-z]\.?$/

function signatureInitials(name: string): string {
  const parts = name.split(',').map(s => s.trim()).filter(Boolean)
  if (!parts.length) return ''
  const head = parts[0].split(/\s+/)
  let last: string
  let given: string[]
  if (head.length === 1 && parts.length > 1) {
    last = head[0]
    given = parts[1].split(/\s+/)
  } else if (head.length >= 3 && NAME_INITIAL.test(head[1]) && !NAME_INITIAL.test(head[2])) {
    last = head[head.length - 1]
    given = head.slice(0, -1)
  } else {
    last = head[0]
    given = head.slice(1)
  }
  const picked = given.filter((t, i) => i === 0 || NAME_INITIAL.test(t)).map(t => t[0])
  return [...picked, last[0]].filter(Boolean).join('').toUpperCase()
}

export interface SF600Stamp {
  date: string
  time: string
}

export function nowStamp(d = new Date()): SF600Stamp {
  const p = (n: number) => String(n).padStart(2, '0')
  return {
    date: toDateKey(d),
    time: `${p(d.getHours())}${p(d.getMinutes())}`,
  }
}

export function formatDob(iso: string): string {
  if (!iso) return ''
  const [y, m, d] = iso.split('-')
  const mi = Number(m) - 1
  if (!y || !d || mi < 0 || mi > 11) return iso
  return `${d} ${MONTHS_UPPER[mi]} ${y}`
}


const PAGE1_ANCHOR_Y = 603
const PAGE1_FIRST_GAP = 25
const PAGE1_LINE_HEIGHT = 24
const PAGE1_ROWS = 18

const PAGE2_ANCHOR_Y = 720
const PAGE2_LINE_HEIGHT = 24
const PAGE2_ROWS = 25

function buildRowPositions(anchor: number, rows: number, lineHeight: number, firstGap?: number): number[] {
  const positions = [anchor]
  for (let i = 1; i < rows; i++) {
    const gap = i === 1 && firstGap !== undefined ? firstGap : lineHeight
    positions.push(positions[i - 1] - gap)
  }
  return positions
}

const PAGE1_ROW_Y = buildRowPositions(PAGE1_ANCHOR_Y, PAGE1_ROWS, PAGE1_LINE_HEIGHT, PAGE1_FIRST_GAP)
const PAGE2_ROW_Y = buildRowPositions(PAGE2_ANCHOR_Y, PAGE2_ROWS, PAGE2_LINE_HEIGHT)

const LAYOUT = {
  dateCol: { x: 25 },
  noteCol: { x: 125, maxWidth: 462 },
  page2NoteX: 115,
  fontSize: 10,
} as const

const PATIENT_BLOCK = {
  fontSize: 8,
  x: 30,
  topY: 96,
  lineHeight: 10,
} as const

const FACILITY_BOX = {
  fontSize: 8,
  minFontSize: 6,
  x: 24,
  y: 172,
  maxWidth: 210,
} as const

const HISTORY_BLOCK = {
  fontSize: 8,
  maxWidth: 95,
} as const

const GENDER_LABEL = { M: 'Male', F: 'Female' } as const

export async function generateSF600(params: SF600Params): Promise<Uint8Array> {
  const pdfLib = await import('pdf-lib')
  const { PDFDocument, StandardFonts, rgb } = pdfLib

  const [template1Url, template2Url] = [
    new URL('../Data/SF600_1.pdf', import.meta.url).href,
    new URL('../Data/SF600_2.pdf', import.meta.url).href,
  ]
  const [template1Bytes, template2Bytes] = await Promise.all([
    fetch(template1Url).then(r => r.arrayBuffer()),
    fetch(template2Url).then(r => r.arrayBuffer()),
  ])

  const pdfDoc = await PDFDocument.load(template1Bytes)
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica)
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold)
  const black = rgb(0, 0, 0)

  const dateStamp = toDateKey(new Date()).replace(/-/g, '')
  const clean = (s: string) => toWinAnsi(s, font)
  let noteText = params.noteText
  const h = params.history
  if (h) {
    const moved = new Set((['allergies', 'homeMeds', 'tobacco', 'etoh'] as const).map(k => historyLine(h, k)).filter(Boolean))
    noteText = noteText.split('\n').filter(l => !moved.has(l.trim())).join('\n')
  }
  let noteBody = clean(noteText.replace(/\n?Signed:.*$/m, '').trimEnd())

  const sigName = params.signatureName || ''
  const allLines = wrapText(noteBody, font, LAYOUT.fontSize, LAYOUT.noteCol.maxWidth)
  const sigIndex = sigName ? allLines.length : -1
  if (sigName) {
    allLines.push('')
  }

  const histLines: { text: string; bold?: boolean }[] = []
  if (h) {
    const val = (v: string) => v.trim() || 'Denies'
    const add = (title: string, values: string[]) => {
      histLines.push({ text: title, bold: true })
      for (const v of values) {
        for (const l of wrapText(clean(v), font, HISTORY_BLOCK.fontSize, HISTORY_BLOCK.maxWidth)) histLines.push({ text: l })
      }
    }
    add('ALLERGY:', [val(h.allergies)])
    add('MEDS:', [val(h.homeMeds)])
    add('SocHx:', [`Tobacco: ${val(h.tobacco)}`, `ETOH: ${val(h.etoh)}`])
  }
  const HIST_PAGE1_START = 2
  const histPage1 = histLines.slice(0, PAGE1_ROW_Y.length - HIST_PAGE1_START)
  const histOverflow = histLines.slice(histPage1.length)

  const page1Lines = allLines.slice(0, PAGE1_ROW_Y.length)
  const overflowLines = allLines.slice(PAGE1_ROW_Y.length)
  const continuationPageCount = Math.ceil(Math.max(overflowLines.length, histOverflow.length) / PAGE2_ROW_Y.length)

  if (continuationPageCount > 0) {
    const srcDoc = await PDFDocument.load(template2Bytes)
    for (let p = 0; p < continuationPageCount; p++) {
      const [copied] = await pdfDoc.copyPages(srcDoc, [0])
      pdfDoc.addPage(copied)
    }
  }

  const pages = pdfDoc.getPages()

  const p1 = pages[0]

  if (params.date) {
    p1.drawText(params.date, {
      x: LAYOUT.dateCol.x,
      y: PAGE1_ROW_Y[0],
      size: LAYOUT.fontSize,
      font,
      color: black,
    })
  }
  if (params.time) {
    p1.drawText(params.time, {
      x: LAYOUT.dateCol.x,
      y: PAGE1_ROW_Y[1],
      size: LAYOUT.fontSize,
      font,
      color: black,
    })
  }

  const drawHistLine = (page: ReturnType<typeof pdfDoc.getPages>[0], l: { text: string; bold?: boolean }, y: number) => {
    page.drawText(l.text, { x: LAYOUT.dateCol.x, y, size: HISTORY_BLOCK.fontSize, font: l.bold ? boldFont : font, color: black })
  }
  histPage1.forEach((l, i) => drawHistLine(p1, l, PAGE1_ROW_Y[HIST_PAGE1_START + i]))

  const facility = params.facility && clean(params.facility).trim()
  if (facility) {
    let size: number = FACILITY_BOX.fontSize
    while (size > FACILITY_BOX.minFontSize && font.widthOfTextAtSize(facility, size) > FACILITY_BOX.maxWidth) size -= 0.5
    const text = clipToWidth(facility, font, size, FACILITY_BOX.maxWidth)
    p1.drawText(text, { x: FACILITY_BOX.x, y: FACILITY_BOX.y, size, font, color: black })
  }

  if (params.patient) {
    const pt = params.patient
    const nameLine = [pt.lastName, [pt.firstName, pt.middleInitial].filter(Boolean).join(' ')]
      .filter(Boolean).join(', ')
    const lines = [
      nameLine,
      pt.dodid,
      pt.gender ? GENDER_LABEL[pt.gender] : '',
      formatDob(pt.dob),
      pt.rankGrade,
    ].filter(Boolean)
    lines.forEach((text, i) => {
      p1.drawText(clean(text), {
        x: PATIENT_BLOCK.x,
        y: PATIENT_BLOCK.topY - i * PATIENT_BLOCK.lineHeight,
        size: PATIENT_BLOCK.fontSize,
        font,
        color: black,
      })
    })
  }

  const drawLine = (page: ReturnType<typeof pdfDoc.getPages>[0], line: string, index: number, x: number, y: number) => {
    if (index === sigIndex) {
      const sigText = [sigName, signatureInitials(sigName), dateStamp]
        .filter(Boolean).join(' / ')
      page.drawText(clean(sigText), { x, y, size: LAYOUT.fontSize, font, color: black })
      return
    }

    if (!line) return
    page.drawText(line, {
      x,
      y,
      size: LAYOUT.fontSize,
      font: isNoteHeader(line) ? boldFont : font,
      color: black,
    })
  }

  page1Lines.forEach((line, i) => {
    drawLine(p1, line, i, LAYOUT.noteCol.x, PAGE1_ROW_Y[i])
  })

  for (let p = 0; p < continuationPageCount; p++) {
    const page = pages[p + 1]
    const startLine = p * PAGE2_ROW_Y.length
    const chunk = overflowLines.slice(startLine, startLine + PAGE2_ROW_Y.length)

    chunk.forEach((line, i) => {
      drawLine(page, line, PAGE1_ROW_Y.length + startLine + i, LAYOUT.page2NoteX, PAGE2_ROW_Y[i])
    })
    histOverflow.slice(startLine, startLine + PAGE2_ROW_Y.length)
      .forEach((l, i) => drawHistLine(page, l, PAGE2_ROW_Y[i]))
  }

  return pdfDoc.save()
}
