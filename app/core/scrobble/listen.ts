import { trackFingerprint } from '../match/normalize';
import type { SourceId, Track } from '../model/types';

/** ListenBrainz and Last.fm: a track shorter than this is never scrobbled. */
export const MIN_SCROBBLE_TRACK_MS = 30_000;
const MAX_THRESHOLD_MS = 240_000;
const CLIENT = 'musicplayer';

/** How long a track must have played to count: half of it, at most four minutes (four minutes when the length is unknown). */
export function scrobbleThresholdMs(durationMs: number): number {
    return durationMs > 0 ? Math.min(MAX_THRESHOLD_MS, durationMs / 2) : MAX_THRESHOLD_MS;
}

export function shouldScrobble(track: Track, listenedMs: number): boolean {
    if (track.durationMs > 0 && track.durationMs < MIN_SCROBBLE_TRACK_MS) {
        return false;
    }
    return listenedMs >= scrobbleThresholdMs(track.durationMs);
}

/** A listen as the outbox keeps it: what ListenBrainz needs, whichever source played. */
export interface Listen {
    /** De-dup key: the same track started in the same second. */
    key: string;
    /** Epoch seconds of the start. */
    listenedAt: number;
    trackName: string;
    artistName: string;
    releaseName?: string;
    durationMs: number;
    isrc?: string;
    recordingMbid?: string;
    artistMbids: string[];
    /** The source the track came from (the origin of a downloaded copy). */
    source: SourceId;
    sourceId: string;
}

export function listenOf(track: Track, startedAtMs: number): Listen {
    const lead = track.refs[0];
    const listenedAt = Math.floor(startedAtMs / 1000);
    return {
        key: `${listenedAt}:${trackFingerprint(track)}`,
        listenedAt,
        trackName: track.title,
        artistName: track.artists.map((artist) => artist.name).join(', '),
        releaseName: track.album?.title,
        durationMs: track.durationMs,
        isrc: track.isrc,
        recordingMbid: track.mbid,
        artistMbids: track.artists.flatMap((artist) => (artist.mbid ? [artist.mbid] : [])),
        source: lead?.origin ?? lead?.source ?? 'local',
        sourceId: lead?.id ?? ''
    };
}

export interface ListenPayload {
    listened_at?: number;
    track_metadata: {
        artist_name: string;
        track_name: string;
        release_name?: string;
        additional_info?: Record<string, unknown>;
    };
}

const SERVICE: Partial<Record<SourceId, { domain: string; url: (id: string) => string }>> = {
    tidal: { domain: 'tidal.com', url: (id) => `https://tidal.com/browse/track/${id}` },
    youtube: { domain: 'music.youtube.com', url: (id) => `https://music.youtube.com/watch?v=${id}` }
};

/** The `submit-listens` item. A "playing now" has no `listened_at`. */
export function toPayload(listen: Listen, options: { playingNow?: boolean } = {}): ListenPayload {
    const service = SERVICE[listen.source];
    const info: Record<string, unknown> = { media_player: CLIENT, submission_client: CLIENT };
    if (service) {
        info.music_service = service.domain;
        if (listen.sourceId) {
            info.origin_url = service.url(listen.sourceId);
        }
    }
    if (listen.durationMs > 0) {
        info.duration_ms = listen.durationMs;
    }
    if (listen.isrc) {
        info.isrc = listen.isrc;
    }
    if (listen.recordingMbid) {
        info.recording_mbid = listen.recordingMbid;
    }
    if (listen.artistMbids.length) {
        info.artist_mbids = listen.artistMbids;
    }
    const metadata: ListenPayload['track_metadata'] = { artist_name: listen.artistName, track_name: listen.trackName, additional_info: info };
    if (listen.releaseName) {
        metadata.release_name = listen.releaseName;
    }
    return options.playingNow ? { track_metadata: metadata } : { listened_at: listen.listenedAt, track_metadata: metadata };
}
