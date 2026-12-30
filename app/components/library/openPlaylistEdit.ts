import { showBottomSheet } from '@nativescript-community/ui-bottomsheet/svelte5';
import type { PlaylistDraft } from './playlistForm';

export interface PlaylistEditOptions {
    /** An edit starts from the playlist as it is; a new playlist from nothing. */
    initial?: PlaylistDraft;
    /** A new playlist can live on this device or on the signed-in Tidal account: offer the choice. */
    chooseDestination?: boolean;
}

export interface PlaylistEditResult extends PlaylistDraft {
    /** Only set when the sheet offered the choice. */
    onTidal: boolean;
}

/** The sheet of "New playlist" and "Edit playlist" (title and description, docs/design/SCREENS.md "Text input in Settings"). Resolves with the values, or undefined when it was cancelled. */
export async function openPlaylistEdit(options: PlaylistEditOptions = {}): Promise<PlaylistEditResult | undefined> {
    try {
        const view = (await import('./PlaylistEditSheet.svelte')).default;
        return await showBottomSheet<PlaylistEditResult | undefined>({ view, props: options, detents: [{ fraction: options.chooseDestination ? 0.7 : 0.6 }], dismissOnDraggingDownSheet: true });
    } catch (error) {
        console.error('playlist sheet failed', error);
        return undefined;
    }
}
