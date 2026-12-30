import { checkedText, maskedToken } from '../scrobble/view';

export function prefetchLabel(count: number): string {
    return count <= 0 ? 'Off' : count === 1 ? 'Next track' : `Next ${count} tracks`;
}

export const CACHE_SIZES_MB: readonly number[] = [64, 128, 256, 512, 1024, 2048];

export function cacheLabel(megabytes: number): string {
    return megabytes >= 1024 ? `${megabytes / 1024} GB` : `${megabytes} MB`;
}

/** "1 artist · 2 tracks": the row that opens the list of what is blocked. */
export function blockedSummary(entries: readonly { kind: string }[]): string {
    const artists = entries.filter((entry) => entry.kind === 'artist').length;
    const tracks = entries.length - artists;
    return [artists ? `${artists} ${artists === 1 ? 'artist' : 'artists'}` : '', tracks ? `${tracks} ${tracks === 1 ? 'track' : 'tracks'}` : ''].filter(Boolean).join(' · ') || 'Nothing blocked';
}

export const clientIdValue = (custom: boolean): string => (custom ? 'Custom' : 'Built-in');

/** The subtitle of the "Client secret" row: the masked secret and when Tidal last accepted it, or what the built-in one is. */
export function secretLine(custom: boolean, builtInSecret: boolean, lastFour: string, checkedAt: number | undefined, now: number): string {
    if (custom) {
        return `${maskedToken(lastFour)} · ${checkedText(checkedAt, now)}`;
    }
    return builtInSecret ? 'Built-in' : 'Not set: the code sign in is unavailable';
}
