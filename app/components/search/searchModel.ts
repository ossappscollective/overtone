import type { RecentSearch } from '~/core/library/RecentSearchStore';
import type { SourceId } from '~/core/model/types';
import type { SourceGenre } from '~/core/source';

export interface RecentRow {
    id: number;
    title: string;
    subtitle: string;
    /** `artist` is a circle on iOS and a cookie on Android, the others a rounded square. */
    shape: 'artist' | 'square' | 'query';
}

export function recentRowOf(entry: RecentSearch): RecentRow {
    if (entry.kind === 'query') {
        return { id: entry.id, title: entry.query, subtitle: 'Search', shape: 'query' };
    }
    const { entity } = entry;
    switch (entity.kind) {
        case 'artist':
            return { id: entry.id, title: entity.name, subtitle: 'Artist', shape: 'artist' };
        case 'album':
            return { id: entry.id, title: entity.title, subtitle: ['Album', entity.artists[0]?.name].filter(Boolean).join(' · '), shape: 'square' };
        case 'track':
            return { id: entry.id, title: entity.title, subtitle: ['Song', entity.artists[0]?.name].filter(Boolean).join(' · '), shape: 'square' };
        default:
            return { id: entry.id, title: entity.title, subtitle: ['Playlist', entity.owner].filter(Boolean).join(' · '), shape: 'square' };
    }
}

const SOURCE_NAME: Record<SourceId, string> = { tidal: 'Tidal', youtube: 'YouTube Music', local: 'Local' };

const joinNames = (sources: readonly SourceId[]) => sources.map((source) => SOURCE_NAME[source]).join(' and ');

export interface SearchNoticeState {
    enabled: readonly SourceId[];
    answered: readonly SourceId[];
    failed: readonly SourceId[];
    done: boolean;
    /** The search has been running longer than a source is expected to take. */
    slow: boolean;
    tidalSignedIn: boolean;
}

/** The one line of the Callout under the scope control: a slow source while the others are shown, or a source that failed. */
export function searchNotice(state: SearchNoticeState): { text: string; action: string } | undefined {
    const shown = state.answered.filter((source) => !state.failed.includes(source));
    if (state.done && state.failed.length) {
        const failed = joinNames(state.failed);
        const tail = shown.length ? ` Showing ${joinNames(shown)}.` : '';
        if (state.failed.includes('tidal') && !state.tidalSignedIn) {
            return { text: `Tidal needs you to sign in.${tail}`, action: 'Sign in to Tidal' };
        }
        return { text: `${failed} did not answer.${tail}`, action: 'Retry' };
    }
    const pending = state.enabled.filter((source) => !state.answered.includes(source) && !state.failed.includes(source));
    if (!state.done && state.slow && pending.length && shown.length) {
        return { text: `${joinNames(pending)} ${pending.length > 1 ? 'are' : 'is'} slow. Showing ${joinNames(shown)} first.`, action: 'Retry' };
    }
    return undefined;
}

export const STATIC_GENRES = ['Electronic', 'Indie', 'Hip-Hop', 'Jazz', 'Ambient', 'Classical', 'Pop', 'Rock', 'R&B', 'Metal', 'Folk', 'Soul'];

/** One flat deep colour per genre, white text on top of each reads at 4.5:1 or more. */
export const GENRE_COLORS = ['#1E2A78', '#1F4D33', '#6B2A3F', '#5A3A1E', '#4A2E7A', '#0F5B6B', '#7A3B1D', '#3C3C52'];

export function genreColor(name: string): string {
    let hash = 0;
    for (const char of name.toLowerCase()) {
        hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
    }
    return GENRE_COLORS[hash % GENRE_COLORS.length];
}

/** The genres a source lists, one name once (case ignored); a static list when no source has any. */
export function browseGenres(lists: readonly SourceGenre[][]): string[] {
    const seen = new Set<string>();
    const names: string[] = [];
    for (const genre of lists.flat()) {
        const key = genre.name.trim().toLowerCase();
        if (key && !seen.has(key)) {
            seen.add(key);
            names.push(genre.name.trim());
        }
    }
    return names.length ? names : STATIC_GENRES;
}
