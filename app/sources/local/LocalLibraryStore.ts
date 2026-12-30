import type { SqlPort, SqlRow, SqlValue } from '~/core/db/sqlPort';
import { LocalIndex } from './LocalIndex';
import type { LocalAlbumGroup, LocalArtistDetail, LocalArtistSummary, LocalSearchHits, LocalSeed, LocalTrackRow, ScannedFile, StoredFingerprint } from './types';

const CHUNK = 200;
const COLUMNS =
    'id, path, title, artist, album_artist, album, track_number, disc_number, year, genre, duration_ms, isrc, mbid, codec, bitrate_kbps, sample_rate_hz, bit_depth, size_bytes, mtime_ms, artwork_path, added_at';

/** A deterministic id from the path (cyrb53), so a rescan finds the same track under the same id. */
export function trackIdOf(path: string): string {
    let first = 0xdeadbeef;
    let second = 0x41c6ce57;
    for (let index = 0; index < path.length; index++) {
        const code = path.charCodeAt(index);
        first = Math.imul(first ^ code, 2654435761);
        second = Math.imul(second ^ code, 1597334677);
    }
    first = Math.imul(first ^ (first >>> 16), 2246822507) ^ Math.imul(second ^ (second >>> 13), 3266489909);
    second = Math.imul(second ^ (second >>> 16), 2246822507) ^ Math.imul(first ^ (first >>> 13), 3266489909);
    return `l${(4294967296 * (2097151 & second) + (first >>> 0)).toString(16)}`;
}

const text = (value: SqlValue | undefined) => (typeof value === 'string' && value.trim() ? value : undefined);
const integer = (value: SqlValue | undefined) => (typeof value === 'number' ? value : undefined);

function toRow(row: SqlRow): LocalTrackRow {
    return {
        id: String(row.id),
        path: String(row.path),
        title: String(row.title),
        artist: String(row.artist),
        albumArtist: text(row.album_artist),
        album: text(row.album),
        trackNumber: integer(row.track_number),
        discNumber: integer(row.disc_number),
        year: integer(row.year),
        genre: text(row.genre),
        durationMs: Number(row.duration_ms),
        isrc: text(row.isrc),
        mbid: text(row.mbid),
        codec: text(row.codec),
        bitrateKbps: integer(row.bitrate_kbps),
        sampleRateHz: integer(row.sample_rate_hz),
        bitDepth: integer(row.bit_depth),
        sizeBytes: Number(row.size_bytes),
        mtimeMs: Number(row.mtime_ms),
        artworkPath: text(row.artwork_path),
        addedAt: Number(row.added_at)
    };
}

function fileNameWithoutExtension(path: string): string {
    const name = decodeURIComponent(path.split(/[/\\]/).pop() ?? path).replace(/\.[A-Za-z0-9]{2,5}$/, '');
    return name.trim() || path;
}

/** `local_track`: what the scanners found, and the queries the library browser and `LocalSource` need. Reads go through an in-memory index that a write throws away. */
export class LocalLibraryStore {
    private index: Promise<LocalIndex> | undefined;

    constructor(
        private readonly port: SqlPort,
        private readonly now: () => number = Date.now
    ) {}

    async upsertScan(files: readonly ScannedFile[]): Promise<{ added: number; updated: number }> {
        let added = 0;
        let updated = 0;
        for (let start = 0; start < files.length; start += CHUNK) {
            const chunk = files.slice(start, start + CHUNK);
            await this.port.transaction(async (tx) => {
                const known = new Set((await tx.all(`SELECT path FROM local_track WHERE path IN (${chunk.map(() => '?').join(',')})`, chunk.map((file) => file.path))).map((row) => String(row.path)));
                for (const file of chunk) {
                    known.has(file.path) ? updated++ : added++;
                    await tx.run(
                        `INSERT INTO local_track (id, path, title, artist, album_artist, album, track_number, disc_number, year, genre, duration_ms, codec, bitrate_kbps, sample_rate_hz, bit_depth, size_bytes, mtime_ms, artwork_path, added_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT (path) DO UPDATE SET title = excluded.title, artist = excluded.artist, album_artist = excluded.album_artist, album = excluded.album, track_number = excluded.track_number,
                            disc_number = excluded.disc_number, year = excluded.year, genre = excluded.genre, duration_ms = excluded.duration_ms, codec = excluded.codec, bitrate_kbps = excluded.bitrate_kbps,
                            sample_rate_hz = excluded.sample_rate_hz, bit_depth = excluded.bit_depth, size_bytes = excluded.size_bytes, mtime_ms = excluded.mtime_ms, artwork_path = COALESCE(excluded.artwork_path, artwork_path)`,
                        [
                            trackIdOf(file.path),
                            file.path,
                            file.title?.trim() || fileNameWithoutExtension(file.path),
                            file.artist?.trim() || 'Unknown Artist',
                            file.albumArtist?.trim() || null,
                            file.album?.trim() || null,
                            file.trackNumber ?? null,
                            file.discNumber ?? null,
                            file.year || null,
                            file.genre?.trim() || null,
                            Math.round(file.durationMs),
                            file.codec ?? null,
                            file.bitrateKbps ?? null,
                            file.sampleRateHz ?? null,
                            file.bitDepth ?? null,
                            file.sizeBytes,
                            file.mtimeMs,
                            file.artworkPath ?? null,
                            this.now()
                        ]
                    );
                }
            });
        }
        if (files.length) {
            this.index = undefined;
        }
        return { added, updated };
    }

    async fingerprints(prefix = ''): Promise<Map<string, StoredFingerprint>> {
        const rows = await this.port.all('SELECT path, mtime_ms, size_bytes, artwork_path FROM local_track WHERE substr(path, 1, ?) = ?', [prefix.length, prefix]);
        return new Map(rows.map((row) => [String(row.path), { mtimeMs: Number(row.mtime_ms), sizeBytes: Number(row.size_bytes), artworkPath: text(row.artwork_path) }]));
    }

    /** Deletes the rows under `prefix` (all of them by default) whose path a scan did not see again. Resolves with how many went. */
    async removeMissing(seen: ReadonlySet<string>, prefix = ''): Promise<number> {
        const known = await this.port.all('SELECT id, path FROM local_track WHERE substr(path, 1, ?) = ?', [prefix.length, prefix]);
        const gone = known.filter((row) => !seen.has(String(row.path))).map((row) => String(row.id));
        for (let start = 0; start < gone.length; start += CHUNK) {
            const chunk = gone.slice(start, start + CHUNK);
            await this.port.run(`DELETE FROM local_track WHERE id IN (${chunk.map(() => '?').join(',')})`, chunk);
        }
        if (gone.length) {
            this.index = undefined;
        }
        return gone.length;
    }

    async count(): Promise<number> {
        return (await this.load()).count;
    }

    /** A single indexed lookup: playback does not wait for the index. */
    async track(id: string): Promise<LocalTrackRow | null> {
        const row = await this.port.get(`SELECT ${COLUMNS} FROM local_track WHERE id = ?`, [id]);
        return row ? toRow(row) : null;
    }

    async tracks(): Promise<LocalTrackRow[]> {
        return (await this.load()).tracks();
    }

    async search(query: string, limit = 30): Promise<LocalSearchHits> {
        return (await this.load()).search(query, limit);
    }

    async albums(): Promise<LocalAlbumGroup[]> {
        return (await this.load()).albums();
    }

    async album(id: string): Promise<LocalAlbumGroup | null> {
        return (await this.load()).album(id);
    }

    async artists(): Promise<LocalArtistSummary[]> {
        return (await this.load()).artists();
    }

    async artist(id: string): Promise<LocalArtistDetail | null> {
        return (await this.load()).artist(id);
    }

    async albumOf(track: LocalTrackRow): Promise<LocalAlbumGroup | undefined> {
        return (await this.load()).albumOf(track);
    }

    async radio(seed: LocalSeed, limit = 50, random: () => number = Math.random): Promise<LocalTrackRow[]> {
        return (await this.load()).radio(seed, limit, random);
    }

    private load(): Promise<LocalIndex> {
        const pending = (async () => new LocalIndex((await this.port.all(`SELECT ${COLUMNS} FROM local_track`)).map(toRow)))();
        this.index ??= pending;
        pending.catch(() => {
            if (this.index === pending) {
                this.index = undefined;
            }
        });
        return this.index;
    }
}
