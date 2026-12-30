import { describe, expect, it } from 'vitest';
import { track } from '../testkit';
import { addQueueMessage, splitQueue } from './queuePlaylist';

describe('splitQueue', () => {
    it('keeps one copy of a song that is in the queue twice, in queue order', () => {
        const first = track('tidal', 'Song', 'Band', { isrc: 'US0000000001' });
        const again = track('youtube', 'Song', 'Band', { isrc: 'US0000000001' });
        const other = track('tidal', 'Other', 'Band');
        expect(splitQueue([first, other, again], 'local').songs).toEqual([first, other]);
    });

    it('leaves out the songs that are not on Tidal for a Tidal playlist and counts them', () => {
        const onTidal = track('tidal', 'A', 'Band');
        const onYoutube = track('youtube', 'B', 'Band');
        const both = track('youtube', 'C', 'Band', { refs: [{ source: 'youtube', id: 'y' }, { source: 'tidal', id: 't' }] });
        expect(splitQueue([onTidal, onYoutube, both], 'tidal')).toEqual({ songs: [onTidal, both], unavailable: 1 });
        expect(splitQueue([onTidal, onYoutube, both], 'local').unavailable).toBe(0);
    });
});

describe('addQueueMessage', () => {
    it('says how many were added and why the others were not', () => {
        expect(addQueueMessage({ added: 3, duplicates: 0, unavailable: 0 }, 'Night drive')).toBe('Added 3 songs to Night drive');
        expect(addQueueMessage({ added: 1, duplicates: 2, unavailable: 0 }, 'Night drive')).toBe('Added 1 song to Night drive · 2 already there');
        expect(addQueueMessage({ added: 2, duplicates: 0, unavailable: 1 }, 'Night drive')).toBe('Added 2 songs to Night drive · 1 not on Tidal');
    });

    it('says so when nothing was added', () => {
        expect(addQueueMessage({ added: 0, duplicates: 4, unavailable: 0 }, 'Gym')).toBe('Already in Gym');
        expect(addQueueMessage({ added: 0, duplicates: 0, unavailable: 2 }, 'Gym')).toBe('None of these songs are on Tidal');
        expect(addQueueMessage({ added: 0, duplicates: 0, unavailable: 0 }, 'Gym')).toBe('The queue is empty');
    });
});
