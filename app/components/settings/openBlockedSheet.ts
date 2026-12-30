import { showBottomSheet } from '@nativescript-community/ui-bottomsheet/svelte5';

/** The list of what is blocked, with a way to take each block back. */
export async function openBlockedSheet(): Promise<void> {
    const BlockedSheet = (await import('./BlockedSheet.svelte')).default;
    await showBottomSheet({ view: BlockedSheet, detents: [{ fraction: 0.7 }], dismissOnDraggingDownSheet: true });
}
