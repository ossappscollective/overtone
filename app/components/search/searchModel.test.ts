import { describe, expect, it } from 'vitest';
import type { RecentSearch } from '~/core/library/RecentSearchStore';
import { album, artist, track } from '~/core/testkit';
import { GENRE_COLORS, STATIC_GENRES, browseGenres, genreColor, recentRowOf, searchNotice } from './searchModel';

describe('recentRowOf', () => {
    it('describes a typed query, an artist, an album and a song', () => {
        const query: RecentSearch = { id: 1, kind: 'query', query: 'night fer', searchedAt: 0 };
        expect(recentRowOf(query)).toEqual({ id: 1, title: 'night fer', subtitle: 'Search', shape: 'query' });
        const entry = (entity: RecentSearch & { entity: unknown }) => entity;
        expect(recentRowOf(entry({ id: 2, kind: 'artist', query: 'Night Ferry', searchedAt: 0, entity: artist('tidal', 'Night Ferry') }) as RecentSearch)).toMatchObject({ title: 'Night Ferry', subtitle: 'Artist', shape: 'artist' });
        expect(recentRowOf(entry({ id: 3, kind: 'album', query: 'Harbour Lights', searchedAt: 0, entity: album('tidal', 'Harbour Lights', 'Night Ferry') }) as RecentSearch)).toMatchObject({ title: 'Harbour Lights', subtitle: 'Album · Night Ferry', shape: 'square' });
        expect(recentRowOf(entry({ id: 4, kind: 'track', query: 'Last Ferry Home', searchedAt: 0, entity: track('local', 'Last Ferry Home', 'Saffron Hill') }) as RecentSearch)).toMatchObject({ title: 'Last Ferry Home', subtitle: 'Song · Saffron Hill', shape: 'square' });
    });
});

describe('searchNotice', () => {
    const base = { enabled: ['tidal', 'youtube', 'local'] as const, answered: [] as ('tidal' | 'youtube' | 'local')[], failed: [] as ('tidal' | 'youtube' | 'local')[], done: false, slow: false, tidalSignedIn: true };

    it('says nothing while the sources are still within their time', () => {
        expect(searchNotice({ ...base, enabled: [...base.enabled], answered: ['tidal'] })).toBeUndefined();
    });

    it('names the source that is slow and the ones already shown', () => {
        expect(searchNotice({ ...base, enabled: [...base.enabled], answered: ['tidal', 'local'], slow: true })).toEqual({ text: 'YouTube Music is slow. Showing Tidal and Local first.', action: 'Retry' });
    });

    it('does not claim a slow source when nothing has answered yet', () => {
        expect(searchNotice({ ...base, enabled: [...base.enabled], slow: true })).toBeUndefined();
    });

    it('reports a failed source once the search is done', () => {
        expect(searchNotice({ ...base, enabled: [...base.enabled], answered: ['tidal', 'local'], failed: ['youtube'], done: true })).toEqual({ text: 'YouTube Music did not answer. Showing Tidal and Local.', action: 'Retry' });
    });

    it('asks a signed out user to sign in to Tidal instead of retrying', () => {
        expect(searchNotice({ ...base, enabled: [...base.enabled], answered: ['youtube', 'local'], failed: ['tidal'], done: true, tidalSignedIn: false })).toEqual({ text: 'Tidal needs you to sign in. Showing YouTube Music and Local.', action: 'Sign in to Tidal' });
    });

    it('says nothing when every source answered', () => {
        expect(searchNotice({ ...base, enabled: [...base.enabled], answered: ['tidal', 'youtube', 'local'], done: true })).toBeUndefined();
    });
});

describe('browseGenres', () => {
    it('uses the genres of the sources, deduplicated by name, before the static list', () => {
        expect(browseGenres([[{ name: 'Pop', path: 'Pop' }, { name: 'Hip-Hop', path: 'Hip_Hop' }], [{ name: 'pop', path: 'x' }, { name: 'Jazz', path: 'Jazz' }]])).toEqual(['Pop', 'Hip-Hop', 'Jazz']);
    });

    it('falls back to the static list when no source lists genres', () => {
        expect(browseGenres([[], []])).toEqual(STATIC_GENRES);
    });
});

describe('genreColor', () => {
    it('gives the same palette colour to the same genre', () => {
        expect(genreColor('Electronic')).toBe(genreColor('Electronic'));
        expect(GENRE_COLORS).toContain(genreColor('Indie'));
        expect(GENRE_COLORS).toContain(genreColor('A genre nobody listed'));
    });
});
