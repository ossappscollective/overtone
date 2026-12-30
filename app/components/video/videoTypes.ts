export type VideoState = 'idle' | 'loading' | 'buffering' | 'playing' | 'paused' | 'ended' | 'error';

export interface VideoLoadOptions {
    /** Defaults to true. */
    autoPlay?: boolean;
    startAtMs?: number;
}
