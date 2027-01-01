import type { View } from '@nativescript/core';
import { writable } from 'svelte/store';

/** Swipe down on the mini player hides it; the next track (or play) brings it back. */
export const miniPlayerHidden = writable(false);

/** iOS: the mini player is one view over the whole navigation. It rests above the tab bar while the tabs are shown, and above the home indicator on a pushed page. */
export const tabsShown = writable(true);

/** iOS: the glass capsule of the mini player, for the tab bar to draw its shadow under its own. */
export const miniPlayerView = writable<View | undefined>();
