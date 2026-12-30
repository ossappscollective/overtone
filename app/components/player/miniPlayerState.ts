import { writable } from 'svelte/store';

/** Swipe down on the mini player hides it; the next track (or play) brings it back. */
export const miniPlayerHidden = writable(false);
