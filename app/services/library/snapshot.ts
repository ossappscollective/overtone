import { SqlDownloadStore } from '~/core/download/DownloadStore';
import { type LibraryInput, buildAlbumItems, buildArtistItems, buildTrackItems } from '~/core/library/items';
import { albumKeyOfTrack } from '~/core/library/PlayHistoryStore';
import type { LibraryItem } from '~/core/library/query';
import { albumFingerprint, artistKey } from '~/core/match/normalize';
import type { Album, Artist, Track } from '~/core/model/types';
import { mapAlbum, mapArtist, mapTrack } from '~/sources/local/LocalSource';
import { localStore } from '../local/store';
import { currentPriority } from '../settings';
import { libraryPort } from './port';
import { favourites, playHistory } from './stores';

const downloadStore = new SqlDownloadStore(libraryPort);

async function trackInputs(): Promise<LibraryInput<Track>[]> {
    const [liked, rows, downloads] = await Promise.all([favourites.list('track'), localStore.tracks(), downloadStore.list()]);
    return [
        ...liked.map((item) => ({ entity: item.entity, addedAt: item.likedAt })),
        // a downloaded copy is also a `local_track` row (`dl:` id): it is the local ref of the download, not a file the user put on the device
        ...rows.map((row) => ({ entity: mapTrack(row), addedAt: row.addedAt, downloaded: row.id.startsWith('dl:') })),
        ...downloads.flatMap((record) =>
            record.status === 'done' && record.track
                ? [{ entity: { ...record.track, refs: [...record.track.refs, ...(record.localTrackId ? [{ source: 'local' as const, id: record.localTrackId, origin: record.source }] : [])] }, addedAt: record.updatedAt, downloaded: true }]
                : []
        )
    ];
}

/** Songs of the library: liked, scanned and downloaded copies merged by identity, with play counts. Feed it to `queryLibrary` / `countLibrary`. */
export async function loadTrackItems(): Promise<LibraryItem<Track>[]> {
    const [inputs, counts] = await Promise.all([trackInputs(), playHistory.playCounts()]);
    return buildTrackItems(inputs, currentPriority(), counts);
}

/** An album or artist is "downloaded" when a downloaded track belongs to it. */
export async function loadAlbumItems(): Promise<LibraryItem<Album>[]> {
    const [liked, groups, tracks, counts] = await Promise.all([favourites.list('album'), localStore.albums(), trackInputs(), playHistory.playCounts()]);
    const downloaded = new Set(tracks.filter((input) => input.downloaded).flatMap((input) => albumKeyOfTrack(input.entity) ?? []));
    const inputs: LibraryInput<Album>[] = [
        ...liked.map((item) => ({ entity: item.entity, addedAt: item.likedAt })),
        ...groups.map((group) => ({ entity: mapAlbum(group), addedAt: Math.max(0, ...group.tracks.map((row) => row.addedAt)) }))
    ].map((input) => ({ ...input, downloaded: downloaded.has(albumFingerprint(input.entity)) }));
    return buildAlbumItems(inputs, currentPriority(), counts);
}

export async function loadArtistItems(): Promise<LibraryItem<Artist>[]> {
    const [liked, summaries, tracks, counts] = await Promise.all([favourites.list('artist'), localStore.artists(), trackInputs(), playHistory.playCounts()]);
    const downloaded = new Set(tracks.filter((input) => input.downloaded).flatMap((input) => (input.entity.artists[0] ? [artistKey(input.entity.artists[0].name)] : [])));
    const inputs: LibraryInput<Artist>[] = [
        ...liked.map((item) => ({ entity: item.entity, addedAt: item.likedAt })),
        ...summaries.map((summary) => ({ entity: mapArtist(summary), addedAt: 0 }))
    ].map((input) => ({ ...input, downloaded: downloaded.has(artistKey(input.entity.name)) }));
    return buildArtistItems(inputs, currentPriority(), counts);
}
