import { navigate } from '@shared/utils/svelte/ui';
import type { Album, Artist, Entity, Playlist, Track } from '~/core/model/types';
import { playTracks } from '~/services/app';

/** A playlist or a mix a source owns opens its page. */
export async function openPlaylist(playlist: Playlist): Promise<void> {
    try {
        const PlaylistPage = (await import('../PlaylistPage.svelte')).default;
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
        navigate({ page: ArtistPage, props: { artist: entity as Artist } });
    } else if (entity.kind === 'album') {
        const AlbumPage = (await import('../AlbumPage.svelte')).default;
        navigate({ page: AlbumPage, props: { album: entity as Album } });
    } else {
        await openPlaylist(entity);
    }
}

/** A page that lists entities (Recently played, New arrivals, Liked songs, "Show all" of a rail). */
export async function openEntityList(title: string, load: () => Promise<Entity[]>, options: { markSync?: boolean } = {}): Promise<void> {
    const EntityListPage = (await import('./EntityListPage.svelte')).default;
    navigate({ page: EntityListPage, props: { title, load, markSync: options.markSync } });
}
