import { derived } from 'svelte/store';
import { pick } from '~/utils/platform';
import { windowInset } from '~/variables';

/** Height of the transparent bar over a hero (back and "..." buttons, 48 high): the content of the page starts below it. iOS: UIKit insets are zero here, the design puts the row at 60. */
export const heroBarHeight = derived(windowInset, (inset) => pick(60, inset.top + 12) + 48);

/** 0 over the hero, 1 once the content scrolled `fadeAt` dp under the bar: the bar fills and shows the title between `fadeAt - FADE` and `fadeAt`. */
export const FADE = 40;
export function barProgress(scrollOffset: number, fadeAt: number): number {
    return Math.min(1, Math.max(0, (scrollOffset - (fadeAt - FADE)) / FADE));
}

/**
 * Scroll offset (dp) of a list whose first row is the hero, for the bar. Android's RecyclerView estimates the offset from the rows in view, which drops to a few small rows
 * once the tall header is gone: past the header, report at least `heroHeight`. iOS has no `findFirstVisibleItemIndex` and its offset is exact.
 */
export function listOffset(event: { scrollOffset: number; object?: unknown }, heroHeight: number): number {
    const offset = Math.round(event.scrollOffset) || 0;
    const view = event.object;
    const first = typeof view === 'object' && view && 'findFirstVisibleItemIndex' in view && typeof view.findFirstVisibleItemIndex === 'function' ? Number(view.findFirstVisibleItemIndex()) : 0;
    return first > 0 ? Math.max(offset, heroHeight) : offset;
}

/** Where the cover of an album or playlist starts. On iOS the list already starts under the status bar (UIKit adds its inset), so the cover rises under the bar like in the design (112 from the top of the screen). */
export const heroCoverTop = derived(heroBarHeight, (bar) => pick(50, bar + 8));
