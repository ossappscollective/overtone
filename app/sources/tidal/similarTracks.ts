import type { Playlist, Track } from '~/core/model/types';
import { NEVER_CACHE, type Page, TidalApiError, type TidalClient } from './client';
import { getJson } from './http';
import { mapTrack, type TidalTrackJson } from './mappers';
import { MIX_REF_PREFIX } from './mixes';

async function mixId(client: TidalClient, path: string, signal?: AbortSignal): Promise<string | undefined> {
    try {
        return (await getJson<{ id?: string }>(client, path, {}, { signal })).id || undefined;
    } catch (error) {
        if (error instanceof TidalApiError && error.status === 404) {
            return undefined;
        }
        throw error;
    }
}

/** `tracks/{id}/mix`: the id of the mix Tidal builds around a track. */
export const trackMix = (client: TidalClient, trackId: string, signal?: AbortSignal) => mixId(client, `tracks/${trackId}/mix`, signal);

/** `artists/{id}/mix`: the id of the mix Tidal builds around an artist. */
export const artistMix = (client: TidalClient, artistId: string, signal?: AbortSignal) => mixId(client, `artists/${artistId}/mix`, signal);

/** Tidal has no `tracks/{id}/similar` (404 on every variant, see TidalSwift `trackSimilar`): the suggestions are the radio of the track. */
export async function similarTracks(client: TidalClient, trackId: string, signal?: AbortSignal): Promise<Track[]> {
    const page = await getJson<Page<TidalTrackJson>>(client, `tracks/${trackId}/radio`, { limit: 100 }, { signal, cache: NEVER_CACHE });
    return page.items.map(mapTrack);
}

const mixCard = (title: string, description: string, id: string): Playlist => ({ kind: 'playlist', title, description, refs: [{ source: 'tidal', id: `${MIX_REF_PREFIX}${id}` }] });

/** The "Artist mix" card of an artist, undefined when Tidal has no mix for them. */
export async function artistMixCard(client: TidalClient, artistId: string, artistName: string, signal?: AbortSignal): Promise<Playlist | undefined> {
    const id = await artistMix(client, artistId, signal);
    return id ? mixCard('Artist mix', artistName, id) : undefined;
}

/** The "Track mix" and "Artist mix" cards of a track (TidalSwift `trackMixesRadio`), as mix playlists the playlist page opens. A card whose mix Tidal does not have is left out. */
export async function trackMixes(client: TidalClient, trackId: string, signal?: AbortSignal): Promise<Playlist[]> {
    const track = await getJson<TidalTrackJson>(client, `tracks/${trackId}`, {}, { signal });
    const artist = track.artists?.[0];
    const [forTrack, forArtist] = await Promise.all([trackMix(client, trackId, signal), artist ? artistMixCard(client, String(artist.id), artist.name, signal) : undefined]);
    return [...(forTrack ? [mixCard('Track mix', track.title, forTrack)] : []), ...(forArtist ? [forArtist] : [])];
}
