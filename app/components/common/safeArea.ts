import { type EventData, View } from '@nativescript/core';
import { derived } from 'svelte/store';
import { playerState } from '~/services/app';
import { windowInset } from '~/variables';

/**
 * Android draws edge to edge: `windowInset` holds the system bars, and at the bottom also the keyboard.
 * On iOS it stays zero, UIKit already insets pages, tab bars and toolbars.
 * A pushed page has no navigation bar below: its list draws under the gesture area, and the mini player (when something plays) takes the bottom inset instead.
 */
export const pageBottom = derived([windowInset, playerState], ([inset, state]) => ({
    list: state.track ? 0 : inset.bottom,
    miniPlayer: state.track ? inset.bottom : 0
}));

/** Lets a list scroll under the padding it was given, so the last row can come out from under the bars. */
export function drawUnderPadding(event: EventData) {
    if (__ANDROID__ && event.object instanceof View) {
        event.object.nativeViewProtected?.setClipToPadding(false);
    }
}
