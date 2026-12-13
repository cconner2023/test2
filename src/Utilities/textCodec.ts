
import { deflateRaw, inflateRaw } from 'pako';
import { logError } from './ErrorHandler';
import { uint8ToBase64, base64ToUint8 } from '../lib/base64Utils';

export { uint8ToBase64, base64ToUint8 };


export function compressText(text: string): string {
    return '!' + uint8ToBase64(deflateRaw(new TextEncoder().encode(text)));
}

export function decompressText(encoded: string): string {
    if (!encoded.startsWith('!')) {
        logError('textCodec.decompress', new Error('Missing "!" prefix'));
        return '';
    }
    try {
        return new TextDecoder().decode(inflateRaw(base64ToUint8(encoded.substring(1))));
    } catch (e) {
        logError('textCodec.inflate', e);
        return '';
    }
}


export function bitmaskToIndices(bitmask: number): number[] {
    const indices: number[] = [];
    for (let i = 0; i < 32; i++) {
        if ((bitmask >> i) & 1) {
            indices.push(i);
        }
    }
    return indices;
}
