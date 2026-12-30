import { describe, expect, it } from 'vitest';
import type { Track } from '../model/types';
import { track } from '../testkit';
import { createCurrentLike } from './currentLike';

function setup(initial: Track | undefined, liked: (item: Track) => Promise<boolean>) {
    let playing = initial;
    const listeners = new Set<() => void>();
    const toggled: string[] = [];
    const likes = {
        isLiked: liked,
        async toggle(item: Track) {
            toggled.push(item.title);
            return !(await liked(item));
        }
    };
    const source = {
        get current() {
            return { track: playing };
        },
        subscribe(listener: (state: { track?: Track }) => void) {
            const run = () => listener({ track: playing });
            listeners.add(run);
            run();
            return () => listeners.delete(run);
        }
    };
    const like = createCurrentLike(source, likes);
    return {
        like,
        toggled,
        play(next: Track | undefined) {
            playing = next;
            listeners.forEach((run) => run());
        }
    };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('createCurrentLike', () => {
    it('follows the liked state of the playing track', async () => {
        const first = track('tidal', 'a', 'x');
        const second = track('tidal', 'b', 'x');
        const { like, play } = setup(first, async (item) => item === first);
        const seen: boolean[] = [];
        like.subscribe((value) => seen.push(value));
        await flush();
        expect(like.value).toBe(true);
        play(second);
        await flush();
        expect(like.value).toBe(false);
        expect(seen).toEqual([false, true, false]);
    });

    it('does not ask again while the same track plays', async () => {
        const first = track('tidal', 'a', 'x');
        let asked = 0;
        const { play } = setup(first, async () => (asked++, true));
        await flush();
        play(first);
        play(first);
        await flush();
        expect(asked).toBe(1);
    });

    it('ignores the answer for a track that is no longer the playing one', async () => {
        const first = track('tidal', 'a', 'x');
        const second = track('tidal', 'b', 'x');
        const answers = new Map<Track, (value: boolean) => void>();
        const { like, play } = setup(first, (item) => new Promise((resolve) => answers.set(item, resolve)));
        play(second);
        answers.get(second)?.(false);
        await flush();
        answers.get(first)?.(true);
        await flush();
        expect(like.value).toBe(false);
    });

    it('flips at once on a toggle and settles on what the store says', async () => {
        const first = track('tidal', 'a', 'x');
        const { like, toggled } = setup(first, async () => false);
        await flush();
        const pending = like.toggle();
        expect(like.value).toBe(true);
        await pending;
        expect(toggled).toEqual(['a']);
        expect(like.value).toBe(true);
    });

    it('goes back when the toggle fails', async () => {
        const first = track('tidal', 'a', 'x');
        const { like } = setup(first, async () => false);
        await flush();
        const failing = { isLiked: async () => false, toggle: async () => Promise.reject(new Error('offline')) };
        const failed = createCurrentLike({ current: { track: first }, subscribe: (listener) => (listener({ track: first }), () => undefined) }, failing);
        await flush();
        await failed.toggle().catch(() => undefined);
        expect(failed.value).toBe(false);
        expect(like.value).toBe(false);
    });

    it('does nothing when nothing plays', async () => {
        const { like, toggled } = setup(undefined, async () => true);
        await like.toggle();
        expect(toggled).toEqual([]);
        expect(like.value).toBe(false);
    });
});
