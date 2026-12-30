import { showBottomSheet } from '@nativescript-community/ui-bottomsheet/svelte5';
import { navigate } from '@shared/utils/svelte/ui';
import type { ExportReport } from '~/core/library/playlistLinkSync';
import type { Entity, Track, Video } from '~/core/model/types';

/** The Add to playlist sheet (78 % of the screen) for one or several tracks. */
export async function openAddToPlaylist(tracks: Track[]): Promise<void> {
    const view = (await import('./AddToPlaylistSheet.svelte')).default;
    await showBottomSheet({ view, props: { tracks }, detents: [{ fraction: 0.78 }], dismissOnDraggingDownSheet: true });
}

/** The same sheet for a video: only the Tidal playlists of the user take it. */
export async function openAddVideoToPlaylist(video: Video): Promise<void> {
    const view = (await import('./AddToPlaylistSheet.svelte')).default;
    await showBottomSheet({ view, props: { tracks: [], video }, detents: [{ fraction: 0.78 }], dismissOnDraggingDownSheet: true });
}

/** The "Play from" sheet of one track. */
export async function openPlayFrom(track: Track): Promise<void> {
    const view = (await import('./PlayFromSheet.svelte')).default;
    await showBottomSheet({ view, props: { track }, detents: ['content'], dismissOnDraggingDownSheet: true });
}

/** The result of an export to Tidal: "N added, M skipped" and the songs that did not make it. */
export async function openExportResult(props: ExportReport): Promise<void> {
    const view = (await import('./ExportResultSheet.svelte')).default;
    await showBottomSheet({ view, props, detents: [{ fraction: 0.6 }], dismissOnDraggingDownSheet: true });
}

/** The credits page of a track or an album, pushed over the current page. */
export async function openCredits(entity: Entity): Promise<void> {
    const page = (await import('../detail/CreditsPage.svelte')).default;
    navigate({ page, props: { entity } });
}

/** The similar-songs sheet of a track: its mixes and the songs Tidal suggests. */
export async function openSimilar(track: Track): Promise<void> {
    const view = (await import('./SimilarSheet.svelte')).default;
    await showBottomSheet({ view, props: { track }, detents: [{ fraction: 0.85 }], dismissOnDraggingDownSheet: true });
}

/** The cover or the picture of an entity, full screen. */
export async function openImage(entity: Entity): Promise<void> {
    if (!entity.artwork) {
        return;
    }
    const page = (await import('../common/ImageViewer.svelte')).default;
    navigate({ page, props: { artwork: entity.artwork, title: entity.kind === 'artist' ? entity.name : entity.title } });
}
