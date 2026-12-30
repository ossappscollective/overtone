import { describe, expect, it } from 'vitest';
import { track } from '../testkit';
import { favouritesOfflinePlan } from './favouritesOffline';

const held = (key: string, reasons: string[]) => ({ key, reasons });

describe('favouritesOfflinePlan', () => {
    it('saves the Tidal copy of each liked track, never the other copies', () => {
        const both = track('youtube', 'Both', 'Ana', { refs: [{ source: 'youtube', id: 'y1' }, { source: 'tidal', id: 't1' }] });
        const { save } = favouritesOfflinePlan([both], []);
        expect(save).toHaveLength(1);
        expect(save[0].refs).toEqual([{ source: 'tidal', id: 't1' }]);
    });

    it('leaves out a track Tidal does not have', () => {
        expect(favouritesOfflinePlan([track('youtube', 'Elsewhere', 'Ana'), track('local', 'Mine', 'Ana')], []).save).toEqual([]);
    });

    it('releases what was kept for the favourites and is not liked any more', () => {
        const liked = track('tidal', 'Still', 'Ana', { refs: [{ source: 'tidal', id: 'keep' }] });
        const { release } = favouritesOfflinePlan([liked], [held('tidal:keep', ['favourites']), held('tidal:gone', ['favourites']), held('tidal:other', ['track'])]);
        expect(release).toEqual(['tidal:gone']);
    });

    it('does not release a file the like is still behind under another source', () => {
        const liked = track('tidal', 'Both', 'Ana', { refs: [{ source: 'tidal', id: 't1' }, { source: 'youtube', id: 'y1' }] });
        expect(favouritesOfflinePlan([liked], [held('youtube:y1', ['favourites'])]).release).toEqual([]);
    });

    it('takes a list that lost most of the files for a failed read and releases nothing', () => {
        const many = Array.from({ length: 12 }, (_, index) => held(`tidal:${index}`, ['favourites']));
        const keep = track('tidal', 'Left', 'Ana', { refs: [{ source: 'tidal', id: '0' }] });
        expect(favouritesOfflinePlan([keep], many).release).toEqual([]);
        expect(favouritesOfflinePlan([], many.slice(0, 3)).release).toHaveLength(3);
    });
});
