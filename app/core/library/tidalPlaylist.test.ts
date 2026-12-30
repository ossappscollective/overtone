import { describe, expect, it } from 'vitest';
import { track } from '../testkit';
import { positionsOfTidalTrack } from './tidalPlaylist';
import { addTargets } from './availability';
import { playlistItems, remotePlaylistItems } from './libraryView';
import type { Playlist } from '../model/types';

const remote = (id: string, title: string): Playlist => ({ kind: 'playlist', title, trackCount: 3, refs: [{ source: 'tidal', id }] });

describe('positionsOfTidalTrack', () => {
    it('lists the copies of the track, the last one first', () => {
        const wanted = track('tidal', 'One', 'A', { refs: [{ source: 'tidal', id: '7' }] });
        const tracks = [wanted, track('tidal', 'Other', 'B'), { ...wanted }, track('youtube', 'One', 'A', { refs: [{ source: 'youtube', id: '7' }] })];
        expect(positionsOfTidalTrack(tracks, wanted)).toEqual([2, 0]);
    });

    it('finds nothing for a track that has no Tidal ref', () => {
        expect(positionsOfTidalTrack([track('tidal', 'One', 'A')], track('youtube', 'One', 'A'))).toEqual([]);
    });
});

describe('addTargets with Tidal playlists', () => {
    it('keeps them read only unless the caller says they can be written', () => {
        const [target] = addTargets([], [remote('abc', 'Night drive')]);
        expect(target).toMatchObject({ id: 'tidal:abc', readOnly: true });
    });

    it('opens the writable ones and carries whether they hold the track', () => {
        const targets = addTargets([], [remote('abc', 'Night drive'), remote('def', 'Favourited')], { writable: new Map([['tidal:abc', true]]) });
        expect(targets[0]).toMatchObject({ readOnly: false, contains: true, origin: 'tidal' });
        expect(targets[1]).toMatchObject({ readOnly: true, contains: false });
    });
});

describe('remotePlaylistItems', () => {
    it('lists a source playlist with its refs and keeps the order the source gave', () => {
        const items = remotePlaylistItems([remote('abc', 'Newest'), remote('def', 'Older')], 10_000);
        expect(items.map((item) => item.entity.title)).toEqual(['Newest', 'Older']);
        expect(items[0].addedAt).toBeGreaterThan(items[1].addedAt);
        expect(items[0].entity.refs).toEqual([{ source: 'tidal', id: 'abc' }]);
        expect(playlistItems([])).toEqual([]);
    });
});
