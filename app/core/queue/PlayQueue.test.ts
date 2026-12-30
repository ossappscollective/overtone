import { describe, expect, it } from 'vitest';
import { track } from '../testkit';
import { PlayQueue } from './PlayQueue';

const songs = ['a', 'b', 'c', 'd'].map((title) => track('local', title, 'x'));
const titles = (queue: PlayQueue) => queue.tracks.map((item) => item.title).join('');

describe('PlayQueue', () => {
    it('walks forward and stops at the end without repeat', () => {
        const queue = new PlayQueue();
        queue.set(songs);
        expect(queue.next()?.title).toBe('b');
        queue.jumpTo(3);
        expect(queue.hasNext).toBe(false);
        expect(queue.next()).toBeUndefined();
        expect(queue.current?.title).toBe('d');
    });

    it('wraps with repeat all and stays with repeat one', () => {
        const queue = new PlayQueue();
        queue.set(songs, 3);
        queue.setRepeat('all');
        expect(queue.next()?.title).toBe('a');
        expect(queue.previous()?.title).toBe('d');
        queue.setRepeat('one');
        expect(queue.next()?.title).toBe('d');
    });

    it('inserts after the current track and appends at the end', () => {
        const queue = new PlayQueue();
        queue.set(songs, 1);
        queue.playNext([track('local', 'x', 'x')]);
        queue.append([track('local', 'y', 'x')]);
        expect(titles(queue)).toBe('abxcdy');
        expect(queue.current?.title).toBe('b');
    });

    it('keeps the current track first when shuffling and restores the order after', () => {
        const queue = new PlayQueue(() => 0);
        queue.set(songs, 2);
        queue.setShuffle(true);
        expect(queue.current?.title).toBe('c');
        expect(queue.index).toBe(0);
        queue.next();
        queue.setShuffle(false);
        expect(titles(queue)).toBe('abcd');
        expect(queue.current?.title).toBe(queue.tracks[queue.index].title);
    });

    it('keeps the position when removing or moving tracks around the current one', () => {
        const queue = new PlayQueue();
        queue.set(songs, 2);
        queue.remove(0);
        expect(queue.current?.title).toBe('c');
        queue.move(2, 0);
        expect(titles(queue)).toBe('dbc');
        expect(queue.current?.title).toBe('c');
    });

    it('survives a snapshot round trip', () => {
        const queue = new PlayQueue();
        queue.set(songs, 1);
        queue.setRepeat('all');
        const restored = new PlayQueue();
        restored.restore(queue.snapshot());
        expect(restored.current?.title).toBe('b');
        expect(restored.repeat).toBe('all');
    });

    it('tells subscribers about every change of the list, not about moving along it', () => {
        const queue = new PlayQueue();
        let changes = 0;
        const stop = queue.subscribe(() => changes++);
        queue.set(songs);
        queue.playNext([track('local', 'e', 'x')]);
        queue.append([track('local', 'f', 'x')]);
        queue.move(0, 2);
        queue.remove(1);
        queue.setRepeat('all');
        expect(changes).toBe(6);
        queue.next();
        queue.previous();
        queue.jumpTo(2);
        queue.setRepeat('all');
        expect(changes).toBe(6);
        stop();
        queue.append([track('local', 'g', 'x')]);
        expect(changes).toBe(6);
    });

    it('removing the current track leaves the position on the track that followed it', () => {
        const queue = new PlayQueue();
        queue.set(songs, 1);
        queue.remove(1);
        expect(queue.current?.title).toBe('c');
        expect(titles(queue)).toBe('acd');
    });

    it('keeps what autoplay added apart so it can be told from the queue and cleared', () => {
        const queue = new PlayQueue();
        queue.set(songs, 3);
        const radio = ['r1', 'r2'].map((title) => track('tidal', title, 'x'));
        queue.appendAutoplay(radio);
        expect(titles(queue)).toBe('abcdr1r2');
        expect(queue.tracks.map((item) => queue.isAutoplay(item))).toEqual([false, false, false, false, true, true]);
        queue.append([track('local', 'z', 'x')]);
        expect(titles(queue)).toBe('abcdzr1r2');
        expect(queue.isAutoplay(queue.tracks[4])).toBe(false);
        queue.clearAutoplay();
        expect(titles(queue)).toBe('abcdz');
        expect(queue.current?.title).toBe('d');
    });

    it('clearing autoplay keeps the track that is playing even when autoplay added it', () => {
        const queue = new PlayQueue();
        queue.set([songs[0]]);
        const radio = ['r1', 'r2'].map((title) => track('tidal', title, 'x'));
        queue.appendAutoplay(radio);
        queue.jumpTo(1);
        queue.clearAutoplay();
        expect(titles(queue)).toBe('ar1');
        expect(queue.current?.title).toBe('r1');
        expect(queue.isAutoplay(queue.current as never)).toBe(false);
    });

    it('turning shuffle off restores the order without the removed tracks', () => {
        const queue = new PlayQueue(() => 0);
        queue.set(songs, 0);
        queue.setShuffle(true);
        queue.remove(queue.tracks.findIndex((item) => item.title === 'c'));
        queue.setShuffle(false);
        expect(titles(queue)).toBe('abd');
    });

    it('keeps only the playing track when cleared, and forgets what Autoplay added', () => {
        const queue = new PlayQueue(() => 0);
        queue.set(songs, 2);
        queue.appendAutoplay([track('tidal', 'r1', 'x')]);
        queue.keepCurrent();
        expect(titles(queue)).toBe('c');
        expect(queue.index).toBe(0);
        expect(queue.hasNext).toBe(false);
        expect(queue.isAutoplay(queue.current as never)).toBe(false);
        queue.setShuffle(true);
        queue.setShuffle(false);
        expect(titles(queue)).toBe('c');
    });

    it('empties a queue that has no current track and tells its listeners', () => {
        const queue = new PlayQueue();
        let changes = 0;
        queue.subscribe(() => changes++);
        queue.keepCurrent();
        expect(titles(queue)).toBe('');
        queue.set(songs, 1);
        queue.keepCurrent();
        expect(changes).toBe(3);
    });

    it('keeps which songs Autoplay added through a snapshot, so a restored queue still knows them', () => {
        const queue = new PlayQueue();
        queue.set(songs.slice(0, 2));
        queue.appendAutoplay(songs.slice(2));
        const restored = new PlayQueue();
        restored.restore(JSON.parse(JSON.stringify(queue.snapshot())));
        expect(restored.tracks.map((item) => restored.isAutoplay(item))).toEqual([false, false, true, true]);
    });
});
