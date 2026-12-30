import { describe, expect, it } from 'vitest';
import { track } from '~/core/testkit';
import { buildQueueRows, dropTarget } from './queueRows';

const songs = ['a', 'b', 'c', 'd', 'e'].map((title) => track('tidal', title, 'Night Ferry'));
const radio = new Set([songs[3], songs[4]]);
const isAutoplay = (item: (typeof songs)[number]) => radio.has(item);

describe('buildQueueRows', () => {
    it('shows the playing track, then what is next, then what autoplay added, each under its label', () => {
        const rows = buildQueueRows(songs, 0, isAutoplay, 'Harbour Lights');
        expect(rows.map((row) => (row.type === 'header' ? row.label : row.track.title))).toEqual(['NOW PLAYING', 'a', 'NEXT FROM HARBOUR LIGHTS', 'b', 'c', 'AUTOPLAY · NIGHT FERRY RADIO', 'd', 'e']);
    });

    it('leaves out what already played, and a section with nothing in it', () => {
        const rows = buildQueueRows(songs, 3, (item) => item === songs[4], undefined);
        expect(rows.map((row) => (row.type === 'header' ? row.label : row.track.title))).toEqual(['NOW PLAYING', 'd', 'AUTOPLAY · NIGHT FERRY RADIO', 'e']);
    });

    it('says "next up" when the queue has no origin', () => {
        const rows = buildQueueRows(songs.slice(0, 2), 0, () => false, undefined);
        expect(rows.filter((row) => row.type === 'header').map((row) => row.label)).toEqual(['NOW PLAYING', 'NEXT UP']);
    });

    it('carries the queue index of every track row and a key that is unique even for the same track twice', () => {
        const rows = buildQueueRows([songs[0], songs[1], songs[1]], 0, () => false, undefined);
        const tracks = rows.flatMap((row) => (row.type === 'track' ? [row] : []));
        expect(tracks.map((row) => row.queueIndex)).toEqual([0, 1, 2]);
        expect(new Set(rows.map((row) => row.key)).size).toBe(rows.length);
    });

    it('is empty without a playing track', () => {
        expect(buildQueueRows([], -1, () => false, undefined)).toEqual([]);
    });
});

describe('dropTarget', () => {
    const rows = buildQueueRows(songs, 0, isAutoplay, 'Harbour Lights');
    const moved = (from: number, to: number) => {
        const next = [...rows];
        next.splice(to, 0, ...next.splice(from, 1));
        return next;
    };

    it('turns the row a track was dropped on into its queue index', () => {
        // rows: 0 header, 1 a, 2 header, 3 b, 4 c, 5 header, 6 d, 7 e: drag b below c
        expect(dropTarget(moved(3, 4), 4, 0)).toBe(2);
        // drag e up above b
        expect(dropTarget(moved(7, 3), 3, 0)).toBe(1 + 0);
    });

    it('counts only track rows, so a section header passed on the way does not shift it', () => {
        expect(dropTarget(moved(4, 6), 6, 0)).toBe(3);
    });

    it('never goes above the playing track', () => {
        expect(dropTarget(moved(3, 0), 0, 0)).toBe(1);
        expect(dropTarget(moved(4, 1), 1, 0)).toBe(1);
    });

    it('starts from the queue index of the playing track', () => {
        const later = buildQueueRows(songs, 2, () => false, undefined);
        const next = [...later];
        next.splice(4, 0, ...next.splice(3, 1));
        expect(dropTarget(next, 4, 2)).toBe(4);
    });
});
