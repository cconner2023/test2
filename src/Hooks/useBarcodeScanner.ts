// hooks/useBarcodeScanner.ts
import { useState, useRef, useCallback, useEffect } from 'react';
import { BrowserMultiFormatReader, DecodeHintType, ResultMetadataType, type BarcodeFormat } from '@zxing/library';
import '../Utilities/zxingLatin1';

interface ScannerState {
    isScanning: boolean;
    error: string | null;
    result: string | null;
    resultBytes: Uint8Array | null;
}

interface BarcodeScannerOptions {
    /**
     * Sees every decoded frame first. Return true to consume it and keep the
     * camera running (multi-symbol series); false falls through to the normal
     * stop-and-report-result path.
     */
    onFrame?: (text: string, bytes: Uint8Array | null) => boolean;
    formats?: BarcodeFormat[];
    resolution?: { width: number; height: number };
    tryHarder?: boolean;
}

/** Manages camera access and continuous barcode scanning using ZXing, with auto-cleanup on unmount. */
export const useBarcodeScanner = (options?: BarcodeScannerOptions) => {
    const onFrameRef = useRef(options?.onFrame);
    onFrameRef.current = options?.onFrame;
    const formatsRef = useRef(options?.formats);
    formatsRef.current = options?.formats;
    const resolutionRef = useRef(options?.resolution);
    resolutionRef.current = options?.resolution;
    const tryHarderRef = useRef(options?.tryHarder);
    tryHarderRef.current = options?.tryHarder;
    const [state, setState] = useState<ScannerState>({
        isScanning: false,
        error: null,
        result: null,
        resultBytes: null,
    });

    const videoRef = useRef<HTMLVideoElement | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const readerRef = useRef<BrowserMultiFormatReader | null>(null);
    const scanningRef = useRef(false);

    // Cleanup camera stream
    const stopCamera = useCallback(() => {
        scanningRef.current = false;
        if (streamRef.current) {
            streamRef.current.getTracks().forEach(track => track.stop());
            streamRef.current = null;
        }
        if (readerRef.current) {
            readerRef.current.reset();
            readerRef.current = null;
        }
        if (videoRef.current) {
            videoRef.current.srcObject = null;
        }
    }, []);

    // Start camera and scanning
    const startScanning = useCallback(async (video: HTMLVideoElement) => {
        if (scanningRef.current) return;

        videoRef.current = video;
        setState(prev => ({ ...prev, isScanning: true, error: null, result: null }));
        scanningRef.current = true;

        try {
            // Request camera access - prefer back camera on mobile
            const size = resolutionRef.current ?? { width: 1280, height: 720 };
            const stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: { ideal: 'environment' },
                    width: { ideal: size.width },
                    height: { ideal: size.height },
                }
            });

            streamRef.current = stream;
            video.srcObject = stream;
            await video.play();

            // Use multi-format reader for barcode support including Data Matrix
            const hints = new Map<DecodeHintType, any>();
            if (formatsRef.current?.length) hints.set(DecodeHintType.POSSIBLE_FORMATS, formatsRef.current);
            if (tryHarderRef.current) hints.set(DecodeHintType.TRY_HARDER, true);
            const reader = new BrowserMultiFormatReader(hints);
            readerRef.current = reader;

            // Continuous decode from our managed stream (not decodeFromVideoDevice which creates its own)
            reader.decodeFromStream(
                stream,
                video,
                (result) => {
                    if (!scanningRef.current) return;

                    if (result) {
                        // Decoded binary payload (BYTE_SEGMENTS) — getRawBytes() is the
                        // symbol's codewords, not the data, so it never decrypts.
                        const segments = result.getResultMetadata()?.get(ResultMetadataType.BYTE_SEGMENTS) as Uint8Array[] | undefined;
                        let resultBytes: Uint8Array | null = null;
                        if (segments?.length) {
                            resultBytes = new Uint8Array(segments.reduce((n, s) => n + s.length, 0));
                            let offset = 0;
                            for (const seg of segments) { resultBytes.set(seg, offset); offset += seg.length; }
                        }
                        if (onFrameRef.current?.(result.getText(), resultBytes)) return;
                        setState(prev => ({
                            ...prev,
                            result: result.getText(),
                            resultBytes,
                            isScanning: false,
                        }));
                        stopCamera();
                    }
                    // Ignore decode errors during continuous scanning (expected when no barcode in view)
                }
            ).catch(err => {
                if (scanningRef.current) {
                    setState(prev => ({
                        ...prev,
                        error: err.message || 'Failed to start barcode scanner',
                        isScanning: false
                    }));
                    stopCamera();
                }
            });

        } catch (err: any) {
            let errorMessage = 'Camera access denied';
            if (err.name === 'NotAllowedError') {
                errorMessage = 'Camera permission denied. Please allow camera access.';
            } else if (err.name === 'NotFoundError') {
                errorMessage = 'No camera found on this device.';
            } else if (err.name === 'NotReadableError') {
                errorMessage = 'Camera is in use by another application.';
            } else if (err.message) {
                errorMessage = err.message;
            }

            setState(prev => ({ ...prev, error: errorMessage, isScanning: false }));
            stopCamera();
        }
    }, [stopCamera]);

    // Stop scanning
    const stopScanning = useCallback(() => {
        stopCamera();
        setState(prev => ({ ...prev, isScanning: false }));
    }, [stopCamera]);

    // Clear result
    const clearResult = useCallback(() => {
        setState(prev => ({ ...prev, result: null, resultBytes: null, error: null }));
    }, []);

    // Cleanup on unmount
    useEffect(() => {
        return () => {
            stopCamera();
        };
    }, [stopCamera]);

    return {
        isScanning: state.isScanning,
        error: state.error,
        result: state.result,
        resultBytes: state.resultBytes,
        startScanning,
        stopScanning,
        clearResult,
    };
};
