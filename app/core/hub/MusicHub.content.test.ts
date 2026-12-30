import { describe, expect, it } from 'vitest';
import { emptySearchResults, type SourceId } from '../model/types';
import type { Source } from '../source';
import { track } from '../testkit';
import { MusicHub, type HubSettings } from './MusicHub';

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

const settings = (): HubSettings => ({ mode: 'unified', priority: { order: ['tidal'] }, streamContext: { maxTier: 'high' }, searchTimeoutMs: 50 });

describe('MusicHub content rules', () => {
    const clean = track('tidal', 'Clean', 'Ana');
    const rude = track('tidal', 'Rude', 'Ana', { explicit: true });
    const hooks = { allowTrack: (item: { explicit?: boolean }) => !item.explicit };

    it('leaves the tracks the rules turn away out of the search results', async () => {
        const hub = new MusicHub({ tidal: fakeSource('tidal', { search: async () => ({ ...emptySearchResults(), tracks: [clean, rude] }) }) }, settings, undefined, undefined, hooks);
        const { results } = await hub.search('ana');
        expect(results.tracks.map((item) => item.title)).toEqual(['Clean']);
    });

    it('leaves them out of a radio', async () => {
        const hub = new MusicHub({ tidal: fakeSource('tidal', { radio: async () => [clean, rude] }) }, settings, undefined, undefined, hooks);
        const radio = await hub.radio(track('tidal', 'Seed', 'Band'));
        expect(radio.map((item) => item.title)).toEqual(['Clean']);
    });

    it('lets everything through without rules', async () => {
        const hub = new MusicHub({ tidal: fakeSource('tidal', { search: async () => ({ ...emptySearchResults(), tracks: [clean, rude] }) }) }, settings);
        const { results } = await hub.search('ana');
        expect(results.tracks).toHaveLength(2);
    });
});
