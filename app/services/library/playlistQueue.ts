import { type AddQueueResult, splitQueue } from '~/core/library/queuePlaylist';
import type { Track } from '~/core/model/types';
import { playlists } from './stores';
import { addToTidalPlaylist, tidalPlaylistHolds } from './tidalSync';

/** The playlist to add to: one of the user's own (`local`, the id of `playlists.list()`) or one the Tidal account created (`tidal`, its uuid). */
export interface PlaylistTarget {
    kind: 'local' | 'tidal';
    id: string;
}

/**
 * "Add queue to playlist": puts every song of `queue` (the tracks of the queue items, in order) at the end of the playlist. A song queued twice, or already in the playlist, is added once or not at all; a Tidal playlist
 * only takes songs that have a Tidal copy. Resolves with the counts (see `addQueueMessage` for the toast) and rejects when the playlist cannot be written (Tidal unreachable, not the owner).
 */
export async function addQueueToPlaylist(queue: readonly Track[], target: PlaylistTarget): Promise<AddQueueResult> {
    const { songs, unavailable } = splitQueue(queue, target.kind);
    if (target.kind === 'local') {
        const { added, duplicates } = await playlists.add(target.id, songs);
        return { added: added.length, duplicates: duplicates.length, unavailable };
    }
    const held = new Set(await tidalPlaylistHolds(target.id, songs));
    const fresh = songs.filter((song) => !held.has(song));
    if (fresh.length) {
        await addToTidalPlaylist(target.id, fresh);
    }
    return { added: fresh.length, duplicates: held.size, unavailable };
}
