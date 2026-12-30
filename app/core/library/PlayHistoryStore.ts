import type { SqlPort, SqlRow } from '../db/sqlPort';
import { albumFingerprint, artistKey, trackFingerprint } from '../match/normalize';
import type { Album, Artist, Track } from '../model/types';
import { parseTrack } from './entity';
import { identityKey, identityOf } from './identity';

/** A listen counts from this long (Last.fm's rule), or from half the track when it is shorter than a minute. Shorter listens are not recorded at all. */
export const MIN_COUNTED_LISTEN_MS = 30_000;

export interface RecentTrack {
    track: Track;
    playedAt: number;
}

export interface RecentAlbum {
    album: Album;
    playedAt: number;
}

export interface RecentArtist {
    artist: Artist;
    playedAt: number;
}

/** How often each thing was played, keyed by `trackFingerprint`, `albumFingerprint` and `artistKey`: the same song counts once across sources. */
export interface PlayCounts {
    tracks: ReadonlyMap<string, number>;
    albums: ReadonlyMap<string, number>;
    artists: ReadonlyMap<string, number>;
}

export function albumOfTrack(track: Track): Album | undefined {
    return track.album ? { kind: 'album', title: track.album.title, artists: track.artists, upc: track.album.upc, refs: track.album.refs, artwork: track.artwork } : undefined;
}

export function artistOfTrack(track: Track): Artist | undefined {
    const lead = track.artists[0];
    return lead ? { kind: 'artist', name: lead.name, mbid: lead.mbid, refs: lead.refs } : undefined;
}

export function albumKeyOfTrack(track: Track): string | undefined {
    return track.album ? albumFingerprint({ title: track.album.title, artists: track.artists }) : undefined;
}

/** `play_history`: one row per counted listen, with the track snapshot so recents work offline and without the source. */
export class PlayHistoryStore {
    constructor(
        private readonly port: SqlPort,
        private readonly now: () => number = Date.now
    ) {}

    /** Resolves false when the listen was too short to count. */
    async record(track: Track, listenedMs: number, at: number = this.now()): Promise<boolean> {
        const lead = track.refs[0];
        if (!lead || listenedMs < Math.min(MIN_COUNTED_LISTEN_MS, track.durationMs > 0 ? track.durationMs / 2 : MIN_COUNTED_LISTEN_MS)) {
            return false;
        }
        const primary = track.artists[0];
        await this.port.run(
            `INSERT INTO play_history (played_at, source, source_id, unified_key, title, artist, listened_ms, track_json, fp, album_key, artist_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [at, lead.source, lead.id, identityKey(identityOf(track)), track.title, track.artists.map((artist) => artist.name).join(', '), Math.round(listenedMs), JSON.stringify(track), trackFingerprint(track), albumKeyOfTrack(track) ?? null, primary ? artistKey(primary.name) : null]
        );
        return true;
    }

    private recents(column: 'fp' | 'album_key' | 'artist_key', limit: number): Promise<SqlRow[]> {
        return this.port.all(
            `SELECT track_json, played_at FROM play_history WHERE id IN (SELECT MAX(id) FROM play_history WHERE ${column} IS NOT NULL AND track_json IS NOT NULL GROUP BY ${column}) ORDER BY played_at DESC, id DESC LIMIT ?`,
            [limit]
        );
    }

    async recentTracks(limit = 20): Promise<RecentTrack[]> {
        return (await this.recents('fp', limit)).flatMap((row) => {
            const track = parseTrack(String(row.track_json));
            return track ? [{ track, playedAt: Number(row.played_at) }] : [];
        });
    }

    async recentAlbums(limit = 12): Promise<RecentAlbum[]> {
        return (await this.recents('album_key', limit)).flatMap((row) => {
            const album = this.albumOf(row);
            return album ? [{ album, playedAt: Number(row.played_at) }] : [];
        });
    }

    async recentArtists(limit = 12): Promise<RecentArtist[]> {
        return (await this.recents('artist_key', limit)).flatMap((row) => {
            const track = parseTrack(String(row.track_json));
            const artist = track && artistOfTrack(track);
            return artist ? [{ artist, playedAt: Number(row.played_at) }] : [];
        });
    }

    private albumOf(row: SqlRow): Album | undefined {
        const track = parseTrack(String(row.track_json));
        return track && albumOfTrack(track);
    }

    async playCounts(): Promise<PlayCounts> {
        const [tracks, albums, artists] = await Promise.all(
            (['fp', 'album_key', 'artist_key'] as const).map(async (column) => {
                const rows = await this.port.all(`SELECT ${column} AS key, COUNT(*) AS plays FROM play_history WHERE ${column} IS NOT NULL GROUP BY ${column}`);
                return new Map(rows.map((row) => [String(row.key), Number(row.plays)] as const));
            })
        );
        return { tracks, albums, artists };
    }

    async clear(): Promise<void> {
        await this.port.run('DELETE FROM play_history');
    }
}
