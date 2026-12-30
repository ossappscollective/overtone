import { type PlaylistLink, PlaylistLinkStore } from '~/core/library/playlistLink';
import { type ExportOptions, type ExportResult, type RemotePlaylistPort, type SyncDeps, exportPlaylist, importPlaylist, syncPlaylist, syncSummary } from '~/core/library/playlistLinkSync';
import type { Playlist, Track } from '~/core/model/types';
import { TidalApiError, TidalClient } from '~/sources/tidal/client';
import { MIX_REF_PREFIX } from '~/sources/tidal/mixes';
import { TidalSource } from '~/sources/tidal/TidalSource';
import { tidalAuth } from '../app';
import { nativeHttp } from '../http';
import { libraryPort } from './port';
import { playlists } from './stores';
import { tidalPlaylistsVersion } from './tidalSync';

const tidal = new TidalSource(new TidalClient(nativeHttp, tidalAuth));

export const playlistLinks = new PlaylistLinkStore(libraryPort);

const tidalPort: RemotePlaylistPort = {
    source: 'tidal',
    create: async (title, description) => {
        const created = await tidal.account.createPlaylist(title, description ?? '');
        return created.refs[0].id;
    },
    tracks: async (remoteId) => (await tidal.playlist(remoteId)).tracks,
    add: (remoteId, tracks) => tidal.account.addToPlaylist(remoteId, tracks, 'skip'),
    removeAt: (remoteId, index) => tidal.account.removeFromPlaylist(remoteId, index),
    move: (remoteId, from, to) => tidal.account.moveInPlaylist(remoteId, from, to),
    search: async (query) => (await tidal.search(query, { limit: 20 })).tracks,
    isMissing: (error) => error instanceof TidalApiError && error.status === 404
};

const deps: SyncDeps = { port: tidalPort, links: playlistLinks, playlists };

/** A link or a Tidal playlist changed: the Library list reloads (it watches this counter). */
function changed() {
    tidalPlaylistsVersion.update((version) => version + 1);
}

function requireTidal() {
    if (!tidalAuth.isLoggedIn) {
        throw new Error('Sign in to Tidal first');
    }
}

/** The Tidal playlist that mirrors a local one, when it was exported or imported with a link. */
export function tidalLinkOf(playlistId: string): Promise<PlaylistLink | undefined> {
    return playlistLinks.get(playlistId, 'tidal');
}

/** "Export to Tidal": creates the Tidal playlist or updates the linked one. Rejects when signed out or when Tidal fails. */
export async function exportToTidal(playlistId: string, options: ExportOptions = {}): Promise<ExportResult> {
    requireTidal();
    try {
        return await exportPlaylist(deps, playlistId, options);
    } finally {
        changed();
    }
}

/** "Sync now" on a linked playlist: pulls what Tidal gained, pushes what is new here. Resolves with the line for the toast. */
export async function syncWithTidal(playlistId: string, options: ExportOptions = {}): Promise<string> {
    requireTidal();
    try {
        return syncSummary(await syncPlaylist(deps, playlistId, options));
    } finally {
        changed();
    }
}

/** "Save to library as a local copy": a new playlist with the tracks the page shows. A Tidal playlist is linked for later "Sync now" (`link`); YouTube Music has no write client, so its copy is never linked. */
export async function saveSourcePlaylistLocally(playlist: Playlist, tracks: readonly Track[], options: { link: boolean }): Promise<{ playlistId: string; added: number }> {
    const [ref] = playlist.refs;
    if (!ref) {
        throw new Error('This playlist has no source');
    }
    const result = await importPlaylist(deps, { source: ref.source, remoteId: ref.id, title: playlist.title, description: playlist.description, owner: playlist.owner, tracks }, { link: options.link && ref.source === 'tidal' && !ref.id.startsWith(MIX_REF_PREFIX) });
    changed();
    return result;
}
