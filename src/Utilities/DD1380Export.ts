
import { logError } from './ErrorHandler';
import { clipToWidth, toWinAnsi, wrapText } from './pdfText';
export { downloadPdfBytes } from './downloadUtils';
import type { TC3Card } from '../Types/TC3Types';

const COORDS = {
    rosterNo:       { x: 50,  y: 740 },
    patientName:    { x: 150, y: 740 },
    last4:          { x: 400, y: 740 },
    unit:           { x: 450, y: 740 },
    service:        { x: 50,  y: 720 },
    sex:            { x: 200, y: 720 },
    bloodType:      { x: 260, y: 720 },
    dtgInjury:      { x: 320, y: 720 },
    dtgTreatment:   { x: 430, y: 720 },
    allergies:      { x: 50,  y: 700 },
    mechanism:      { x: 50,  y: 680 },
    tqStart:        { x: 50,  y: 640 },
    lineHeight:     14,
    airway:         { x: 50,  y: 580 },
    respiration:    { x: 50,  y: 560 },
    circulation:    { x: 50,  y: 540 },
    vitals:         { x: 300, y: 580 },
    medsStart:      { x: 300, y: 540 },
    evacPriority:   { x: 50,  y: 100 },
    other:          { x: 50,  y: 80  },
    firstResponder: { x: 300, y: 80  },
    notes:          { x: 50,  y: 60  },
    providerName:   { x: 300, y: 60  },
    fontSize:       { default: 8 },
} as const;

const MAX_LIST_ENTRIES = 6;
const NOTES_MAX_LINES = 7;

function fmtDateTime(iso: string): string {
    if (!iso) return '';
    try {
        const d = new Date(iso);
        return d.toLocaleString('en-US', { dateStyle: 'short', timeStyle: 'short', hour12: false });
    } catch { return iso; }
}

export interface DD1380ExportParams {
    card: TC3Card;
    providerName?: string;
}

export async function generateDD1380Pdf(params: DD1380ExportParams): Promise<Uint8Array> {
    const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');

    const templateUrl = new URL('../Data/DD1380.pdf', import.meta.url).href;
    const templateBytes = await fetch(templateUrl).then(r => r.arrayBuffer());
    const pdfDoc = await PDFDocument.load(templateBytes);

    const pages = pdfDoc.getPages();
    const page1 = pages[0];
    const page2 = pages.length > 1 ? pages[1] : null;
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const black = rgb(0, 0, 0);
    const fs = COORDS.fontSize.default;
    const lh = COORDS.lineHeight;

    const draw = (page: typeof page1 | null, text: string, x: number, y: number, maxWidth?: number) => {
        if (!page || !text) return;
        try {
            const safe = toWinAnsi(text, font);
            const out = maxWidth ? clipToWidth(safe, font, fs, maxWidth) : safe;
            if (!out) return;
            page.drawText(out, { x, y, size: fs, font, color: black });
        } catch (e) {
            logError('DD1380Export.draw', e);
        }
    };

    const { card } = params;
    const c = card.casualty;

    draw(page1, c.battleRosterNo, COORDS.rosterNo.x, COORDS.rosterNo.y);
    const fullName = [c.lastName, c.firstName].filter(Boolean).join(', ');
    draw(page1, fullName, COORDS.patientName.x, COORDS.patientName.y);
    draw(page1, c.last4, COORDS.last4.x, COORDS.last4.y);
    draw(page1, c.unit, COORDS.unit.x, COORDS.unit.y);
    draw(page1, c.service, COORDS.service.x, COORDS.service.y);
    draw(page1, c.sex, COORDS.sex.x, COORDS.sex.y);
    draw(page1, c.bloodType, COORDS.bloodType.x, COORDS.bloodType.y);
    draw(page1, fmtDateTime(c.dateTimeOfInjury), COORDS.dtgInjury.x, COORDS.dtgInjury.y);
    draw(page1, fmtDateTime(c.dateTimeOfTreatment), COORDS.dtgTreatment.x, COORDS.dtgTreatment.y);
    draw(page1, c.allergies, COORDS.allergies.x, COORDS.allergies.y);

    const m = card.mechanism;
    let mechText = m.types.join(', ');
    if (m.types.includes('Other') && m.otherDescription) mechText += ` (${m.otherDescription})`;
    draw(page1, mechText, COORDS.mechanism.x, COORDS.mechanism.y);

    const tqs = card.march.massiveHemorrhage.tourniquets;
    const tqDisplay = tqs.slice(0, MAX_LIST_ENTRIES);
    tqDisplay.forEach((tq, i) => {
        const text = `TQ: ${tq.time || '--'} ${tq.location} (${tq.type})`;
        draw(page1, text, COORDS.tqStart.x, COORDS.tqStart.y - i * lh);
    });
    if (tqs.length > MAX_LIST_ENTRIES) {
        const overflow = tqs.length - MAX_LIST_ENTRIES;
        draw(page1, `+${overflow} more`, COORDS.tqStart.x, COORDS.tqStart.y - MAX_LIST_ENTRIES * lh);
    }

    const aw = card.march.airway;
    const awItems: string[] = [];
    if (aw.intact) awItems.push('Intact');
    if (aw.npa) awItems.push('NPA');
    if (aw.cric) awItems.push('CRIC');
    if (aw.ett) awItems.push('ET-Tube');
    if (aw.supraglottic) awItems.push('SGA');
    if (aw.chinLift) awItems.push('Chin Lift');
    if (aw.airwayType) awItems.push(aw.airwayType);
    draw(page1, awItems.join(', '), COORDS.airway.x, COORDS.airway.y);

    const resp = card.march.respiration;
    const respItems: string[] = [];
    if (resp.needleDecomp.performed) respItems.push(`Needle-D (${resp.needleDecomp.side})`);
    if (resp.chestSeal.applied) respItems.push(`Chest-Seal (${resp.chestSeal.side})`);
    if (resp.chestTube) respItems.push('Chest-Tube');
    if (resp.o2) respItems.push(`O2 via ${resp.o2Method || '?'}`);
    draw(page1, respItems.join(', '), COORDS.respiration.x, COORDS.respiration.y);

    const ivs = card.march.circulation.ivAccess;
    const ivDisplay = ivs.slice(0, MAX_LIST_ENTRIES);
    const ivText = ivDisplay.map(iv => `${iv.type} ${iv.site} ${iv.gauge} ${iv.time}`).join('  |  ');
    if (ivs.length > MAX_LIST_ENTRIES) {
        draw(page1, `${ivText}  +${ivs.length - MAX_LIST_ENTRIES} more`, COORDS.circulation.x, COORDS.circulation.y);
    } else {
        draw(page1, ivText, COORDS.circulation.x, COORDS.circulation.y);
    }

    const vs = card.vitals[0];
    if (vs) {
        const vitalsText = [
            vs.pulse ? `HR: ${vs.pulse}` : '',
            vs.rr ? `RR: ${vs.rr}` : '',
            vs.bp ? `BP: ${vs.bp}` : '',
            vs.spo2 ? `SpO2: ${vs.spo2}` : '',
            vs.avpu ? `AVPU: ${vs.avpu}` : '',
        ].filter(Boolean).join('  ');
        draw(page1, vitalsText, COORDS.vitals.x, COORDS.vitals.y);
    }

    const meds = card.medications;
    const medsDisplay = meds.slice(0, MAX_LIST_ENTRIES);
    medsDisplay.forEach((med, i) => {
        const text = `${med.name} ${med.dose} ${med.route} ${med.time}`.trim();
        draw(page1, text, COORDS.medsStart.x, COORDS.medsStart.y - i * lh);
    });
    if (meds.length > MAX_LIST_ENTRIES) {
        const overflow = meds.length - MAX_LIST_ENTRIES;
        draw(page1, `+${overflow} more`, COORDS.medsStart.x, COORDS.medsStart.y - MAX_LIST_ENTRIES * lh);
    }

    const targetPage = page2;
    draw(targetPage, card.evacuation.priority, COORDS.evacPriority.x, COORDS.evacPriority.y);

    const o = card.other;
    const otherItems: string[] = [];
    if (o.combatPillPack) otherItems.push('[X] Combat Pill Pack');
    if (o.eyeShield.applied) otherItems.push(`[X] Eye Shield (${o.eyeShield.side || 'N/A'})`);
    if (o.splint) otherItems.push('[X] Splint');
    if (o.hypothermiaPrevention.applied) otherItems.push(`[X] Hypothermia: ${o.hypothermiaPrevention.type || 'Yes'}`);
    draw(targetPage, otherItems.join('  '), COORDS.other.x, COORDS.other.y);

    const fr = card.firstResponder;
    const frName = [fr.lastName, fr.firstName].filter(Boolean).join(', ');
    const frText = frName ? (fr.last4 ? `${frName} (${fr.last4})` : frName) : '';
    draw(targetPage, frText, COORDS.firstResponder.x, COORDS.firstResponder.y);

    const noteLines = wrapText(toWinAnsi(card.notes.trim(), font), font, fs, 250);
    noteLines.slice(0, NOTES_MAX_LINES).forEach((line, i) => {
        draw(targetPage, line, COORDS.notes.x, COORDS.notes.y - i * lh);
    });

    if (params.providerName) {
        draw(targetPage, params.providerName, COORDS.providerName.x, COORDS.providerName.y);
    }

    return pdfDoc.save();
}
