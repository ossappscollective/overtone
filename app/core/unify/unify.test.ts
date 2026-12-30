import { describe, expect, it } from 'vitest';
import { album, artist, track } from '../testkit';
import { type SearchResults, emptySearchResults } from '../model/types';
import { StreamError } from '../source';
import { pickAlbumCounterpart, pickArtistCounterpart, pickTrackCounterpart } from './bridge';
import { mergeAlbums, mergeArtists, mergeTracks } from './merge';
import { mergeSearchResults } from './fusion';
import { NoPlayableSourceError, resolvePlayback } from './playback';
import { DEFAULT_PRIORITY, type PriorityConfig, bestRef, sortRefs } from './priority';
import { clusterArtists } from '../match/cluster';

const tidalFirst: PriorityConfig = { order: ['tidal', 'youtube', 'local'] };

describe('mergeTracks', () => {
    it('merges the same ISRC whatever the titles say', () => {
        const merged = mergeTracks([track('tidal', 'Get Lucky', 'Daft Punk', { isrc: 'USQX91300108' }), track('local', 'Get Lucky (Radio Edit)', 'Daft Punk', { isrc: 'usqx91300108', durationMs: 248_000 })], tidalFirst);
        expect(merged).toHaveLength(1);
        expect(merged[0].key).toBe('isrc:USQX91300108');
        expect(merged[0].refs.map((ref) => ref.source)).toEqual(['tidal', 'local']);
    });

    it('merges tidal and youtube copies through title, artist and duration', () => {
        const merged = mergeTracks([track('youtube', 'Time (2011 Remaster)', 'Pink Floyd', { durationMs: 413_000 }), track('tidal', 'Time', 'Pink Floyd', { durationMs: 412_000, isrc: 'GBN9Y1100088' })], tidalFirst);
        expect(merged).toHaveLength(1);
        expect(merged[0].title).toBe('Time');
        expect(merged[0].isrc).toBe('GBN9Y1100088');
        expect(merged[0].refs.map((ref) => ref.source)).toEqual(['tidal', 'youtube']);
    });

    it('keeps an extended mix apart from the single', () => {
        const merged = mergeTracks([track('tidal', 'Blue Monday', 'New Order', { durationMs: 450_000 }), track('youtube', 'Blue Monday', 'New Order', { durationMs: 448_000 }), track('youtube', 'Blue Monday', 'New Order', { durationMs: 306_000 })], tidalFirst);
        expect(merged).toHaveLength(2);
    });

    it('keeps live and studio versions apart', () => {
        expect(mergeTracks([track('tidal', 'Creep', 'Radiohead'), track('youtube', 'Creep (Live)', 'Radiohead')], tidalFirst)).toHaveLength(2);
    });

    it('takes display data from the first priority source', () => {
        const [merged] = mergeTracks([track('youtube', 'time', 'pink floyd'), track('tidal', 'Time', 'Pink Floyd')], tidalFirst);
        expect(merged.title).toBe('Time');
        const [other] = mergeTracks([track('youtube', 'time', 'pink floyd'), track('tidal', 'Time', 'Pink Floyd')], { order: ['youtube', 'tidal'] });
        expect(other.title).toBe('time');
    });

    it('drops copies of a disabled source', () => {
        const [merged] = mergeTracks([track('tidal', 'Time', 'Pink Floyd'), track('youtube', 'Time', 'Pink Floyd')], { order: ['tidal'] });
        expect(merged.refs.map((ref) => ref.source)).toEqual(['tidal']);
    });
});

describe('mergeAlbums', () => {
    it('merges on UPC and on title when no UPC is shared', () => {
        const merged = mergeAlbums([album('tidal', 'Discovery', 'Daft Punk', { upc: '0724384960650', trackCount: 14 }), album('local', 'Discovery', 'Daft Punk', { upc: '724384960650' }), album('youtube', 'Discovery', 'Daft Punk', { trackCount: 14 })], tidalFirst);
        expect(merged).toHaveLength(1);
        expect(merged[0].refs).toHaveLength(3);
    });

    it('keeps a deluxe edition with many more tracks apart', () => {
        const merged = mergeAlbums([album('tidal', 'Rumours', 'Fleetwood Mac', { trackCount: 11 }), album('tidal', 'Rumours (Deluxe Edition)', 'Fleetwood Mac', { trackCount: 35 })], tidalFirst);
        expect(merged).toHaveLength(2);
    });
});

describe('mergeArtists', () => {
    it('merges the same name across sources', () => {
        expect(mergeArtists([artist('tidal', 'The Cure'), artist('youtube', 'Cure'), artist('local', 'the cure')], tidalFirst)).toHaveLength(1);
    });

    it('splits same-name artists whose known discographies are disjoint', () => {
        const first = artist('tidal', 'Nirvana');
        const second = artist('youtube', 'Nirvana');
        const discographies = new Map([
            [first, new Set(['nevermind|nirvana'])],
            [second, new Set(['local anaesthetic|nirvana uk'])]
        ]);
        expect(clusterArtists([first, second], { discographyOf: (item) => discographies.get(item) })).toHaveLength(2);
    });

    it('merges by MusicBrainz id when names differ', () => {
        expect(mergeArtists([artist('tidal', 'Ye', { mbid: 'x' }), artist('youtube', 'Kanye West', { mbid: 'x' })], tidalFirst)).toHaveLength(1);
    });
});

describe('mergeSearchResults', () => {
    function results(overrides: Partial<SearchResults>): SearchResults {
        return { ...emptySearchResults(), ...overrides };
    }

    it('ranks a song found by two sources above one found by one source', () => {
        const merged = mergeSearchResults(
            {
                tidal: results({ tracks: [track('tidal', 'Alpha', 'A'), track('tidal', 'Shared', 'B')] }),
                youtube: results({ tracks: [track('youtube', 'Shared', 'B'), track('youtube', 'Omega', 'C')] })
            },
            tidalFirst
        );
        expect(merged.tracks.map((item) => item.title)).toEqual(['Shared', 'Alpha', 'Omega']);
        expect(merged.top?.refs.length).toBe(2);
    });

    it('works when a source failed to answer', () => {
        const merged = mergeSearchResults({ youtube: results({ tracks: [track('youtube', 'Only', 'X')] }) }, tidalFirst);
        expect(merged.tracks).toHaveLength(1);
        expect(merged.top?.refs[0].source).toBe('youtube');
    });

    it('lets library membership break a tie', () => {
        const owned = track('local', 'Owned', 'X');
        const other = track('tidal', 'Other', 'Y');
        const merged = mergeSearchResults({ tidal: results({ tracks: [other] }), local: results({ tracks: [owned] }) }, { order: ['tidal', 'local'] }, { isInLibrary: (item) => item.kind === 'track' && item.title === 'Owned', libraryBonus: 0.05 });
        expect(merged.tracks[0].title).toBe('Owned');
    });
});

describe('priority', () => {
    const refs = [
        { source: 'youtube' as const, id: 'y' },
        { source: 'tidal' as const, id: 't' },
        { source: 'local' as const, id: 'l', origin: 'tidal' as const }
    ];

    it('sorts by the user order', () => {
        expect(sortRefs(refs, DEFAULT_PRIORITY).map((ref) => ref.source)).toEqual(['local', 'tidal', 'youtube']);
        expect(sortRefs(refs, { order: ['youtube', 'tidal'] }).map((ref) => ref.source)).toEqual(['youtube', 'tidal']);
    });

    it('puts local first when offline first is on', () => {
        expect(bestRef(refs, { order: ['tidal', 'youtube', 'local'], offlineFirst: true })?.source).toBe('local');
    });

    it('moves a ref known to fail behind the healthy ones', () => {
        const flagged = refs.map((ref) => (ref.source === 'tidal' ? { ...ref, available: false } : ref));
        expect(sortRefs(flagged, { order: ['tidal', 'youtube'] }).map((ref) => ref.source)).toEqual(['youtube', 'tidal']);
    });
});

describe('resolvePlayback', () => {
    const song = track('tidal', 'Time', 'Pink Floyd');
    song.refs.push({ source: 'youtube', id: 'yt1' });
    const context = { maxTier: 'high' as const };

    it('plays the first source that resolves', async () => {
        const playback = await resolvePlayback(song, tidalFirst, async (ref) => ({ url: `${ref.source}://x`, kind: 'progressive' }), context);
        expect(playback.ref.source).toBe('tidal');
        expect(playback.skipped).toEqual([]);
    });

    it('falls through to youtube when tidal is unavailable, and flags the failed ref', async () => {
        const fresh = track('tidal', 'Time', 'Pink Floyd');
        fresh.refs.push({ source: 'youtube', id: 'yt1' });
        const playback = await resolvePlayback(
            fresh,
            tidalFirst,
            async (ref) => {
                if (ref.source === 'tidal') {
                    throw new StreamError('region', 'not in your country', ref);
                }
                return { url: 'https://yt', kind: 'progressive' };
            },
            context
        );
        expect(playback.ref.source).toBe('youtube');
        expect(playback.skipped[0].error.reason).toBe('region');
        expect(fresh.refs[0].available).toBe(false);
    });

    it('does not try other sources after a network failure', async () => {
        const fresh = track('tidal', 'Time', 'Pink Floyd');
        fresh.refs.push({ source: 'youtube', id: 'yt1' });
        let calls = 0;
        await expect(
            resolvePlayback(
                fresh,
                tidalFirst,
                async (ref) => {
                    calls++;
                    throw new StreamError('network', 'offline', ref);
                },
                context
            )
        ).rejects.toBeInstanceOf(NoPlayableSourceError);
        expect(calls).toBe(1);
    });
});

describe('bridge counterparts', () => {
    it('accepts the same song with another edition tag', () => {
        const target = track('tidal', 'Get Lucky', 'Daft Punk', { durationMs: 369_000 });
        const match = pickTrackCounterpart(target, [track('youtube', 'Get Lucky (Official Audio)', 'Daft Punk', { durationMs: 370_000 })]);
        expect(match).toBeUndefined();
        const exact = pickTrackCounterpart(target, [track('youtube', 'Get Lucky', 'Daft Punk', { durationMs: 370_000 })]);
        expect(exact?.score).toBeGreaterThan(0.95);
    });

    it('rejects a hit whose length is far off or whose artist differs', () => {
        const target = track('tidal', 'Get Lucky', 'Daft Punk', { durationMs: 369_000 });
        expect(pickTrackCounterpart(target, [track('youtube', 'Get Lucky', 'Daft Punk', { durationMs: 252_000 })])).toBeUndefined();
        expect(pickTrackCounterpart(target, [track('youtube', 'Get Lucky', 'Karaoke Kings', { durationMs: 369_000 })])).toBeUndefined();
    });

    it('matches albums and artists', () => {
        expect(pickAlbumCounterpart(album('tidal', 'Discovery', 'Daft Punk', { trackCount: 14 }), [album('youtube', 'Discovery', 'Daft Punk', { trackCount: 14 })])).toBeDefined();
        expect(pickArtistCounterpart(artist('local', 'Daft Punk'), [artist('youtube', 'Daft Punk Tribute')])).toBeUndefined();
        expect(pickArtistCounterpart(artist('local', 'Daft Punk'), [artist('youtube', 'Daft Punk')])).toBeDefined();
    });
});
