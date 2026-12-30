import { describe, expect, it } from 'vitest';
import { track } from '../testkit';
import { resolveOnSource } from './playlistLinkMatch';

const catalog = (...tracks: ReturnType<typeof track>[]) => {
    const queries: string[] = [];
    return { queries, search: async (query: string) => (queries.push(query), tracks) };
};

describe('resolveOnSource', () => {
    it('keeps the Tidal ref a track already has, without searching', async () => {
        const mine = track('tidal', 'One', 'A');
        const { search, queries } = catalog();
        expect(await resolveOnSource(mine, 'tidal', search)).toMatchObject({ state: 'matched', remoteId: mine.refs[0].id, via: 'ref' });
        expect(queries).toEqual([]);
    });

    it('prefers the same ISRC whatever the title says', async () => {
        const local = track('youtube', 'Song (Official Video)', 'Artist', { isrc: 'GB-AAA-11-00001' });
        const other = track('tidal', 'Song', 'Artist', { isrc: 'GBAAA1100002' });
        const same = track('tidal', 'Song - Radio Edit', 'Artist', { isrc: 'GBAAA1100001', durationMs: 150_000 });
        const { search, queries } = catalog(other, same);
        expect(await resolveOnSource(local, 'tidal', search)).toMatchObject({ state: 'matched', remoteId: same.refs[0].id, via: 'isrc' });
        expect(queries).toEqual(['Song (Official Video) Artist']);
    });

    it('matches title and artist with a duration within 3 s', async () => {
        const local = track('local', 'Café del Mar (Remastered 2011)', 'The Artist', { durationMs: 200_000 });
        const near = track('tidal', 'Cafe del Mar', 'The Artist', { durationMs: 202_900 });
        expect(await resolveOnSource(local, 'tidal', catalog(near).search)).toMatchObject({ state: 'matched', remoteId: near.refs[0].id, via: 'fingerprint' });
        const far = track('tidal', 'Cafe del Mar', 'The Artist', { durationMs: 204_000 });
        expect(await resolveOnSource(local, 'tidal', catalog(far).search)).toEqual({ state: 'skipped', reason: 'not-on-source' });
    });

    it('ignores results of another source and unrelated songs', async () => {
        const local = track('local', 'Song', 'Artist');
        const { search } = catalog(track('youtube', 'Song', 'Artist'), track('tidal', 'Other', 'Artist'));
        expect(await resolveOnSource(local, 'tidal', search)).toEqual({ state: 'skipped', reason: 'not-on-source' });
    });

    it('is ambiguous when equally close editions have different ISRCs, not when they share one', async () => {
        const local = track('local', 'Song', 'Artist');
        const first = track('tidal', 'Song', 'Artist', { isrc: 'GBAAA1100001', durationMs: 200_300 });
        const second = track('tidal', 'Song', 'Artist', { isrc: 'GBAAA1100002', durationMs: 200_400 });
        expect(await resolveOnSource(local, 'tidal', catalog(first, second).search)).toEqual({ state: 'skipped', reason: 'ambiguous' });
        const compilation = track('tidal', 'Song', 'Artist', { isrc: 'GBAAA1100001', durationMs: 200_300 });
        expect(await resolveOnSource(local, 'tidal', catalog(first, compilation).search)).toMatchObject({ state: 'matched', remoteId: first.refs[0].id });
    });

    it('takes the closest duration when one edition is clearly closer', async () => {
        const local = track('local', 'Song', 'Artist', { durationMs: 200_000 });
        const closer = track('tidal', 'Song', 'Artist', { isrc: 'GBAAA1100001', durationMs: 200_100 });
        const further = track('tidal', 'Song', 'Artist', { isrc: 'GBAAA1100002', durationMs: 202_500 });
        expect(await resolveOnSource(local, 'tidal', catalog(further, closer).search)).toMatchObject({ state: 'matched', remoteId: closer.refs[0].id });
    });
});
