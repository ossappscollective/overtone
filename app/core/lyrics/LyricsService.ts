import { trackFingerprint } from '../match/normalize';
import type { SqlPort } from '../db/sqlPort';
import type { Track } from '../model/types';
import { parseLrc, parsePlain } from './lrc';
import { type LyricLine, type Lyrics, type LyricsCache, type LyricsProvider, NO_LYRICS } from './types';

/** `lyrics_cache`: found lyrics only. A miss or a failure is not stored, so asking again asks the providers again. */
export class SqlLyricsCache implements LyricsCache {
    constructor(
        private readonly port: SqlPort,
        private readonly now: () => number = Date.now
    ) {}

    async get(key: string): Promise<Lyrics | undefined> {
        const row = await this.port.get('SELECT state, provider, lines_json FROM lyrics_cache WHERE track_key = ?', [key]);
        if (!row || (row.state !== 'synced' && row.state !== 'plain')) {
            return undefined;
        }
        try {
            const lines: unknown = JSON.parse(String(row.lines_json));
            return Array.isArray(lines) ? { state: row.state, lines: lines.filter((line): line is LyricLine => typeof line?.text === 'string'), provider: row.provider ? String(row.provider) : undefined } : undefined;
        } catch {
            return undefined;
        }
    }

    async put(key: string, lyrics: Lyrics): Promise<void> {
        if (lyrics.state === 'none') {
            return;
        }
        await this.port.run(
            `INSERT INTO lyrics_cache (track_key, state, provider, lines_json, fetched_at) VALUES (?, ?, ?, ?, ?)
            ON CONFLICT (track_key) DO UPDATE SET state = excluded.state, provider = excluded.provider, lines_json = excluded.lines_json, fetched_at = excluded.fetched_at`,
            [key, lyrics.state, lyrics.provider ?? null, JSON.stringify(lyrics.lines), this.now()]
        );
    }
}

/** The same song on Tidal and on YouTube shares its lyrics. */
export const lyricsKey = (track: Track) => trackFingerprint(track);

/**
 * Asks the providers in order (Tidal, then LRCLIB) and keeps the best answer, TidalSwift's `LyricsResolver.decide`: timed lyrics of the first provider that has them, else plain lyrics of the first that has them. A provider
 * that fails is skipped and the result says `failed` only when nothing was found and a provider could not answer.
 */
export class LyricsService {
    constructor(
        private readonly providers: readonly LyricsProvider[],
        private readonly cache?: LyricsCache,
        /** `words`: keep asking for lyrics with the time of each word, after a provider that only has line times. */
        private readonly options: { words?: boolean } = {}
    ) {}

    async get(track: Track, signal?: AbortSignal): Promise<Lyrics> {
        // lyrics found while looking for word times are kept apart: the ones found without it must not hide them
        const key = lyricsKey(track) + (this.options.words ? '|words' : '');
        const cached = await this.cache?.get(key).catch(() => undefined);
        if (cached) {
            return cached;
        }
        let plain: Lyrics | undefined;
        let lineTimed: Lyrics | undefined;
        let failed = false;
        for (const provider of this.providers) {
            const outcome = await provider.fetch(track, signal);
            if (outcome.status === 'failed') {
                failed = true;
            } else if (outcome.status === 'found') {
                if (this.options.words && outcome.wordLines?.length) {
                    return this.keep(key, { state: 'synced', lines: outcome.wordLines, provider: provider.name });
                }
                const lines = outcome.lrc ? parseLrc(outcome.lrc) : [];
                if (lines.length) {
                    if (!this.options.words) {
                        return this.keep(key, { state: 'synced', lines, provider: provider.name });
                    }
                    lineTimed ??= { state: 'synced', lines, provider: provider.name };
                    continue;
                }
                const plainLines = outcome.plain ? parsePlain(outcome.plain) : [];
                if (plainLines.length && !plain) {
                    plain = { state: 'plain', lines: plainLines, provider: provider.name };
                }
            }
        }
        const best = lineTimed ?? plain;
        return best ? this.keep(key, best) : failed ? { ...NO_LYRICS, failed: true } : NO_LYRICS;
    }

    private async keep(key: string, lyrics: Lyrics): Promise<Lyrics> {
        await this.cache?.put(key, lyrics).catch(() => undefined);
        return lyrics;
    }
}
