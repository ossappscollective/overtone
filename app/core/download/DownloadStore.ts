import type { SqlPort, SqlRow } from '../db/sqlPort';
import type { SourceId, Track } from '../model/types';
import { MANUAL, parseReasons } from './reasons';

export type RemoteSource = Exclude<SourceId, 'local'>;
/** The `download` table only knows these; a cancelled download has no row. */
export type PersistedStatus = 'queued' | 'running' | 'done' | 'failed';

export interface DownloadRecord {
    source: RemoteSource;
    sourceId: string;
    path: string;
    codec?: string;
    tier?: string;
    bytes: number;
    bytesTotal: number;
    status: PersistedStatus;
    error?: string;
    tagsWritten: boolean;
    track?: Track;
    tempPath?: string;
    resumeJson?: string;
    attempts: number;
    localTrackId?: string;
    reasons: string[];
    /** The quality ceiling the file was made under: a file below it is only worth another go when the ceiling has risen since. */
    ceiling?: string;
    createdAt: number;
    updatedAt: number;
}

export interface CompletedDownload {
    path: string;
    codec?: string;
    tier?: string;
    bytes: number;
    tagsWritten: boolean;
    mtimeMs: number;
    ceiling?: string;
    bitrateKbps?: number;
    sampleRateHz?: number;
    bitDepth?: number;
}

export interface ProgressPatch {
    status?: PersistedStatus;
    error?: string | null;
    bytes?: number;
    bytesTotal?: number;
    tempPath?: string | null;
    resumeJson?: string | null;
    attempts?: number;
    codec?: string | null;
    tier?: string | null;
}

const PROGRESS_COLUMNS: Record<keyof ProgressPatch, string> = { status: 'status', error: 'error', bytes: 'bytes', bytesTotal: 'bytes_total', tempPath: 'temp_path', resumeJson: 'resume_json', attempts: 'attempts', codec: 'codec', tier: 'tier' };

export const downloadKey = (source: SourceId, sourceId: string) => `${source}:${sourceId}`;

/** `local_track` id of a downloaded copy. */
export const localIdOf = (source: RemoteSource, sourceId: string) => `dl:${source}:${sourceId}`;

function recordOf(row: SqlRow): DownloadRecord {
    const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined);
    let track: Track | undefined;
    try {
        track = typeof row.track_json === 'string' ? (JSON.parse(row.track_json) as Track) : undefined;
    } catch {
        track = undefined;
    }
    return {
        source: row.source as RemoteSource,
        sourceId: String(row.source_id),
        path: String(row.path),
        codec: text(row.codec),
        tier: text(row.tier),
        bytes: Number(row.bytes),
        bytesTotal: Number(row.bytes_total),
        status: row.status as PersistedStatus,
        error: text(row.error),
        tagsWritten: row.tags_written === 1,
        track,
        tempPath: text(row.temp_path),
        resumeJson: text(row.resume_json),
        attempts: Number(row.attempts),
        localTrackId: text(row.local_track_id),
        reasons: parseReasons(typeof row.reasons === 'string' ? row.reasons : undefined),
        ceiling: text(row.ceiling),
        createdAt: Number(row.created_at),
        updatedAt: Number(row.updated_at)
    };
}

/** The `download` table, and the `local_track` row a finished download adds so the copy plays as a `local` ref. */
export class SqlDownloadStore {
    constructor(
        private readonly port: SqlPort,
        private readonly now: () => number = Date.now
    ) {}

    async list(): Promise<DownloadRecord[]> {
        return (await this.port.all('SELECT * FROM download ORDER BY created_at, source_id')).map(recordOf);
    }

    async get(source: SourceId, sourceId: string): Promise<DownloadRecord | undefined> {
        const row = await this.port.get('SELECT * FROM download WHERE source = ? AND source_id = ?', [source, sourceId]);
        return row ? recordOf(row) : undefined;
    }

    /** A new or retried download: back to `queued` with its counters at zero. */
    async queue(source: RemoteSource, sourceId: string, track: Track, reasons: readonly string[] = [MANUAL]): Promise<void> {
        const now = this.now();
        await this.port.run(
            `INSERT INTO download (source, source_id, path, bytes, status, tags_written, created_at, updated_at, track_json, attempts, bytes_total, reasons)
            VALUES (?, ?, '', 0, 'queued', 0, ?, ?, ?, 0, 0, ?)
            ON CONFLICT (source, source_id) DO UPDATE SET status = 'queued', error = NULL, bytes = 0, bytes_total = 0, attempts = 0, tags_written = 0, track_json = excluded.track_json, reasons = excluded.reasons, updated_at = excluded.updated_at`,
            [source, sourceId, now, now, JSON.stringify(track), JSON.stringify(reasons)]
        );
    }

    async setReasons(source: SourceId, sourceId: string, reasons: readonly string[]): Promise<void> {
        await this.port.run('UPDATE download SET reasons = ?, updated_at = ? WHERE source = ? AND source_id = ?', [JSON.stringify(reasons), this.now(), source, sourceId]);
    }

    /** A key left out keeps its column, a key given as `null` clears it. */
    async setProgress(source: SourceId, sourceId: string, patch: ProgressPatch): Promise<void> {
        const sets = ['updated_at = ?'];
        const params: (string | number | null)[] = [this.now()];
        for (const key of Object.keys(PROGRESS_COLUMNS) as (keyof ProgressPatch)[]) {
            if (key in patch) {
                sets.push(`${PROGRESS_COLUMNS[key]} = ?`);
                params.push(patch[key] ?? null);
            }
        }
        await this.port.run(`UPDATE download SET ${sets.join(', ')} WHERE source = ? AND source_id = ?`, [...params, source, sourceId]);
    }

    /** Marks the download done and adds its `local_track` row in one transaction. */
    async complete(source: RemoteSource, sourceId: string, track: Track, done: CompletedDownload): Promise<string> {
        const now = this.now();
        return this.port.transaction(async (tx) => {
            const existing = await tx.get('SELECT id FROM local_track WHERE path = ?', [done.path]);
            const localId = existing ? String(existing.id) : localIdOf(source, sourceId);
            await tx.run(
                `INSERT INTO local_track (id, path, title, artist, album_artist, album, track_number, disc_number, year, duration_ms, isrc, codec, bitrate_kbps, sample_rate_hz, bit_depth, size_bytes, mtime_ms, origin_source, origin_id, added_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (id) DO UPDATE SET path = excluded.path, title = excluded.title, artist = excluded.artist, album_artist = excluded.album_artist, album = excluded.album, track_number = excluded.track_number,
                    disc_number = excluded.disc_number, year = excluded.year, duration_ms = excluded.duration_ms, isrc = excluded.isrc, codec = excluded.codec, bitrate_kbps = excluded.bitrate_kbps,
                    sample_rate_hz = excluded.sample_rate_hz, bit_depth = excluded.bit_depth, size_bytes = excluded.size_bytes, mtime_ms = excluded.mtime_ms, origin_source = excluded.origin_source, origin_id = excluded.origin_id`,
                [
                    localId,
                    done.path,
                    track.title,
                    track.artists.map((artist) => artist.name).join(', ') || 'Unknown artist',
                    null,
                    track.album?.title ?? null,
                    track.trackNumber ?? null,
                    track.discNumber ?? null,
                    null,
                    track.durationMs,
                    track.isrc ?? null,
                    done.codec ?? null,
                    done.bitrateKbps ?? null,
                    done.sampleRateHz ?? null,
                    done.bitDepth ?? null,
                    done.bytes,
                    done.mtimeMs,
                    source,
                    sourceId,
                    now
                ]
            );
            await tx.run(
                `UPDATE download SET status = 'done', path = ?, codec = ?, tier = ?, bytes = ?, bytes_total = ?, tags_written = ?, error = NULL, temp_path = NULL, resume_json = NULL, local_track_id = ?, ceiling = ?, updated_at = ? WHERE source = ? AND source_id = ?`,
                [done.path, done.codec ?? null, done.tier ?? null, done.bytes, done.bytes, done.tagsWritten ? 1 : 0, localId, done.ceiling ?? null, now, source, sourceId]
            );
            return localId;
        });
    }

    /** The file of a finished download now lives at `path`: both rows follow. */
    async relocate(source: RemoteSource, sourceId: string, path: string): Promise<void> {
        await this.port.transaction(async (tx) => {
            await tx.run('UPDATE local_track SET path = ? WHERE origin_source = ? AND origin_id = ?', [path, source, sourceId]);
            await tx.run('UPDATE download SET path = ?, updated_at = ? WHERE source = ? AND source_id = ?', [path, this.now(), source, sourceId]);
        });
    }

    /** Forgets the download and the `local_track` row of its copy. The file is the caller's. */
    async remove(source: SourceId, sourceId: string): Promise<void> {
        await this.port.transaction(async (tx) => {
            await tx.run('DELETE FROM local_track WHERE origin_source = ? AND origin_id = ?', [source, sourceId]);
            await tx.run('DELETE FROM download WHERE source = ? AND source_id = ?', [source, sourceId]);
        });
    }

    async totalBytes(): Promise<number> {
        const row = await this.port.get("SELECT COALESCE(SUM(bytes), 0) AS total FROM download WHERE status = 'done'");
        return Number(row?.total ?? 0);
    }
}
