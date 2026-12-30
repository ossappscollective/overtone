import { describe, expect, it } from 'vitest';
import type { Album, Artist, Playlist } from '../model/types';
import { VIEW_HISTORY_LIMIT, parseViewHistory, recordView } from './viewHistory';

const artist = (id: string, name = id, key?: string): Artist => ({ kind: 'artist', name, key, refs: [{ source: 'tidal', id }] });
const album = (id: string): Album => ({ kind: 'album', title: id, artists: [], refs: [{ source: 'tidal', id }] });
const playlist = (id: string): Playlist => ({ kind: 'playlist', title: id, refs: [{ source: 'tidal', id }] });

describe('recordView', () => {
    it('puts the newest first', () => {
        const history = recordView(recordView([], artist('1')), album('2'));
        expect(history.map((entity) => entity.kind)).toEqual(['album', 'artist']);
    });

    it('moves a page opened again to the top instead of listing it twice', () => {
        const history = recordView(recordView(recordView([], artist('1')), album('2')), artist('1', 'renamed'));
        expect(history.map((entity) => entity.kind)).toEqual(['artist', 'album']);
        expect((history[0] as Artist).name).toBe('renamed');
    });

    it('does not mix an artist and an album that share an id', () => {
        expect(recordView([artist('7')], album('7'))).toHaveLength(2);
    });

    it('recognises the same thing from two sources by its key', () => {
        const youtube: Artist = { kind: 'artist', name: 'A', key: 'name:a', refs: [{ source: 'youtube', id: 'UC1' }] };
        expect(recordView([artist('1', 'A', 'name:a')], youtube)).toHaveLength(1);
    });

    it('keeps the last 50', () => {
        let history = recordView([], playlist('0'));
        for (let index = 1; index <= VIEW_HISTORY_LIMIT + 5; index++) {
            history = recordView(history, playlist(String(index)));
        }
        expect(history).toHaveLength(VIEW_HISTORY_LIMIT);
        expect(history[0].refs[0].id).toBe(String(VIEW_HISTORY_LIMIT + 5));
        expect(history.some((entity) => entity.refs[0].id === '0')).toBe(false);
    });

    it('does not change the list it was given', () => {
        const before = [artist('1')];
        recordView(before, album('2'));
        expect(before).toHaveLength(1);
    });
});

describe('parseViewHistory', () => {
    it('reads what recordView produced', () => {
        const history = recordView(recordView([], artist('1')), album('2'));
        expect(parseViewHistory(JSON.stringify(history))).toEqual(history);
    });

    it('gives an empty list for nothing, garbage or a wrong shape', () => {
        expect(parseViewHistory('')).toEqual([]);
        expect(parseViewHistory('{not json')).toEqual([]);
        expect(parseViewHistory('{"a":1}')).toEqual([]);
    });

    it('drops entries that are not an album, artist or playlist with refs', () => {
        const raw = JSON.stringify([{ kind: 'track', title: 'x', refs: [{ source: 'tidal', id: '1' }] }, { kind: 'artist', name: 'no refs' }, null, 3, artist('9')]);
        expect(parseViewHistory(raw).map((entity) => entity.refs[0].id)).toEqual(['9']);
    });
});
