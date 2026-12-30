import { describe, expect, it } from 'vitest';
import { FAVOURITES, MANUAL, addReasons, dropReason, parseReasons, playlistReason } from './reasons';

describe('download reasons', () => {
    it('reads a row written before reasons existed as a download the user asked for', () => {
        expect(parseReasons(null)).toEqual([MANUAL]);
        expect(parseReasons(undefined)).toEqual([MANUAL]);
        expect(parseReasons('not json')).toEqual([MANUAL]);
        expect(parseReasons('[]')).toEqual([MANUAL]);
    });

    it('reads what it wrote and ignores what is not a text', () => {
        expect(parseReasons(JSON.stringify([FAVOURITES, playlistReason('tidal:abc'), 3]))).toEqual([FAVOURITES, 'playlist:tidal:abc']);
    });

    it('adds a reason once and keeps the order', () => {
        expect(addReasons([FAVOURITES], [MANUAL, FAVOURITES])).toEqual([FAVOURITES, MANUAL]);
    });

    it('drops one reason and leaves the others', () => {
        expect(dropReason([FAVOURITES, MANUAL], FAVOURITES)).toEqual([MANUAL]);
        expect(dropReason([FAVOURITES], MANUAL)).toEqual([FAVOURITES]);
        expect(dropReason([FAVOURITES], FAVOURITES)).toEqual([]);
    });
});
