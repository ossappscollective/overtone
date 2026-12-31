import { Application, type EventData, View } from '@nativescript/core';
import { derived } from 'svelte/store';
import { playerState } from '~/services/app';
import { miniPlayerHidden } from '~/components/player/miniPlayerState';
import { isIOS } from '~/utils/platform';
import { windowInset } from '~/variables';

/** The capsule of the mini player (58) and the gap under it (8). */
const MINI_PLAYER_ROOM = 66;

/**
 * Android draws edge to edge: `windowInset` holds the system bars, and at the bottom also the keyboard.
 * On iOS it stays zero, UIKit already insets pages, tab bars and toolbars.
 * A pushed page has no navigation bar below: its list draws under the gesture area, and the mini player (when something plays) takes the bottom inset instead.
 */
export const pageBottom = derived([windowInset, playerState, miniPlayerHidden], ([inset, state, hidden]) => ({
    // iOS: the mini player floats over the page (one view over the navigation): the list scrolls under it and ends above it
    list: isIOS ? (state.track && !hidden ? MINI_PLAYER_ROOM : 0) : state.track ? 0 : inset.bottom,
    miniPlayer: state.track ? inset.bottom : 0
}));

/** The lists of a page with a hero draw edge to edge on iOS (AppScreen `hero`, under the home indicator too): their padding adds the safe area. */
export const heroListBottom = derived(pageBottom, (bottom) => bottom.list + (isIOS ? (Application.ios?.window?.safeAreaInsets.bottom ?? 0) : 0));

/** Lets a list scroll under the padding it was given, so the last row can come out from under the bars. */
export function drawUnderPadding(event: EventData) {
    if (__ANDROID__ && event.object instanceof View) {
        event.object.nativeViewProtected?.setClipToPadding(false);
    }
    hideKeyboardOnDrag(event);
}

/** iOS: the keyboard of a field above a list goes away when the list is dragged (there is no other way to hide it). */
export function hideKeyboardOnDrag(event: EventData) {
    if (!__IOS__ || !(event.object instanceof View)) {
        return;
    }
    const native = event.object.nativeViewProtected;
    if (native instanceof UIScrollView) {
        native.keyboardDismissMode = UIScrollViewKeyboardDismissMode.OnDrag;
    }
}
