import type { Track } from '../model/types';

export type RepeatMode = 'off' | 'all' | 'one';

export interface QueueSnapshot {
    items: Track[];
    index: number;
    shuffle: boolean;
    repeat: RepeatMode;
    /** Positions in `items` of the songs Autoplay added. */
    autoplay?: number[];
}

export type RandomSource = () => number;

/**
 * Pure play queue. `items` is the play order the user sees: shuffling reorders it around the current track, and turning shuffle off restores the original order, which is kept in `original`.
 */
export class PlayQueue {
    private items: Track[] = [];
    private original: Track[] = [];
    private position = -1;
    private shuffled = false;
    private repeatMode: RepeatMode = 'off';
    /** What Autoplay added (a radio after the last track), kept apart so the queue can show it as its own section and drop it when Autoplay is turned off. */
    private readonly autoplayItems = new Set<Track>();
    private readonly listeners = new Set<() => void>();

    constructor(private readonly random: RandomSource = Math.random) {}

    get current(): Track | undefined {
        return this.items[this.position];
    }

    get index(): number {
        return this.position;
    }

    get tracks(): readonly Track[] {
        return this.items;
    }

    get shuffle(): boolean {
        return this.shuffled;
    }

    get repeat(): RepeatMode {
        return this.repeatMode;
    }

    get hasNext(): boolean {
        return this.nextIndex() !== undefined;
    }

    get hasPrevious(): boolean {
        return this.position > 0 || (this.repeatMode === 'all' && this.items.length > 1);
    }

    /** Called after each change of the list, the repeat mode or the shuffle: not when the position moves along it. */
    subscribe(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    isAutoplay(track: Track): boolean {
        return this.autoplayItems.has(track);
    }

    /** Replaces the queue and starts at `startIndex` of the given order, shuffled or not. */
    set(tracks: readonly Track[], startIndex = 0) {
        this.autoplayItems.clear();
        this.original = [...tracks];
        this.items = [...tracks];
        this.position = tracks.length ? Math.min(Math.max(startIndex, 0), tracks.length - 1) : -1;
        if (this.shuffled) {
            this.shuffleAroundCurrent();
        }
        this.emit();
    }

    /** What a prefetcher should resolve ahead of time. */
    peekNext(): Track | undefined {
        const next = this.nextIndex();
        return next === undefined ? undefined : this.items[next];
    }

    next(): Track | undefined {
        const next = this.nextIndex();
        if (next === undefined) {
            return undefined;
        }
        this.position = next;
        return this.current;
    }

    previous(): Track | undefined {
        if (this.position > 0) {
            this.position--;
        } else if (this.repeatMode === 'all' && this.items.length > 1) {
            this.position = this.items.length - 1;
        } else {
            return undefined;
        }
        return this.current;
    }

    jumpTo(index: number): Track | undefined {
        if (index < 0 || index >= this.items.length) {
            return undefined;
        }
        this.position = index;
        return this.current;
    }

    playNext(tracks: readonly Track[]) {
        this.insert(this.position + 1, tracks);
    }

    /** After what the user queued, before what Autoplay added. */
    append(tracks: readonly Track[]) {
        const firstAutoplay = this.items.findIndex((item) => this.autoplayItems.has(item));
        this.insert(firstAutoplay < 0 ? this.items.length : Math.max(firstAutoplay, this.position + 1), tracks);
    }

    appendAutoplay(tracks: readonly Track[]) {
        for (const track of tracks) {
            this.autoplayItems.add(track);
        }
        this.insert(this.items.length, tracks);
    }

    /** Drops what Autoplay added. The track that is playing stays, and stops being autoplay. */
    clearAutoplay() {
        if (!this.autoplayItems.size) {
            return;
        }
        const currentTrack = this.current;
        this.autoplayItems.delete(currentTrack as Track);
        const doomed = this.autoplayItems;
        this.items = this.items.filter((item) => !doomed.has(item));
        this.original = this.original.filter((item) => !doomed.has(item));
        this.position = currentTrack ? this.items.indexOf(currentTrack) : this.items.length ? 0 : -1;
        this.autoplayItems.clear();
        this.emit();
    }

    /** "Clear queue": what plays now stays, everything before and after it (Autoplay's tracks too) goes. */
    keepCurrent() {
        const currentTrack = this.current;
        this.items = currentTrack ? [currentTrack] : [];
        this.original = [...this.items];
        this.position = currentTrack ? 0 : -1;
        this.autoplayItems.clear();
        this.emit();
    }

    remove(index: number) {
        if (index < 0 || index >= this.items.length) {
            return;
        }
        const [removed] = this.items.splice(index, 1);
        this.autoplayItems.delete(removed);
        const originalIndex = this.original.indexOf(removed);
        if (originalIndex >= 0) {
            this.original.splice(originalIndex, 1);
        }
        if (index < this.position) {
            this.position--;
        } else if (index === this.position) {
            this.position = Math.min(this.position, this.items.length - 1);
        }
        this.emit();
    }

    move(from: number, to: number) {
        if (from < 0 || from >= this.items.length || to < 0 || to >= this.items.length || from === to) {
            return;
        }
        const currentTrack = this.current;
        const [moved] = this.items.splice(from, 1);
        this.items.splice(to, 0, moved);
        this.position = currentTrack ? this.items.indexOf(currentTrack) : this.position;
        this.emit();
    }

    setRepeat(mode: RepeatMode) {
        if (mode === this.repeatMode) {
            return;
        }
        this.repeatMode = mode;
        this.emit();
    }

    setShuffle(enabled: boolean) {
        if (enabled === this.shuffled) {
            return;
        }
        this.shuffled = enabled;
        if (enabled) {
            this.shuffleAroundCurrent();
        } else {
            const currentTrack = this.current;
            this.items = [...this.original];
            this.position = currentTrack ? Math.max(0, this.items.indexOf(currentTrack)) : this.items.length ? 0 : -1;
        }
        this.emit();
    }

    snapshot(): QueueSnapshot {
        const autoplay = this.items.flatMap((item, position) => (this.autoplayItems.has(item) ? [position] : []));
        return { items: [...this.items], index: this.position, shuffle: this.shuffled, repeat: this.repeatMode, ...(autoplay.length ? { autoplay } : {}) };
    }

    restore(snapshot: QueueSnapshot) {
        this.items = [...snapshot.items];
        this.original = [...snapshot.items];
        this.position = snapshot.index;
        this.shuffled = snapshot.shuffle;
        this.repeatMode = snapshot.repeat;
        this.autoplayItems.clear();
        for (const position of snapshot.autoplay ?? []) {
            if (this.items[position]) {
                this.autoplayItems.add(this.items[position]);
            }
        }
        this.emit();
    }

    private nextIndex(): number | undefined {
        if (!this.items.length) {
            return undefined;
        }
        if (this.repeatMode === 'one') {
            return this.position;
        }
        if (this.position + 1 < this.items.length) {
            return this.position + 1;
        }
        return this.repeatMode === 'all' ? 0 : undefined;
    }

    private insert(at: number, tracks: readonly Track[]) {
        if (!tracks.length) {
            return;
        }
        this.items.splice(at, 0, ...tracks);
        this.original.push(...tracks);
        if (this.position < 0) {
            this.position = 0;
        }
        this.emit();
    }

    private emit() {
        for (const listener of [...this.listeners]) {
            listener();
        }
    }

    /** Fisher-Yates on everything but the current track, which stays first so the song playing does not jump. */
    private shuffleAroundCurrent() {
        const currentTrack = this.current;
        const rest = this.items.filter((track) => track !== currentTrack);
        for (let cursor = rest.length - 1; cursor > 0; cursor--) {
            const swap = Math.floor(this.random() * (cursor + 1));
            [rest[cursor], rest[swap]] = [rest[swap], rest[cursor]];
        }
        this.items = currentTrack ? [currentTrack, ...rest] : rest;
        this.position = currentTrack ? 0 : this.items.length ? 0 : -1;
    }
}
