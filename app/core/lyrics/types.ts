import type { Track } from '../model/types';

/** A word of a line with the time it starts, its text keeping the space that follows it. */
export interface LyricWord {
    text: string;
    timeMs: number;
}

export interface LyricLine {
    text: string;
    /** Set on every line of a synced lyric, on none of a plain one. */
    timeMs?: number;
    /** Only when the provider timed each word. */
    words?: LyricWord[];
}

/** `synced` highlights the current line, `plain` scrolls, `none` shows a message. `failed` marks a `none` that is a network or server fault: worth a retry, unlike a genuine miss. */
export interface Lyrics {
    state: 'synced' | 'plain' | 'none';
    lines: LyricLine[];
    /** Name for the footer: `Tidal`, `LRCLIB`. */
    provider?: string;
    failed?: boolean;
}

export const NO_LYRICS: Lyrics = { state: 'none', lines: [] };

/** What a provider found: LRC text with timestamps and / or plain text. */
export type ProviderOutcome =
    | {
          status: 'found';
          lrc?: string;
          plain?: string;
          /** Lines with the time of each word, when the provider has them. */
          wordLines?: LyricLine[];
      }
    | { status: 'notFound' }
    | { status: 'failed' };

export interface LyricsProvider {
    readonly name: string;
    fetch(track: Track, signal?: AbortSignal): Promise<ProviderOutcome>;
}

export interface LyricsCache {
    get(key: string): Promise<Lyrics | undefined>;
    put(key: string, lyrics: Lyrics): Promise<void>;
}

/** The footer of the lyrics view: `Synced lyrics · Tidal`, `Not synced`, nothing without lyrics. */
export function lyricsFooter(lyrics: Lyrics): string | undefined {
    if (lyrics.state === 'none') {
        return undefined;
    }
    return lyrics.state === 'synced' ? `Synced lyrics${lyrics.provider ? ` · ${lyrics.provider}` : ''}` : 'Not synced';
}
