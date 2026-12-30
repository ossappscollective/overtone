import { closeBottomSheet, showBottomSheet } from '@nativescript-community/ui-bottomsheet/svelte5';

let shown: Promise<unknown> | undefined;

export const isPlayerOpen = () => shown !== undefined;

/** The full-screen Now playing sheet. A second call while it is open does nothing. */
export async function openPlayer(): Promise<void> {
    if (shown) {
        return;
    }
    shown = Promise.resolve();
    const view = (await import('./NowPlaying.svelte')).default;
    shown = showBottomSheet({ view, detents: ['large'], dismissOnDraggingDownSheet: true })
        .catch((error) => console.error('player sheet', error))
        .finally(() => (shown = undefined));
}

/** Closes the player and resolves once it is gone: a page pushed before that lands under the closing sheet. */
export async function closePlayer(): Promise<void> {
    const pending = shown;
    if (!pending) {
        return;
    }
    closeBottomSheet();
    await pending;
}
