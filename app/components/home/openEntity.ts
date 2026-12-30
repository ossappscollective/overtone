import { navigate } from '@shared/utils/svelte/ui';
import type { Entity, Playlist, Track } from '~/core/model/types';
import { playTracks } from '~/services/app';
import { recordViewed, viewedEntities } from '~/services/library/viewHistory';

/** A playlist or a mix a source owns opens its page. */
export async function openPlaylist(playlist: Playlist): Promise<void> {
    try {
        const PlaylistPage = (await import('../PlaylistPage.svelte')).default;
        recordViewed(playlist);
        navigate({ page: PlaylistPage, props: { playlist } });
    } catch (error) {
        console.error('open playlist', playlist.title, error);
    }
}

/** A tap on an entity of a rail or a result: tracks play (inside `context` when given), artists and albums open their page, playlists open their page. */
export async function openEntity(entity: Entity, context: readonly Track[] = []): Promise<void> {
    if (entity.kind === 'track') {
        const index = context.indexOf(entity);
        await playTracks(index >= 0 ? context : [entity], Math.max(0, index));
    } else if (entity.kind === 'artist') {
        const ArtistPage = (await import('../ArtistPage.svelte')).default;
        recordViewed(entity);
        navigate({ page: ArtistPage, props: { artist: entity } });
    } else if (entity.kind === 'album') {
        const AlbumPage = (await import('../AlbumPage.svelte')).default;
        recordViewed(entity);
        navigate({ page: AlbumPage, props: { album: entity } });
    } else {
        await openPlaylist(entity);
    }
}

/** A page that lists albums or artists ("Jump back in", "Show all" of a rail). */
export async function openEntityList(title: string, load: () => Promise<Entity[]>): Promise<void> {
    const EntityListPage = (await import('./EntityListPage.svelte')).default;
    navigate({ page: EntityListPage, props: { title, load } });
}

/** A page of songs with the hero of a playlist (Recently played, Liked songs, a mix, "Show all" songs). `icon` swaps the collage for a gradient tile. */
export async function openTrackList(title: string, load: () => Promise<Track[]>, options: { markSync?: boolean; icon?: string } = {}): Promise<void> {
    const TrackListPage = (await import('./TrackListPage.svelte')).default;
    navigate({ page: TrackListPage, props: { title, load, markSync: options.markSync, icon: options.icon } });
}

/** The artist, album and playlist pages opened lately, newest first (`openEntity` and `openPlaylist` record them). */
export async function openViewHistory(): Promise<void> {
    await openEntityList('Recently opened', async () => viewedEntities());
}
