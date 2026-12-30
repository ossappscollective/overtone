import type { SqlPort } from '~/core/db/sqlPort';
import { SqlDownloadStore, localIdOf } from '~/core/download/DownloadStore';
import { coreTitle, normalizeIsrc } from '~/core/match/normalize';
import { SOURCE_IDS, type SourceId } from '~/core/model/types';
import type { LocalCopyPorts, LocalFile } from '~/core/player/localCopy';
import { mapTrack } from '~/sources/local/LocalSource';
import type { LocalTrackRow } from '~/sources/local/types';
import { downloadedCopyPlays } from '~/core/tidal/policy';
import { get } from 'svelte/store';
import { getDatabase } from '../db/database';
import { localStore } from '../local/store';
import { currentSettings } from '../settings';
import { alwaysPlayOfflineAtmos } from '../tidal/tidalSettings';

const lazyPort: SqlPort = {
    run: async (sql, params) => (await getDatabase()).run(sql, params),
    all: async (sql, params) => (await getDatabase()).all(sql, params),
    get: async (sql, params) => (await getDatabase()).get(sql, params),
    transaction: async (work) => (await getDatabase()).transaction(work),
    close: async () => undefined
};

const downloadStore = new SqlDownloadStore(lazyPort);
const titleKeys = new Map<string, string>();

function titleKeyOf(id: string, title: string): string {
    const memo = `${id}\u0000${title}`;
    let key = titleKeys.get(memo);
    if (key === undefined) {
        key = coreTitle(title);
        titleKeys.set(memo, key);
    }
    return key;
}

/** The source a `dl:<source>:<id>` row was downloaded from (`localIdOf`). */
function downloadOrigin(row: LocalTrackRow): SourceId | undefined {
    const [prefix, source] = row.id.split(':');
    return prefix === 'dl' ? SOURCE_IDS.find((candidate) => candidate === source) : undefined;
}

function fileOf(row: LocalTrackRow, origin?: SourceId): LocalFile {
    const downloadedFrom = origin ?? downloadOrigin(row);
    return { track: mapTrack(row), downloaded: downloadedFrom !== undefined, origin: downloadedFrom };
}

/** Finished downloads and scanned files, read straight from the database: the lookup runs right before each play. */
export const localCopyPorts: Omit<LocalCopyPorts, 'counterparts'> = {
    async download(ref) {
        if (ref.source === 'local') {
            return undefined;
        }
        const record = await downloadStore.get(ref.source, ref.id);
        if (record?.status !== 'done' || !downloadedCopyPlays(record.tier, get(alwaysPlayOfflineAtmos), currentSettings().streamContext.maxTier)) {
            return undefined;
        }
        const row = await localStore.track(record.localTrackId ?? localIdOf(ref.source, ref.id));
        return row ? fileOf(row, ref.source) : undefined;
    },

    /** Reads `local_track` itself, not the library index: a scan runs in a worker and the index of this thread would not know its files. */
    async library(track) {
        const title = coreTitle(track.title);
        const isrc = normalizeIsrc(track.isrc);
        const rows = await lazyPort.all('SELECT id, title, isrc, mbid FROM local_track');
        const ids = rows
            .filter((row) => titleKeyOf(String(row.id), String(row.title)) === title || (isrc !== undefined && normalizeIsrc(typeof row.isrc === 'string' ? row.isrc : undefined) === isrc) || (!!track.mbid && row.mbid === track.mbid))
            .map((row) => String(row.id));
        const files = await Promise.all(ids.map((id) => localStore.track(id)));
        return files.filter((row): row is LocalTrackRow => row !== null).map((row) => fileOf(row));
    }
};
