import { describe, expect, it } from 'vitest';
import { emptySearchResults, type Entity, type SourceId, type Track } from '../model/types';
import type { Source } from '../source';
import { album, artist, track } from '../testkit';
import { MusicHub, memoryLinkStore, type HubSettings, type RadioReport } from './MusicHub';

function fakeSource(id: SourceId, overrides: Partial<Source> = {}): Source {
    return {
        id,
        capabilities: { search: true, home: false, similarArtists: true, radio: true, lyrics: false, download: false, account: false },
        search: async () => emptySearchResults(),
        home: async () => [],
        artist: async () => {
            throw new Error('no artist');
        },
        album: async () => {
            throw new Error('no album');
        },
        playlist: async () => {
            throw new Error('no playlist');
        },
        radio: async () => [],
        resolveStream: async () => ({ url: `${id}://stream`, kind: 'progressive' }),
        ...overrides
    };
}

const settings = (overrides: Partial<HubSettings> = {}): (() => HubSettings) => () => ({
    mode: 'unified',
    priority: { order: ['local', 'tidal', 'youtube'] },
    streamContext: { maxTier: 'high' },
    searchTimeoutMs: 50,
    ...overrides
});

const titles = (tracks: readonly Track[]) => tracks.map((item) => item.title);
const seedOf = (id: SourceId) => track(id, 'Seed Song', 'Seed Band', { durationMs: 200_000 });

describe('MusicHub.radio', () => {
    it('asks every enabled source and mixes the answers fairly', async () => {
        const seen: Entity[] = [];
        const hub = new MusicHub(
            {
                local: fakeSource('local', { radio: async () => [track('local', 'L1', 'A'), track('local', 'L2', 'B')] }),
                tidal: fakeSource('tidal', { radio: async (entity) => (seen.push(entity), [track('tidal', 'T1', 'C'), track('tidal', 'T2', 'D')]) }),
                youtube: fakeSource('youtube', { radio: async () => [track('youtube', 'Y1', 'E'), track('youtube', 'Y2', 'F')] })
            },
            settings()
        );
        const seed = track('tidal', 'Seed Song', 'Seed Band', { refs: [{ source: 'tidal', id: 't-seed' }, { source: 'youtube', id: 'y-seed' }, { source: 'local', id: 'l-seed' }] });
        expect(titles(await hub.radio(seed))).toEqual(['L1', 'T1', 'Y1', 'L2', 'T2', 'Y2']);
        expect(seen[0]).toBe(seed);
    });

    it('finds the seed in a source that does not have it before asking for its radio', async () => {
        const asked: Entity[] = [];
        const tidalCopy = track('tidal', 'Seed Song', 'Seed Band', { durationMs: 200_000 });
        const hub = new MusicHub(
            {
                tidal: fakeSource('tidal', { search: async () => ({ ...emptySearchResults(), tracks: [tidalCopy] }), radio: async (entity) => (asked.push(entity), [track('tidal', 'T1', 'C')]) }),
                youtube: fakeSource('youtube', { radio: async () => [track('youtube', 'Y1', 'E')] })
            },
            settings()
        );
        const result = await hub.radio(seedOf('youtube'));
        expect(asked[0]).toBe(tidalCopy);
        expect(titles(result)).toEqual(['T1', 'Y1']);
    });

    it('remembers where the seed was found so the next radio does not search again', async () => {
        let searches = 0;
        const tidalCopy = track('tidal', 'Seed Song', 'Seed Band', { durationMs: 200_000 });
        const hub = new MusicHub(
            {
                tidal: fakeSource('tidal', {
                    search: async () => (searches++, { ...emptySearchResults(), tracks: [tidalCopy] }),
                    radio: async () => [track('tidal', 'T1', 'C')]
                }),
                youtube: fakeSource('youtube')
            },
            settings(),
            memoryLinkStore()
        );
        const seed = seedOf('youtube');
        await hub.radio(seed);
        await hub.radio(seed);
        expect(searches).toBe(1);
    });

    it('falls back to the lead artist when a source does not have the seed song', async () => {
        const asked: Entity[] = [];
        const localArtist = artist('local', 'Seed Band');
        const hub = new MusicHub(
            {
                local: fakeSource('local', { search: async () => ({ ...emptySearchResults(), artists: [localArtist] }), radio: async (entity) => (asked.push(entity), [track('local', 'L1', 'Seed Band')]) }),
                tidal: fakeSource('tidal', { radio: async () => [track('tidal', 'T1', 'C')] })
            },
            settings()
        );
        const result = await hub.radio(track('tidal', 'Seed Song', 'Seed Band', { refs: [{ source: 'tidal', id: 't-seed' }] }));
        expect(asked[0]).toBe(localArtist);
        expect(titles(result)).toEqual(['L1', 'T1']);
    });

    it('uses the lead artist of an album', async () => {
        const asked: Entity[] = [];
        const hub = new MusicHub({ tidal: fakeSource('tidal', { radio: async (entity) => (asked.push(entity), [track('tidal', 'T1', 'C')]) }) }, settings());
        const lead = { name: 'Lead', refs: [{ source: 'tidal' as const, id: 'a1' }] };
        await hub.radio(album('tidal', 'LP', 'Lead', { artists: [lead] }));
        expect(asked[0]).toMatchObject({ kind: 'artist', name: 'Lead', refs: lead.refs });
    });

    it('survives a source that fails or hangs and says so in the report', async () => {
        const reports: RadioReport[] = [];
        const hub = new MusicHub(
            {
                tidal: fakeSource('tidal', { radio: async () => [track('tidal', 'T1', 'C')] }),
                youtube: fakeSource('youtube', {
                    radio: async () => {
                        throw new Error('boom');
                    }
                }),
                local: fakeSource('local', { radio: () => new Promise(() => undefined) })
            },
            settings({ searchTimeoutMs: 10 }),
            memoryLinkStore(),
            undefined,
            { onRadio: (report) => reports.push(report) }
        );
        const seed = track('tidal', 'Seed Song', 'Seed Band', { refs: [{ source: 'tidal', id: 't' }, { source: 'youtube', id: 'y' }, { source: 'local', id: 'l' }] });
        expect(titles(await hub.radio(seed))).toEqual(['T1']);
        expect(reports[0].sources).toEqual({ tidal: { count: 1 }, youtube: { error: 'boom' }, local: { error: 'timeout' } });
    });

    it('leaves out the seed and what was played lately', async () => {
        const hub = new MusicHub(
            {
                tidal: fakeSource('tidal', { radio: async () => [track('tidal', 'Seed Song', 'Seed Band', { durationMs: 200_500 }), ...Array.from({ length: 14 }, (_, index) => track('tidal', `T${index}`, `Artist ${index}`))] })
            },
            settings(),
            memoryLinkStore(),
            undefined,
            { recentlyPlayed: async () => [track('tidal', 'T3', 'Artist 3')] }
        );
        const result = titles(await hub.radio(track('tidal', 'Seed Song', 'Seed Band', { durationMs: 200_000, refs: [{ source: 'tidal', id: 't-seed' }] })));
        expect(result).not.toContain('Seed Song');
        expect(result).not.toContain('T3');
        expect(result).toHaveLength(13);
    });

    it('still radios when the history cannot be read', async () => {
        const hub = new MusicHub({ tidal: fakeSource('tidal', { radio: async () => [track('tidal', 'T1', 'C')] }) }, settings(), memoryLinkStore(), undefined, {
            recentlyPlayed: async () => {
                throw new Error('db');
            }
        });
        expect(titles(await hub.radio(track('tidal', 'S', 'B', { refs: [{ source: 'tidal', id: 't' }] })))).toEqual(['T1']);
    });

    it('only asks the chosen source in a single source mode', async () => {
        let youtubeAsked = false;
        const hub = new MusicHub(
            {
                tidal: fakeSource('tidal', { radio: async () => [track('tidal', 'T1', 'C')] }),
                youtube: fakeSource('youtube', { radio: async () => ((youtubeAsked = true), []) })
            },
            settings({ mode: 'tidal' })
        );
        expect(titles(await hub.radio(track('tidal', 'S', 'B', { refs: [{ source: 'tidal', id: 't' }] })))).toEqual(['T1']);
        expect(youtubeAsked).toBe(false);
    });
});
