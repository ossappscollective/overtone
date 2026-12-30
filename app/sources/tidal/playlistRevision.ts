import { NEVER_CACHE, type RequestOptions, type TidalClient } from './client';
import { getJson } from './http';

/** A playlist document carries no etag in its body; `lastUpdated` and the track count change with every edit, which is all a resync needs to know. */
export function playlistRevision(json: { lastUpdated?: string; numberOfTracks?: number }): string | undefined {
    return json.lastUpdated || json.numberOfTracks !== undefined ? `${json.lastUpdated ?? ''}|${json.numberOfTracks ?? ''}` : undefined;
}

export async function loadPlaylistRevision(client: TidalClient, uuid: string, options: RequestOptions = {}): Promise<string | undefined> {
    return playlistRevision(await getJson<{ lastUpdated?: string; numberOfTracks?: number }>(client, `playlists/${uuid}`, {}, { ...options, cache: NEVER_CACHE }));
}
