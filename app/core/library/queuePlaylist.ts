import type { Track } from '../model/types';
import { IdentityIndex, identityOf } from './identity';

export interface AddQueueResult {
    added: number;
    /** Songs the playlist already holds. */
    duplicates: number;
    /** Songs a Tidal playlist cannot take: no Tidal copy. */
    unavailable: number;
}

/** The songs of a queue to add to a playlist: a song queued twice counts once, and a Tidal playlist only takes the songs that have a Tidal copy. */
export function splitQueue(queue: readonly Track[], target: 'local' | 'tidal'): { songs: Track[]; unavailable: number } {
    const index = new IdentityIndex<number>();
    const unique = queue.filter((track, position) => {
        if (index.find(identityOf(track), track.refs).length) {
            return false;
        }
        index.add(position, identityOf(track), track.refs);
        return true;
    });
    const songs = target === 'tidal' ? unique.filter((track) => track.refs.some((ref) => ref.source === 'tidal')) : unique;
    return { songs, unavailable: unique.length - songs.length };
}

const songs = (count: number) => `${count} ${count === 1 ? 'song' : 'songs'}`;

/** The toast after "Add queue to playlist". */
export function addQueueMessage({ added, duplicates, unavailable }: AddQueueResult, playlistName: string): string {
    if (!added) {
        return unavailable && !duplicates ? 'None of these songs are on Tidal' : duplicates ? `Already in ${playlistName}` : 'The queue is empty';
    }
    return [`Added ${songs(added)} to ${playlistName}`, duplicates ? `${duplicates} already there` : '', unavailable ? `${unavailable} not on Tidal` : ''].filter(Boolean).join(' · ');
}
