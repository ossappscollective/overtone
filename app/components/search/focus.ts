import { type EventData, View } from '@nativescript/core';
import { isAndroid } from '~/utils/platform';

const FOCUS_BEFORE_DESCENDANTS = 0x20000;

/** Android gives the search field the focus (and the keyboard) as soon as the tab shows: the page takes it first, the field only gets it from a tap. */
export function keepFocusOffField(event: EventData) {
    const native = isAndroid && event.object instanceof View ? event.object.nativeViewProtected : undefined;
    native?.setDescendantFocusability(FOCUS_BEFORE_DESCENDANTS);
    native?.setFocusableInTouchMode(true);
}

/**
 * The androidx `SearchView` is created with `setIconified(false)`, which queues a show-keyboard runnable and focuses its text field. `clearFocus` on it cancels that
 * runnable and hides the keyboard again: the field then only takes the focus from a tap.
 */
export function releaseSearchFocus(searchBar: View | undefined) {
    const native = isAndroid ? searchBar?.nativeViewProtected : undefined;
    native?.clearFocus();
}
