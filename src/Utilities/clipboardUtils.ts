import { emitCopied } from '../lib/copyFeedback';

function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function textToHtml(text: string): string {
    const lines = text.split('\n');
    const parts: string[] = [];
    let inList = false;

    for (const line of lines) {
        const bullet = line.match(/^\s+• (.+)/);
        if (bullet) {
            if (!inList) { parts.push('<ul>'); inList = true; }
            parts.push(`<li>${escapeHtml(bullet[1])}</li>`);
        } else {
            if (inList) { parts.push('</ul>'); inList = false; }
            parts.push(`<div>${line ? escapeHtml(line) : '<br>'}</div>`);
        }
    }
    if (inList) parts.push('</ul>');

    return parts.join('');
}

export function copyWithHtml(text: string, label?: string): void {
    const html = textToHtml(text);
    const confirm = () => emitCopied(label);

    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
        navigator.clipboard.write([
            new ClipboardItem({
                'text/plain': new Blob([text], { type: 'text/plain' }),
                'text/html': new Blob([html], { type: 'text/html' }),
            }),
        ]).then(confirm, () => {
            navigator.clipboard.writeText(text).then(confirm, () => {});
        });
    } else {
        navigator.clipboard.writeText(text).then(confirm, () => {});
    }
}

export async function copyText(text: string, label?: string): Promise<boolean> {
    try {
        await navigator.clipboard.writeText(text);
    } catch {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (!ok) return false;
    }
    emitCopied(label);
    return true;
}

async function toPng(blob: Blob): Promise<Blob> {
    if (blob.type === 'image/png') return blob;
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no 2d context');
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const png = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!png) throw new Error('png encode failed');
    return png;
}

export async function copyImage(blob: Blob, label = 'Image copied'): Promise<boolean> {
    if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) return false;
    try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': toPng(blob) })]);
    } catch {
        return false;
    }
    emitCopied(label);
    return true;
}
