
import { barcodeSymbols, renderBarcodeSymbol, type BarcodeSymbol } from './barcodeCodec';
import { logError } from './ErrorHandler';
import { base64ToBytes } from '../lib/base64Utils';
import { toWinAnsi, wrapText } from './pdfText';
import type { PatientIdentification } from './SF600Export';
export { downloadPdfBytes } from './downloadUtils';

const COORDS = {
    barcode: { x: 306, y: 425, size: 90 },
    seriesGrid: { x: 36, y: 36, width: 540, gridTop: 328, cols: 5, gap: 6, maxSize: 78 },
    authorLine: { x: 310, y: 390 },
    remarksColumn: { x: 401, topY: 495, maxWidth: 170, floorY: 402 },
    clinicName: { x: 370, y: 675, maxWidth: 270 },
    algorithmTitle: { x: 50, y: 710 },
    date: { x: 374, y: 710 },
    patientName: { x: 50, y: 674 },
    dodid: { x: 50, y: 638 },
    rankGrade: { x: 212, y: 638 },
    signature: { x: 312, y: 342, maxWidth: 150, maxHeight: 26 },
    fontSize: { disposition: 10, profile: 9, clinicName: 10, authorLine: 10, algorithmTitle: 10, patient: 10, date: 10 },
    lineHeight: { disposition: 11, profile: 10 },
} as const

export interface DD689Extras {
    profile: string;
    signatureImage?: string;
}

export interface DD689ExportParams extends Partial<DD689Extras> {
    encodedValue: string;
    dispositionType: string;
    dispositionText: string;
    symptomText: string;
    clinicName?: string;
    authorLine?: string;
    patient?: PatientIdentification;
    redact?: boolean;
}

function yyyymmdd(d: Date): string {
    return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

function generateBarcodePng(symbol: BarcodeSymbol): Uint8Array {
    const canvas = document.createElement('canvas');
    renderBarcodeSymbol(canvas, symbol, { scale: 4, padding: 2 });

    const dataUrl = canvas.toDataURL('image/png');
    const base64 = dataUrl.split(',')[1];
    return base64ToBytes(base64);
}

export async function generateDD689Pdf(params: DD689ExportParams): Promise<Uint8Array> {
    const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');

    const templateUrl = new URL('../Data/DD689TEMP.pdf', import.meta.url).href;
    const templateBytes = await fetch(templateUrl).then(r => r.arrayBuffer());
    const pdfDoc = await PDFDocument.load(templateBytes);

    const page = pdfDoc.getPages()[0];
    const fontBold = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const gray = rgb(0.502, 0.522, 0.533);

    if (params.encodedValue) {
        try {
            const symbols = barcodeSymbols(params.encodedValue);
            const images = await Promise.all(symbols.map(sym => pdfDoc.embedPng(generateBarcodePng(sym))));
            const n = images.length;
            if (n === 1) {
                page.drawImage(images[0], {
                    x: COORDS.barcode.x,
                    y: COORDS.barcode.y,
                    width: COORDS.barcode.size,
                    height: COORDS.barcode.size,
                });
            } else {
                const g = COORDS.seriesGrid;
                const rows = Math.ceil(n / g.cols);
                const pitchX = g.width / g.cols;
                const size = Math.min(
                    g.maxSize,
                    pitchX - g.gap,
                    (g.gridTop - g.y - (rows - 1) * g.gap) / rows,
                );
                images.forEach((img, i) => {
                    const col = i % g.cols;
                    const row = Math.floor(i / g.cols);
                    const x = g.x + col * pitchX;
                    const y = g.gridTop - (row + 1) * size - row * g.gap;
                    page.drawImage(img, { x, y, width: size, height: size });
                });
            }
        } catch (e) {
            logError('DD689Export.barcode', e);
        }
    }

    if (params.authorLine) {
        page.drawText(toWinAnsi(params.authorLine, fontBold), {
            x: COORDS.authorLine.x,
            y: COORDS.authorLine.y,
            size: COORDS.fontSize.authorLine,
            font: fontBold,
            color: gray,
        });
    }

    const dispText = params.dispositionType
        ? `${params.dispositionType}${params.dispositionText ? ' — ' + params.dispositionText : ''}`
        : '';
    const col = COORDS.remarksColumn;
    let colY = col.topY;
    const drawColumn = (text: string, size: number, lineHeight: number) => {
        const lines = wrapText(toWinAnsi(text, fontBold), fontBold, size, col.maxWidth);
        for (let i = 0; i < lines.length; i++) {
            if (colY < col.floorY) return;
            const last = colY - lineHeight < col.floorY && i < lines.length - 1;
            page.drawText(last ? `${lines[i]}…` : lines[i], {
                x: col.x, y: colY, size, font: fontBold, color: gray,
            });
            colY -= lineHeight;
        }
    };
    if (dispText) drawColumn(dispText, COORDS.fontSize.disposition, COORDS.lineHeight.disposition);
    const profile = params.profile?.trim();
    if (profile) {
        if (dispText) colY -= COORDS.lineHeight.profile / 2;
        drawColumn(profile, COORDS.fontSize.profile, COORDS.lineHeight.profile);
    }

    if (params.clinicName) {
        page.drawText(toWinAnsi(params.clinicName, fontBold), {
            x: COORDS.clinicName.x,
            y: COORDS.clinicName.y,
            size: COORDS.fontSize.clinicName,
            font: fontBold,
            color: gray,
        });
    }

    if (params.symptomText) {
        page.drawText(toWinAnsi(params.symptomText, fontBold), {
            x: COORDS.algorithmTitle.x,
            y: COORDS.algorithmTitle.y,
            size: COORDS.fontSize.algorithmTitle,
            font: fontBold,
            color: gray,
        });
    }

    page.drawText(yyyymmdd(new Date()), {
        x: COORDS.date.x,
        y: COORDS.date.y,
        size: COORDS.fontSize.date,
        font: fontBold,
        color: gray,
    });

    if (params.patient) {
        const pt = params.patient;
        const nameLine = params.redact
            ? ''
            : [pt.lastName, [pt.firstName, pt.middleInitial].filter(Boolean).join(' ')]
                .filter(Boolean).join(', ');
        const idLine = params.redact
            ? (pt.dodid ? `****${pt.dodid.slice(-4)}` : '')
            : pt.dodid;
        const fields: [string, { x: number; y: number }][] = [
            [nameLine, COORDS.patientName],
            [idLine, COORDS.dodid],
            [pt.rankGrade, COORDS.rankGrade],
        ];
        for (const [text, at] of fields) {
            if (!text) continue;
            page.drawText(toWinAnsi(text, fontBold), {
                x: at.x,
                y: at.y,
                size: COORDS.fontSize.patient,
                font: fontBold,
                color: gray,
            });
        }
    }

    if (params.signatureImage) {
        try {
            const sigImage = await pdfDoc.embedPng(params.signatureImage);
            const { width, height } = sigImage.scaleToFit(COORDS.signature.maxWidth, COORDS.signature.maxHeight);
            page.drawImage(sigImage, { x: COORDS.signature.x, y: COORDS.signature.y, width, height });
        } catch (e) {
            logError('DD689Export.signature', e);
        }
    }

    return pdfDoc.save();
}

