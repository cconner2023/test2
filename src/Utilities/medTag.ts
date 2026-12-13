
const REFILLS = '0rf';

export interface MedTag {
    label: string;
    qty: number | null;
    sig: string | null;
}

export function cleanSig(sig: string): string {
    return sig.replace(/[|;]/g, ',').replace(/\s+/g, ' ').trim();
}

export function parseMedTag(tag: string): MedTag {
    const parts = tag.split('|');
    if (parts.length === 1) return { label: tag.trim(), qty: null, sig: null };
    const label = parts[0].trim();
    const rawQty = parts[1].trim();
    const qty = rawQty ? Number.parseInt(rawQty, 10) : null;
    const sig = parts.length > 2 ? cleanSig(parts.slice(2).join(',')) || null : null;
    const qtyValid = qty == null || (Number.isFinite(qty) && qty > 0);
    if (!label || !qtyValid || (qty == null && sig == null)) return { label: tag.trim(), qty: null, sig: null };
    return { label, qty, sig };
}

export function composeMedTag(label: string, qty: number | null, sig?: string | null): string {
    const clean = label.trim();
    const n = qty != null && Number.isFinite(qty) && qty > 0 ? qty : null;
    const s = sig ? cleanSig(sig) : '';
    if (s) return `${clean} | ${n ?? ''} | ${s}`;
    if (n == null) return clean;
    return `${clean} | ${n}`;
}

export function medTagLabel(tag: string): string {
    return parseMedTag(tag).label;
}

export function medTagSig(tag: string): string | null {
    return parseMedTag(tag).sig;
}

export function formatMedNoteEntry(tag: string, override?: number | null): string {
    const { label, qty, sig } = parseMedTag(tag);
    const n = override ?? qty;
    const parts = [label];
    if (n != null && n > 0) parts.push(`#${n}`, REFILLS);
    if (sig) parts.push(`Sig: ${sig}`);
    return parts.join(', ');
}

export function parseMedNoteEntry(segment: string): string {
    let rest = segment.trim();
    let sig: string | null = null;
    const sigMatch = rest.match(/^(.*?),\s*sig:\s*(.*)$/i);
    if (sigMatch) {
        rest = sigMatch[1].trim();
        sig = sigMatch[2].trim() || null;
    }
    const m = rest.match(/^(.*?),\s*#\s*(\d+)\s*(?:,\s*\d+\s*rf)?$/i);
    if (m) return composeMedTag(m[1], Number.parseInt(m[2], 10), sig);
    if (sig) return composeMedTag(rest, null, sig);
    return segment.trim();
}

export function planTagDisplay(catKey: string, tag: string): string {
    if (catKey !== 'meds') return tag;
    const { label, qty, sig } = parseMedTag(tag);
    let out = qty != null ? `${label} x ${qty}` : label;
    if (sig) out += ` · ${sig}`;
    return out;
}

export function effectiveMedQty(tag: string, overrides?: Record<string, number>): number | null {
    const o = overrides?.[tag];
    if (o != null && Number.isFinite(o) && o > 0) return o;
    return parseMedTag(tag).qty;
}
