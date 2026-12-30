import { describe, expect, it } from 'vitest';
import type { TidalClient } from './client';
import { loadPlaylistRevision, playlistRevision } from './playlistRevision';

describe('playlistRevision', () => {
    it('changes when the playlist was edited or its length changed', () => {
        const base = { lastUpdated: '2026-01-02T03:04:05.000+0000', numberOfTracks: 12 };
        expect(playlistRevision(base)).toBe('2026-01-02T03:04:05.000+0000|12');
        expect(playlistRevision({ ...base, numberOfTracks: 13 })).not.toBe(playlistRevision(base));
        expect(playlistRevision({ ...base, lastUpdated: '2026-02-02T03:04:05.000+0000' })).not.toBe(playlistRevision(base));
    });

    it('is absent when Tidal says nothing, so the playlist is synced every time', () => {
        expect(playlistRevision({})).toBeUndefined();
    });

    it('is read from the uncached playlist document', async () => {
        const asked: unknown[] = [];
        const client = { v1: async (path: string, _query: unknown, options: unknown) => (asked.push([path, options]), { lastUpdated: 'x', numberOfTracks: 1 }) } as unknown as TidalClient;
        expect(await loadPlaylistRevision(client, 'abc')).toBe('x|1');
        expect(asked).toEqual([['playlists/abc', { cache: { policy: 'noCache' } }]]);
    });
});
