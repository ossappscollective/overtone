import { describe, expect, it } from 'vitest';
import type { Track } from '~/core/model/types';
import { onlyFrom, playFromOptions } from './playFrom';

const track = (refs: Track['refs']): Track => ({ kind: 'track', title: 'Lantern Season', artists: [], durationMs: 1000, refs });

describe('playFromOptions', () => {
    const order = { order: ['tidal', 'youtube', 'local'] } as const;

    it('marks the first healthy source preferred, the others fallback, the missing one with an action', () => {
        const options = playFromOptions(
            track([
                { source: 'tidal', id: '1', quality: { codec: 'flac', bitDepth: 24, sampleRateHz: 96000 } },
                { source: 'youtube', id: 'a', quality: { codec: 'opus', bitrateKbps: 160 } }
            ]),
            order,
            true
        );
        expect(options).toEqual([
            { source: 'tidal', name: 'Tidal', state: 'preferred', detail: 'FLAC 24/96 · plays first' },
            { source: 'youtube', name: 'YouTube Music', state: 'fallback', detail: 'Opus 160 · used if Tidal fails' },
            { source: 'local', name: 'Local', state: 'missing', detail: 'Not on this device', action: 'download' }
        ]);
    });

    it('skips an unavailable ref for the preferred one and says why in its row', () => {
        const options = playFromOptions(
            track([
                { source: 'tidal', id: '1', available: false },
                { source: 'youtube', id: 'a' }
            ]),
            order,
            false
        );
        expect(options.map((option) => [option.source, option.state])).toEqual([
            ['tidal', 'unavailable'],
            ['youtube', 'preferred'],
            ['local', 'missing']
        ]);
        expect(options[0].detail).toBe('Not available on Tidal');
        expect(options[2]).not.toHaveProperty('action');
    });

    it('only lists the sources of the priority list', () => {
        expect(playFromOptions(track([{ source: 'tidal', id: '1' }]), { order: ['tidal'] }, true).map((option) => option.source)).toEqual(['tidal']);
    });

    it('follows the priority order for the preferred source', () => {
        const options = playFromOptions(
            track([
                { source: 'tidal', id: '1' },
                { source: 'local', id: '/music/a.flac' }
            ]),
            { order: ['local', 'tidal', 'youtube'] },
            false
        );
        expect(options.find((option) => option.state === 'preferred')?.source).toBe('local');
        expect(options[0].detail).toBe('plays first');
    });
});

describe('onlyFrom', () => {
    it('keeps the refs of one source and clears a failure flag so the user can retry it', () => {
        const forced = onlyFrom(
            track([
                { source: 'tidal', id: '1', available: false },
                { source: 'youtube', id: 'a' }
            ]),
            'tidal'
        );
        expect(forced.refs).toEqual([{ source: 'tidal', id: '1' }]);
    });

    it('pins the source so a local copy does not override the user choice', () => {
        expect(onlyFrom(track([{ source: 'tidal', id: '1' }]), 'tidal').pinnedSource).toBe('tidal');
    });

    it('does not change the track it was given', () => {
        const original = track([{ source: 'tidal', id: '1', available: false }]);
        onlyFrom(original, 'tidal');
        expect(original.refs[0].available).toBe(false);
    });
});
