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
