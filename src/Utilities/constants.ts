/** Centralized timing and layout constants used across the app */

/** Scroll/animation delays for algorithm page transitions */
export const ALGORITHM_TIMING = {
    /** Trace line draw between cards (ms) */
    TRACE_DRAW: 420,
    /** Fraction of the draw at which the next card reveals */
    TRACE_REVEAL_AT: 0.7,
    /** Retract of later traces when an earlier answer changes (ms) */
    TRACE_RETRACT: 240,
    /** Releases the reveal hold if the trace never signals (ms) */
    TRACE_REVEAL_FALLBACK: 1200,
    /** Delay for initial algorithm load scroll (ms) */
    INITIAL_SCROLL_DELAY: 300,
    /** Max wait for `scrollend` before revealing held cards anyway (ms) */
    SCROLL_SETTLE_FALLBACK: 700,
} as const;

/** BaseDrawer animation timing */
export const DRAWER_TIMING = {
    /** Main transition duration (ms) — matches CSS transition-duration */
    TRANSITION: 300,
    /** Delay before triggering open state to allow initial frame render (ms) */
    OPEN_DELAY: 10,
    /** Delay after close animation before unmounting (ms) */
    CLOSE_UNMOUNT_DELAY: 50,
    UNMOUNT_HOLD: 650,
} as const;

/** Shared slide and scrim fade for the root left-nav and desktop drawers. */
export const DRAWER_SLIDE_TRANSITION = `transform ${DRAWER_TIMING.TRANSITION}ms cubic-bezier(0.32, 0.72, 0, 1)`;
export const DRAWER_FADE_TRANSITION = `opacity ${DRAWER_TIMING.TRANSITION}ms cubic-bezier(0.32, 0.72, 0, 1)`;

/** General UI feedback timing */
export const UI_TIMING = {
    FEEDBACK_DURATION: 2500,   // toast/modal auto-dismiss
    COPY_FEEDBACK: 2000,       // copy button reset
    DELETE_CONFIRM_TIMEOUT: 5000, // delete confirmation auto-reset
    SLIDE_ANIMATION: 300,      // slide transition duration
    SHEET_MORPH: 150,          // admin unified-sheet body crossfade (per half)
    AUTOFOCUS_DELAY: 100,      // input focus delays
    SAVE_ERROR_DURATION: 3000, // save error feedback display time
    AFTER_SAVE_DELAY: 800,     // delay before after-save callback
    OFFLINE_TOAST_DURATION: 3000, // offline notification display time
    NOTIFICATION_TOAST_DURATION: 4000, // message notification banner auto-dismiss
} as const;
