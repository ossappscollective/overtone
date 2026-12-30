import { describe, expect, it } from 'vitest';
import type { Playlist, Track } from '~/core/model/types';
import { cardOf, plainText } from './cards';

const playlist: Playlist = { kind: 'playlist', title: 'Chill', description: 'easy', refs: [{ source: 'tidal', id: 'p1' }] };
const track: Track = { kind: 'track', title: 'Glow', artists: [{ name: 'Nova', refs: [] }, { name: 'Ember', refs: [] }], durationMs: 1000, refs: [{ source: 'tidal', id: 't1' }] };

describe('cardOf', () => {
    it('shows a playlist with its description, else its owner, else its size', () => {
        expect(cardOf(playlist)).toMatchObject({ title: 'Chill', subtitle: 'easy' });
        expect(cardOf({ ...playlist, description: undefined, owner: 'TIDAL' })?.subtitle).toBe('TIDAL');
        expect(cardOf({ ...playlist, description: undefined, trackCount: 40 })?.subtitle).toBe('40 songs');
    });

    it('shows a song with its artists and a promotion with its subtitle, else its eyebrow', () => {
        expect(cardOf(track)).toMatchObject({ title: 'Glow', subtitle: 'Nova, Ember' });
        expect(cardOf({ kind: 'promotion', id: '1', title: 'Summer', eyebrow: 'Editorial' })?.subtitle).toBe('Editorial');
    });

    it('has no card for an artist or a link: they have their own', () => {
        expect(cardOf({ kind: 'artist', name: 'Nova', refs: [] })).toBeUndefined();
        expect(cardOf({ kind: 'link', title: 'Pop', target: { type: 'page', path: 'pages/pop' } })).toBeUndefined();
    });
});

describe('plainText', () => {
    it('drops tags and decodes the usual entities', () => {
        expect(plainText('Hello <b>there</b>,<br/>R&amp;B &quot;mix&quot;')).toBe('Hello there,\nR&B "mix"');
    });
});
