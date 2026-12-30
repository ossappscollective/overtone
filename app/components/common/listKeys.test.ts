import { describe, expect, it } from 'vitest';
import type { Track } from '~/core/model/types';
import { rowKey, stableId } from './listKeys';

const track = (id: string, key?: string): Track => ({ kind: 'track', title: id, artists: [], refs: [{ source: 'youtube', id }], key }) as Track;

describe('rowKey', () => {
    it('prefers the unified key', () => {
        expect(rowKey('songs', track('a', 'isrc:1'))).toBe('songs:track:isrc:1');
    });
    it('falls back to the refs', () => {
        expect(rowKey('songs', track('a'))).toBe('songs:track:youtube/a');
    });
    it('differs per section for the same entity', () => {
        expect(rowKey('top', track('a'))).not.toBe(rowKey('songs', track('a')));
    });
});

describe('stableId', () => {
    it('gives the same number for the same key and distinct numbers for distinct keys', () => {
        const first = stableId('x');
        expect(stableId('x')).toBe(first);
        expect(stableId('y')).not.toBe(first);
    });
});
