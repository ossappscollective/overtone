import { writable } from 'svelte/store';

/** iOS: what the footer of the lyrics page shows and does. The footer is drawn by the player over the blur, the lyrics page sets it. */
export interface LyricsFooter {
    text: string;
    canShare: boolean;
    share: () => void;
    cycleSize: () => void;
}

export const lyricsFooterState = writable<LyricsFooter | undefined>(undefined);
