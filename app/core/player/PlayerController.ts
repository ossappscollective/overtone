import type { Track } from '../model/types';
import { PlayQueue, type QueueSnapshot, type RepeatMode } from '../queue/PlayQueue';
import type { ResolvedPlayback } from '../unify/playback';
import type { AudioEngine, EngineStatus } from './AudioEngine';

/** Where the queue came from: the header of Now playing and the label of the queue's "next" section. */
export interface QueueContext {
    kind: 'album' | 'playlist' | 'artist' | 'mix' | 'search' | 'library';
    title: string;
}

export type PlayerStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';

export interface PlayerState {
    status: PlayerStatus;
    track?: Track;
    /** The source that actually plays, which is not the first of the track's refs when a fallback happened. */
    playing?: ResolvedPlayback;
    positionMs: number;
    durationMs: number;
    canNext: boolean;
    canPrevious: boolean;
    shuffle: boolean;
    repeat: RepeatMode;
    /** Autoplay is on: a radio of the last track is added to the queue. */
    autoplay: boolean;
    /** The current track is the last one to play: the next one loads paused when it ends. */
    pauseAfter: boolean;
    context?: QueueContext;
    error?: string;
}

export interface ResolveOptions {
    /** The copy of this device that played failed: stream instead. */
    skipLocalCopy?: boolean;
}

export type ResolveTrack = (track: Track, options?: ResolveOptions) => Promise<ResolvedPlayback>;

export interface ControllerOptions {
    /** A previous press past this point restarts the track instead of going back. */
    restartThresholdMs?: number;
    /** Resolved streams expiring within this margin are resolved again. */
    expiryMarginMs?: number;
    now?: () => number;
    /** A track was left (skipped, ended, replaced, stopped) after `listenedMs` of it played: the play history takes it from here. */
    onListened?: (track: Track, listenedMs: number) => void;
    /** A track began to play (loaded, or taken over gaplessly): scrobblers say "playing now". */
    onStarted?: (track: Track) => void;
    /** Tracks to queue after the last one when Autoplay is on, from a seed (the radio of the hub). */
    autoplay?: (seed: Track) => Promise<readonly Track[]>;
    /** A track the user turned away (explicit with the filter on, a blocked artist or track): skipped on purpose, never preloaded. */
    isBlocked?: (track: Track) => boolean;
    /** Whether the next track is resolved and preloaded while the current one plays. Read at each track. */
    prefetch?: () => boolean;
}

interface Prefetched {
    track: Track;
    playback: ResolvedPlayback;
}

/**
 * Drives the queue through an `AudioEngine`: resolves each track right before it plays (urls expire), prefetches the next one, retries once with a fresh stream when the engine fails mid-track, and skips a track no source can play.
 */
// a native engine may hand back something that is not a number (a Java long wrapper): the UI divides and formats it
const finiteMs = (value: number) => (Number.isFinite(value) && value > 0 ? value : 0);

export class PlayerController {
    readonly queue: PlayQueue;
    private state: PlayerState;
    private readonly listeners = new Set<(state: PlayerState) => void>();
    private generation = 0;
    private prefetched?: Prefetched;
    private retriedGeneration = -1;
    private readonly restartThresholdMs: number;
    private readonly expiryMarginMs: number;
    private readonly now: () => number;
    private readonly onListened?: (track: Track, listenedMs: number) => void;
    private readonly onStarted?: (track: Track) => void;
    private readonly autoplaySource?: (seed: Track) => Promise<readonly Track[]>;
    private readonly isBlocked?: (track: Track) => boolean;
    private readonly prefetchEnabled: () => boolean;
    private autoplayEnabled = false;
    private pauseAfter = false;
    /** After `restore`: nothing is loaded yet, the first play loads the track and starts it here. */
    private resumeAtMs?: number;
    /** A track loaded paused by "Pause after current": it is reported as started when the user plays it. */
    private pendingStart?: Track;
    private context?: QueueContext;
    private autoplaySeed?: Track;
    /** The track being listened to, until it is reported once. */
    private listening?: Track;
    /** True while the controller edits its own queue, which it follows by hand (`playQueue`, `restore`). */
    private editing = false;

    constructor(
        private readonly engine: AudioEngine,
        private readonly resolve: ResolveTrack,
        options: ControllerOptions = {},
        queue = new PlayQueue()
    ) {
        this.queue = queue;
        this.restartThresholdMs = options.restartThresholdMs ?? 3000;
        this.expiryMarginMs = options.expiryMarginMs ?? 60_000;
        this.now = options.now ?? Date.now;
        this.onListened = options.onListened;
        this.onStarted = options.onStarted;
        this.autoplaySource = options.autoplay;
        this.isBlocked = options.isBlocked;
        this.prefetchEnabled = options.prefetch ?? (() => true);
        this.state = this.snapshotState('idle');
        this.queue.subscribe(() => this.onQueueChanged());
        engine.setListener({
            onStatus: (status) => this.onEngineStatus(status),
            onEnded: () => void this.onTrackEnded(),
            onAdvanced: () => this.onAdvanced(),
            onError: (error) => void this.onEngineError(error)
        });
    }

    get current(): PlayerState {
        return { ...this.state, positionMs: this.resumeAtMs ?? finiteMs(this.engine.positionMs), durationMs: finiteMs(this.engine.durationMs) || this.state.durationMs };
    }

    subscribe(listener: (state: PlayerState) => void): () => void {
        this.listeners.add(listener);
        listener(this.current);
        return () => this.listeners.delete(listener);
    }

    async playQueue(tracks: readonly Track[], startIndex = 0, context?: QueueContext) {
        this.context = context;
        this.editing = true;
        this.queue.set(tracks, startIndex);
        this.editing = false;
        await this.playCurrent();
    }

    /** "Clear queue": the playing track goes on, nothing else stays. */
    clearQueue() {
        this.queue.keepCurrent();
    }

    /** The playing track is the last one before a pause: the engine must not hand over to the next one by itself, so its preload goes. */
    setPauseAfterCurrent(enabled: boolean) {
        const next = enabled && this.state.track !== undefined;
        if (next === this.pauseAfter) {
            return;
        }
        this.pauseAfter = next;
        if (next) {
            this.prefetched = undefined;
            this.engine.clearPreload?.();
        } else {
            void this.prefetchNext(this.generation);
        }
        this.setState({});
    }

    /** Drag and drop in the queue sheet: the playing track stays, the preload follows what is next now. */
    moveInQueue(from: number, to: number) {
        this.queue.move(from, to);
    }

    /** Removes an item. When it is the playing one, the track that followed starts (or the player stops). */
    async removeFromQueue(index: number) {
        const playingRemoved = index === this.queue.index && this.state.track !== undefined;
        if (playingRemoved) {
            this.editing = true;
        }
        this.queue.remove(index);
        this.editing = false;
        if (playingRemoved) {
            await this.playCurrent();
        }
    }

    setAutoplay(enabled: boolean) {
        if (enabled === this.autoplayEnabled) {
            return;
        }
        this.autoplayEnabled = enabled;
        if (enabled) {
            void this.fillAutoplay();
        } else {
            this.queue.clearAutoplay();
        }
        this.setState({});
    }

    async playAt(index: number) {
        if (this.queue.jumpTo(index)) {
            await this.playCurrent();
        }
    }

    async play() {
        if (this.resumeAtMs !== undefined && this.state.status === 'paused') {
            await this.playCurrent(true, this.resumeAtMs);
        } else if (this.state.status === 'paused') {
            await this.engine.play();
            this.startPending();
            this.setState({ status: 'playing' });
        } else if (this.state.status === 'idle' || this.state.status === 'error') {
            await this.playCurrent();
        }
    }

    async pause() {
        if (this.state.status === 'playing') {
            await this.engine.pause();
            this.setState({ status: 'paused' });
        }
    }

    async toggle() {
        if (this.state.status === 'playing' || this.state.status === 'loading') {
            await this.pause();
        } else {
            await this.play();
        }
    }

    async next() {
        if (this.queue.next()) {
            await this.playCurrent();
        } else {
            await this.stop();
        }
    }

    async previous() {
        if (this.engine.positionMs > this.restartThresholdMs || !this.queue.hasPrevious) {
            await this.seek(0);
            return;
        }
        if (this.queue.previous()) {
            await this.playCurrent();
        }
    }

    async seek(positionMs: number) {
        if (this.resumeAtMs !== undefined) {
            this.resumeAtMs = Math.max(0, positionMs);
            this.setState({});
            return;
        }
        await this.engine.seekTo(Math.max(0, positionMs));
        this.setState({});
    }

    async stop() {
        this.generation++;
        this.pauseAfter = false;
        this.pendingStart = undefined;
        this.resumeAtMs = undefined;
        this.endListen(finiteMs(this.engine.positionMs));
        await this.engine.stop();
        this.setState({ ...this.snapshotState('idle'), track: undefined, playing: undefined, positionMs: 0, durationMs: 0 });
    }

    setShuffle(enabled: boolean) {
        this.queue.setShuffle(enabled);
    }

    setRepeat(mode: RepeatMode) {
        this.queue.setRepeat(mode);
    }

    /** The queue of the last session, paused on its track: loaded only when the user plays it. */
    restore(snapshot: QueueSnapshot, positionMs = 0, context?: QueueContext) {
        this.editing = true;
        this.queue.restore(snapshot);
        this.editing = false;
        this.context = context;
        this.resumeAtMs = positionMs;
        this.setState({ track: this.queue.current, status: 'paused' });
    }

    private snapshotState(status: PlayerStatus): PlayerState {
        return {
            status,
            track: this.queue.current,
            playing: this.state?.playing,
            positionMs: 0,
            durationMs: this.queue.current?.durationMs ?? 0,
            canNext: this.queue.hasNext,
            canPrevious: this.queue.hasPrevious || this.engine?.positionMs > 0,
            shuffle: this.queue.shuffle,
            repeat: this.queue.repeat,
            autoplay: this.autoplayEnabled,
            pauseAfter: this.pauseAfter,
            context: this.context
        };
    }

    private setState(patch: Partial<PlayerState>) {
        this.state = { ...this.state, canNext: this.queue.hasNext, canPrevious: this.queue.hasPrevious, shuffle: this.queue.shuffle, repeat: this.queue.repeat, autoplay: this.autoplayEnabled, pauseAfter: this.pauseAfter, context: this.context, ...patch };
        const snapshot = this.current;
        for (const listener of this.listeners) {
            listener(snapshot);
        }
    }

    /** Loads and starts the queue's current track (loaded paused after "Pause after current"). A newer call makes an older one that is still resolving give up. */
    private async playCurrent(autoPlay = true, startAtMs?: number): Promise<void> {
        this.resumeAtMs = undefined;
        const track = this.firstPlayable();
        if (!track) {
            await this.stop();
            return;
        }
        const generation = ++this.generation;
        this.pauseAfter = false;
        this.pendingStart = undefined;
        this.endListen(finiteMs(this.engine.positionMs));
        this.setState({ status: 'loading', track, playing: undefined, durationMs: track.durationMs, error: undefined });
        try {
            const playback = await this.takePrefetched(track) ?? (await this.resolve(track));
            if (generation !== this.generation) {
                return;
            }
            await this.engine.load(playback.stream, startAtMs === undefined ? { autoPlay } : { autoPlay, startAtMs });
            if (generation !== this.generation) {
                return;
            }
            if (autoPlay) {
                this.listening = track;
                this.onStarted?.(track);
            } else {
                this.pendingStart = track;
            }
            this.setState({ status: autoPlay ? 'playing' : 'paused', playing: playback });
            void this.prefetchNext(generation);
            void this.fillAutoplay();
        } catch (error) {
            if (generation !== this.generation) {
                return;
            }
            await this.skipUnplayable(track, error);
        }
    }

    /** The current track, or the first one after it that is not turned away: the queue moves over the blocked ones. At most one lap, so a blocked queue on repeat ends. */
    private firstPlayable(): Track | undefined {
        let track = this.queue.current;
        for (let steps = this.queue.tracks.length; track && this.isBlocked?.(track) && steps > 0; steps--) {
            track = this.queue.next();
        }
        return track && !this.isBlocked?.(track) ? track : undefined;
    }

    private async takePrefetched(track: Track): Promise<ResolvedPlayback | undefined> {
        const candidate = this.prefetched;
        this.prefetched = undefined;
        if (candidate && candidate.track === track && (candidate.playback.stream.expiresAt ?? Infinity) - this.now() > this.expiryMarginMs) {
            return candidate.playback;
        }
        return undefined;
    }

    private async prefetchNext(generation: number) {
        const next = this.queue.peekNext();
        if (!next || next === this.queue.current) {
            return;
        }
        if (!this.prefetchEnabled() || this.pauseAfter || this.isBlocked?.(next)) {
            this.engine.clearPreload?.();
            return;
        }
        try {
            const playback = await this.resolve(next);
            if (generation !== this.generation) {
                return;
            }
            this.prefetched = { track: next, playback };
            await this.engine.preload(playback.stream);
        } catch {
            // a failed prefetch only means the track is resolved when its turn comes
        }
    }

    private async skipUnplayable(track: Track, error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        this.setState({ status: 'error', error: message });
        if (this.queue.hasNext && this.queue.peekNext() !== track) {
            await this.next();
        }
    }

    private onEngineStatus(status: EngineStatus) {
        if (status === 'playing' && this.state.status === 'loading') {
            this.setState({ status: 'playing' });
        }
    }

    /** The engine already plays the track that was preloaded: only the queue and the state follow. */
    private onAdvanced() {
        const preloaded = this.prefetched;
        if (!preloaded || !this.queue.next() || this.queue.current !== preloaded.track) {
            return;
        }
        this.prefetched = undefined;
        const generation = ++this.generation;
        this.retriedGeneration = -1;
        this.endListen(this.state.track?.durationMs ?? 0);
        this.listening = preloaded.track;
        this.onStarted?.(preloaded.track);
        this.setState({ status: 'playing', track: preloaded.track, playing: preloaded.playback, durationMs: preloaded.track.durationMs, error: undefined });
        void this.prefetchNext(generation);
        void this.fillAutoplay();
    }

    private startPending() {
        const track = this.pendingStart;
        this.pendingStart = undefined;
        if (track && track === this.state.track) {
            this.listening = track;
            this.onStarted?.(track);
        }
    }

    private endListen(listenedMs: number) {
        const track = this.listening;
        this.listening = undefined;
        if (track) {
            this.onListened?.(track, listenedMs);
        }
    }

    /** The queue changed under the player (a drag, a removal, "Play next" from a menu): what is preloaded must be the track that follows now. */
    private onQueueChanged() {
        if (this.editing || !this.state.track) {
            return;
        }
        if (this.queue.peekNext() !== this.prefetched?.track) {
            this.prefetched = undefined;
            if (this.queue.peekNext() && this.queue.peekNext() !== this.queue.current) {
                void this.prefetchNext(this.generation);
            } else {
                this.engine.clearPreload?.();
            }
        }
        this.setState({});
    }

    /** Autoplay: the radio of the last track goes after it, once per track. */
    private async fillAutoplay() {
        const seed = this.queue.current;
        if (!this.autoplayEnabled || !this.autoplaySource || !seed || this.queue.repeat !== 'off' || this.queue.hasNext || this.autoplaySeed === seed) {
            return;
        }
        this.autoplaySeed = seed;
        try {
            const radio = await this.autoplaySource(seed);
            if (!this.autoplayEnabled || this.queue.current !== seed) {
                return;
            }
            const held = new Set(this.queue.tracks.flatMap((item) => item.refs.map((ref) => `${ref.source}:${ref.id}`)));
            const fresh = radio.filter((item) => !item.refs.some((ref) => held.has(`${ref.source}:${ref.id}`)));
            this.queue.appendAutoplay(fresh);
        } catch {
            // the radio is a bonus: the queue simply ends where it did
        }
    }

    private async onTrackEnded() {
        this.endListen(this.state.track?.durationMs ?? 0);
        if (!this.queue.hasNext) {
            await this.stop();
        } else if (this.pauseAfter && this.queue.next()) {
            await this.playCurrent(false);
        } else {
            await this.next();
        }
    }

    /** One retry per track with a fresh stream (an expired url is the usual cause), from where it stopped. A second failure moves on. */
    private async onEngineError(error: Error) {
        const track = this.queue.current;
        if (!track) {
            return;
        }
        const generation = this.generation;
        if (this.retriedGeneration !== generation) {
            this.retriedGeneration = generation;
            const startAtMs = this.engine.positionMs;
            const failedCopy = this.state.playing?.copy !== undefined;
            try {
                const playback = await this.resolve(track, failedCopy ? { skipLocalCopy: true } : undefined);
                if (generation !== this.generation) {
                    return;
                }
                await this.engine.load(playback.stream, { autoPlay: true, startAtMs });
                this.setState({ status: 'playing', playing: playback });
                return;
            } catch {
                // falls through to skipping
            }
        }
        await this.skipUnplayable(track, error);
    }
}
