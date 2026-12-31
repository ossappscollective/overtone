import { type HttpPort, isAbortError } from '../source';
import type { Track } from '../model/types';
import { parseLyricsFile } from './lyricsfile';
import type { LyricLine, LyricsProvider, ProviderOutcome } from './types';

function statusOf(error: unknown): number | undefined {
    return typeof error === 'object' && error !== null && 'status' in error && typeof error.status === 'number' ? error.status : undefined;
}

const nonBlank = (text: string | null | undefined) => (text && text.trim() ? text : undefined);

/** The part of `TidalClient` the lyrics need; the real client satisfies it. */
export interface TidalLyricsClient {
    countryCode: string;
    openApi<T>(path: string, query?: Record<string, string | number | undefined>, options?: { signal?: AbortSignal }): Promise<T>;
}

interface TidalLyricsJson {
    included?: { type: string; attributes?: { lrcText?: string | null; text?: string | null; technicalStatus?: string } }[];
}

/**
 * Port of TidalSwift `Session.trackLyrics`: `GET openapi.tidal.com/v2/tracks/{id}?include=lyrics&countryCode=..`, the lyrics resource is in `included` with `attributes.lrcText` (timed) and `attributes.text` (plain) and counts
 * only when `technicalStatus` is `OK`. A track without lyrics answers 200 with an empty `included`.
 */
export class TidalLyricsProvider implements LyricsProvider {
    readonly name = 'Tidal';

    constructor(private readonly client: TidalLyricsClient) {}

    async fetch(track: Track, signal?: AbortSignal): Promise<ProviderOutcome> {
        const ref = track.refs.find((candidate) => candidate.source === 'tidal');
        if (!ref) {
            return { status: 'notFound' };
        }
        try {
            const json = await this.client.openApi<TidalLyricsJson>(`tracks/${ref.id}`, { countryCode: this.client.countryCode, include: 'lyrics' }, { signal });
            const attributes = json.included?.find((resource) => resource.type === 'lyrics')?.attributes;
            const lrc = attributes?.technicalStatus === 'OK' ? nonBlank(attributes.lrcText) : undefined;
            const plain = attributes?.technicalStatus === 'OK' ? nonBlank(attributes.text) : undefined;
            return lrc || plain ? { status: 'found', lrc, plain } : { status: 'notFound' };
        } catch (error) {
            if (isAbortError(error)) {
                throw error;
            }
            return statusOf(error) === 404 ? { status: 'notFound' } : { status: 'failed' };
        }
    }
}

interface LrclibRecord {
    duration?: number;
    instrumental?: boolean;
    plainLyrics?: string | null;
    syncedLyrics?: string | null;
    lyricsfile?: string | null;
}

type LrclibResponse = { kind: 'ok'; json: unknown } | { kind: 'notFound' } | { kind: 'rateLimited'; afterMs: number } | { kind: 'failure'; status?: number };

export interface LrclibOptions {
    baseUrl?: string;
    /** LRCLIB asks for 200 to 500 ms between requests, and answers 503 to parallel ones. */
    gapMs?: number;
    sleep?: (milliseconds: number) => Promise<void>;
    now?: () => number;
}

const MIN_RETRY_MS = 200;
const MAX_RETRY_MS = 30_000;
const TRANSIENT_RETRY_MS = 500;

function recordLyrics(record: LrclibRecord): { lrc?: string; plain?: string; wordLines?: LyricLine[] } | undefined {
    if (record.instrumental) {
        return undefined;
    }
    const lrc = nonBlank(record.syncedLyrics);
    const plain = nonBlank(record.plainLyrics);
    const wordLines = record.lyricsfile ? parseLyricsFile(record.lyricsfile) : [];
    return lrc || plain ? { lrc, plain, ...(wordLines.some((line) => line.words) ? { wordLines } : {}) } : undefined;
}

function isRecord(value: unknown): value is LrclibRecord {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Closest duration among the records that have lyrics, synced ones first. */
export function bestLrclibMatch(records: readonly LrclibRecord[], durationSeconds: number): LrclibRecord | undefined {
    return records
        .filter((record) => recordLyrics(record))
        .sort((first, second) => Number(!!nonBlank(second.syncedLyrics)) - Number(!!nonBlank(first.syncedLyrics)) || Math.abs((first.duration ?? 0) - durationSeconds) - Math.abs((second.duration ?? 0) - durationSeconds))[0];
}

/**
 * Port of TidalSwift `Session.lrclibLyrics` (https://lrclib.net/api/get, then /api/search on a 404 and the closest duration). Requests run one at a time with a gap, a 429 waits for `Retry-After` (0.2 to 30 s) and
 * a transient failure (5xx, 408, no answer) is retried once.
 */
export class LrclibProvider implements LyricsProvider {
    readonly name = 'LRCLIB';
    private tail: Promise<unknown> = Promise.resolve();
    private lastEndedAt: number | undefined;

    constructor(
        private readonly http: HttpPort,
        private readonly options: LrclibOptions = {}
    ) {}

    async fetch(track: Track, signal?: AbortSignal): Promise<ProviderOutcome> {
        const artist = track.artists[0]?.name;
        if (!artist || !track.title.trim()) {
            return { status: 'notFound' };
        }
        const duration = Math.round(track.durationMs / 1000);
        const direct = await this.request('api/get', { track_name: track.title, artist_name: artist, album_name: track.album?.title ?? '', duration: String(duration) }, signal);
        if (direct.kind === 'ok') {
            const lyrics = isRecord(direct.json) ? recordLyrics(direct.json) : undefined;
            return !isRecord(direct.json) ? { status: 'failed' } : lyrics ? { status: 'found', ...lyrics } : { status: 'notFound' };
        }
        if (direct.kind !== 'notFound' || signal?.aborted) {
            return { status: 'failed' };
        }
        const search = await this.request('api/search', { track_name: track.title, artist_name: artist }, signal);
        if (search.kind === 'notFound') {
            return { status: 'notFound' };
        }
        if (search.kind !== 'ok' || !Array.isArray(search.json)) {
            return { status: 'failed' };
        }
        const match = bestLrclibMatch(search.json.filter(isRecord), duration);
        const lyrics = match && recordLyrics(match);
        return lyrics ? { status: 'found', ...lyrics } : { status: 'notFound' };
    }

    private request(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<LrclibResponse> {
        const run = this.tail.then(() => this.attempts(path, params, signal));
        this.tail = run.catch(() => undefined);
        return run;
    }

    private async attempts(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<LrclibResponse> {
        const { gapMs = 350, sleep = (milliseconds) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)), now = Date.now } = this.options;
        const wait = this.lastEndedAt === undefined ? 0 : this.lastEndedAt + gapMs - now();
        if (wait > 0) {
            await sleep(wait);
        }
        try {
            let response = await this.once(path, params, signal);
            const retryAfter = response.kind === 'rateLimited' ? response.afterMs : response.kind === 'failure' && (response.status === undefined || response.status === 408 || response.status >= 500) ? TRANSIENT_RETRY_MS : undefined;
            if (retryAfter !== undefined && !signal?.aborted) {
                await sleep(retryAfter);
                response = await this.once(path, params, signal);
            }
            return response;
        } finally {
            this.lastEndedAt = now();
        }
    }

    private async once(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<LrclibResponse> {
        const query = Object.entries(params)
            .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
            .join('&');
        try {
            const response = await this.http.request({
                url: `${this.options.baseUrl ?? 'https://lrclib.net'}/${path}?${query}`,
                headers: { Accept: 'application/json', 'Lrclib-Client': 'musicplayer' },
                signal,
                cache: { maxAgeSeconds: 3600 }
            });
            if (response.status === 200) {
                return { kind: 'ok', json: await response.json<unknown>().catch(() => undefined) };
            }
            if (response.status === 404) {
                return { kind: 'notFound' };
            }
            if (response.status === 429) {
                const seconds = Number(response.headers['retry-after'] ?? response.headers['Retry-After']);
                return { kind: 'rateLimited', afterMs: Math.min(Math.max(Number.isFinite(seconds) ? seconds * 1000 : 1000, MIN_RETRY_MS), MAX_RETRY_MS) };
            }
            return { kind: 'failure', status: response.status };
        } catch (error) {
            if (isAbortError(error)) {
                throw error;
            }
            return { kind: 'failure' };
        }
    }
}
