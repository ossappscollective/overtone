import { describe, expect, it } from 'vitest';
import { createLinkQueue } from './linkQueue';

describe('createLinkQueue', () => {
    it('holds links that arrive before the app is ready and hands them over in order', () => {
        const handled: string[] = [];
        const queue = createLinkQueue((url) => handled.push(url));
        queue.push('tidal://album/1');
        queue.push('tidal://artist/2');
        expect(handled).toEqual([]);
        queue.ready();
        expect(handled).toEqual(['tidal://album/1', 'tidal://artist/2']);
    });

    it('hands a link over at once once the app is ready', () => {
        const handled: string[] = [];
        const queue = createLinkQueue((url) => handled.push(url));
        queue.ready();
        queue.push('tidal://track/3');
        expect(handled).toEqual(['tidal://track/3']);
    });

    it('drops a link seen twice before ready (the cold start url also reaches the open url hook)', () => {
        const handled: string[] = [];
        const queue = createLinkQueue((url) => handled.push(url));
        queue.push('tidal://album/1');
        queue.push('tidal://album/1');
        queue.ready();
        expect(handled).toEqual(['tidal://album/1']);
    });

    it('does not replay on a second ready', () => {
        const handled: string[] = [];
        const queue = createLinkQueue((url) => handled.push(url));
        queue.push('tidal://album/1');
        queue.ready();
        queue.ready();
        expect(handled).toEqual(['tidal://album/1']);
    });
});
