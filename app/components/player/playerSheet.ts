import { closeModal, showModal } from '@nativescript-community/svelte-native';
import { closeBottomSheet, showBottomSheet } from '@nativescript-community/ui-bottomsheet/svelte5';

let shown: Promise<unknown> | undefined;

export const isPlayerOpen = () => shown !== undefined;

/**
 * The full-screen Now playing. Android: a large bottom sheet. iOS: a modal page sheet, which slides up from the bottom and is dragged down to close; the sheet of the bottom sheet plugin
 * is laid out for a taller screen there (its content runs under the bottom edge).
 * A second call while it is open does nothing.
 */
export async function openPlayer(): Promise<void> {
    if (shown) {
        return;
    }
    shown = Promise.resolve();
    const view = (await import('./NowPlaying.svelte')).default;
    const opened = __IOS__ ? showModal({ page: view, animated: true, ios: { presentationStyle: UIModalPresentationStyle.PageSheet } }) : showBottomSheet({ view, detents: ['large'], dismissOnDraggingDownSheet: true });
    shown = opened.catch((error) => console.error('player sheet', error)).finally(() => (shown = undefined));
}

/** Closes the player and resolves once it is gone: a page pushed before that lands under the closing sheet. */
export async function closePlayer(): Promise<void> {
    const pending = shown;
    if (!pending) {
        return;
    }
    if (__IOS__) {
        closeModal(undefined);
    } else {
        closeBottomSheet();
    }
    await pending;
}
