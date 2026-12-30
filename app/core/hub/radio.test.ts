import { describe, expect, it } from 'vitest';
import type { Track } from '../model/types';
import { track } from '../testkit';
import { mergeRadio } from './radio';

const priority = { order: ['local', 'tidal', 'youtube'] as const };
const titles = (tracks: readonly Track[]) => tracks.map((item) => item.title);

describe('mergeRadio', () => {
    it('takes one track from each source in turn, in priority order', () => {
        const merged = mergeRadio(
            [
                { source: 'youtube', tracks: [track('youtube', 'Y1', 'A'), track('youtube', 'Y2', 'B')] },
                { source: 'tidal', tracks: [track('tidal', 'T1', 'C'), track('tidal', 'T2', 'D'), track('tidal', 'T3', 'E')] },
                { source: 'local', tracks: [track('local', 'L1', 'F')] }
            ],
            { priority }
        );
        expect(titles(merged)).toEqual(['L1', 'T1', 'Y1', 'T2', 'Y2', 'T3']);
    });

    it('lists a song several sources agree on once, with all its refs, and ahead of the rest of its sources', () => {
        const merged = mergeRadio(
            [
                { source: 'tidal', tracks: [track('tidal', 'T1', 'C'), track('tidal', 'Shared Song', 'Band', { durationMs: 200_000 })] },
                { source: 'youtube', tracks: [track('youtube', 'Y1', 'A'), track('youtube', 'Shared Song', 'Band', { durationMs: 201_000 })] }
            ],
            { priority }
        );
        expect(titles(merged).filter((title) => title === 'Shared Song')).toHaveLength(1);
        const shared = merged.find((item) => item.title === 'Shared Song');
        expect(shared?.refs.map((ref) => ref.source).sort()).toEqual(['tidal', 'youtube']);
        expect(titles(merged)[0]).toBe('Shared Song');
    });

    it('removes the seed, whichever source named it', () => {
        const seed = track('youtube', 'Blue Monday', 'New Order', { durationMs: 449_000 });
        const merged = mergeRadio(
            [
                { source: 'tidal', tracks: [track('tidal', 'Blue Monday', 'New Order', { durationMs: 450_000 }), track('tidal', 'Temptation', 'New Order')] },
                { source: 'youtube', tracks: [seed, track('youtube', 'Regret', 'New Order')] }
            ],
            { priority, seed }
        );
        expect(titles(merged)).toEqual(['Temptation', 'Regret']);
    });

    it('keeps a different cut of the seed title', () => {
        const seed = track('tidal', 'Blue Monday', 'New Order', { durationMs: 449_000 });
        const merged = mergeRadio([{ source: 'tidal', tracks: [track('tidal', 'Blue Monday (Live)', 'New Order', { durationMs: 449_000 })] }], { priority, seed });
        expect(titles(merged)).toEqual(['Blue Monday (Live)']);
    });

    it('does not remove anything for an artist seed', () => {
        const merged = mergeRadio([{ source: 'tidal', tracks: [track('tidal', 'Song', 'Band')] }], { priority, seed: { kind: 'artist', name: 'Band', refs: [] } });
        expect(titles(merged)).toEqual(['Song']);
    });

    it('drops what was played recently', () => {
        const merged = mergeRadio(
            [{ source: 'tidal', tracks: Array.from({ length: 12 }, (_, index) => track('tidal', `Song ${index}`, 'Band')) }],
            { priority, recent: [track('tidal', 'Song 3', 'Band')], minimumAfterRecents: 5 }
        );
        expect(titles(merged)).not.toContain('Song 3');
        expect(merged).toHaveLength(11);
    });

    it('puts recent songs back at the end when too little else is left', () => {
        const merged = mergeRadio(
            [{ source: 'tidal', tracks: [track('tidal', 'Old', 'Band'), track('tidal', 'New', 'Band')] }],
            { priority, recent: [track('tidal', 'Old', 'Band')], minimumAfterRecents: 5 }
        );
        expect(titles(merged)).toEqual(['New', 'Old']);
    });

    it('caps the result', () => {
        const merged = mergeRadio([{ source: 'tidal', tracks: Array.from({ length: 30 }, (_, index) => track('tidal', `Song ${index}`, `Artist ${index}`)) }], { priority, limit: 10 });
        expect(merged).toHaveLength(10);
    });

    it('is empty when no source answered', () => {
        expect(mergeRadio([], { priority })).toEqual([]);
    });
});
