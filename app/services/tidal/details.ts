import type { Entity, Playlist, Track } from '~/core/model/types';
import { type Credit, albumCredits, trackCredits } from '~/sources/tidal/credits';
import { artistMixCard, similarTracks, trackMixes } from '~/sources/tidal/similarTracks';
import { tidalClient } from '../app';

const tidalIdOf = (entity: Entity) => entity.refs.find((ref) => ref.source === 'tidal')?.id;

/** The credits Tidal lists for a track or an album; empty for an entity Tidal does not know. */
export async function loadCredits(entity: Entity, signal?: AbortSignal): Promise<Credit[]> {
    const id = tidalIdOf(entity);
    if (!id || (entity.kind !== 'track' && entity.kind !== 'album')) {
        return [];
    }
    return entity.kind === 'track' ? trackCredits(tidalClient, id, signal) : albumCredits(tidalClient, id, signal);
}

/** The Track mix / Artist mix cards of a track and the songs Tidal suggests next to it. */
export async function loadSimilar(track: Track, signal?: AbortSignal): Promise<{ mixes: Playlist[]; tracks: Track[] }> {
    const id = tidalIdOf(track);
    if (!id) {
        return { mixes: [], tracks: [] };
    }
    const [mixes, tracks] = await Promise.all([trackMixes(tidalClient, id, signal).catch(() => []), similarTracks(tidalClient, id, signal)]);
    return { mixes, tracks };
}

/** The "Artist mix" of an artist as a playlist the playlist page opens. */
export async function loadArtistMix(entity: Entity): Promise<Playlist | undefined> {
    const id = tidalIdOf(entity);
    return id && entity.kind === 'artist' ? artistMixCard(tidalClient, id, entity.name) : undefined;
}
