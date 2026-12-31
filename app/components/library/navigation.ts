import { navigate } from '@shared/utils/svelte/ui';
import type { Album, Artist, Entity, Playlist } from '~/core/model/types';
import { favourites } from '~/services/library';
import { recordViewed } from '~/services/library/viewHistory';
import { openTrackList } from '../home/openEntity';

export async function openPlaylist(playlistId: string): Promise<void> {
    const PlaylistPage = (await import('../PlaylistPage.svelte')).default;
    navigate({ page: PlaylistPage, props: { playlistId } });
}

/** A playlist a source owns (the Tidal account's): the page loads it from there. */
export async function openSourcePlaylist(playlist: Playlist): Promise<void> {
    const PlaylistPage = (await import('../PlaylistPage.svelte')).default;
    recordViewed(playlist);
    navigate({ page: PlaylistPage, props: { playlist } });
}

export async function openDownloads(): Promise<void> {
    try {
        const DownloadsPage = (await import('../DownloadsPage.svelte')).default;
        navigate({ page: DownloadsPage });
    } catch (error) {
        console.error('open downloads', error, error?.stack);
    }
}

export function openLikedSongs(): Promise<void> {
    return openTrackList('Liked songs', async () => (await favourites.list('track')).map((liked) => liked.entity), { markSync: true, icon: 'ph-fill-heart' });
}

export async function openLibraryEntity(entity: Entity): Promise<void> {
    if (entity.kind === 'artist') {
        const ArtistPage = (await import('../ArtistPage.svelte')).default;
        recordViewed(entity);
        navigate({ page: ArtistPage, props: { artist: entity as Artist } });
    } else if (entity.kind === 'album') {
        const AlbumPage = (await import('../AlbumPage.svelte')).default;
        recordViewed(entity);
        navigate({ page: AlbumPage, props: { album: entity as Album } });
    }
}
