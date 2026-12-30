import { describe, expect, it } from 'vitest';
import { track } from '../testkit';
import type { StreamInfo } from '../source';
import type { Track } from '../model/types';
import type { ResolvedPlayback } from '../unify/playback';
import type { AudioEngine, EngineListener } from './AudioEngine';
import { type ControllerOptions, PlayerController } from './PlayerController';

class FakeEngine implements AudioEngine {
    readonly capabilities = { headers: true, hls: true, gapless: false };
    positionMs = 0;
    durationMs = 0;
    loaded: StreamInfo[] = [];
    loadOptions: { startAtMs?: number }[] = [];
    preloaded: StreamInfo[] = [];
    calls: string[] = [];
    cleared = 0;
    private listener?: EngineListener;

    setListener(listener: EngineListener) {
        this.listener = listener;
    }
    async load(stream: StreamInfo, options: { autoPlay: boolean; startAtMs?: number }) {
        this.loaded.push(stream);
        this.loadOptions.push(options);
    }
    async preload(stream: StreamInfo) {
        this.preloaded.push(stream);
    }
    clearPreload() {
        this.cleared++;
    }
    async play() {
        this.calls.push('play');
    }
    async pause() {
        this.calls.push('pause');
    }
    async stop() {
        this.calls.push('stop');
    }
    async seekTo(positionMs: number) {
        this.positionMs = positionMs;
        this.calls.push(`seek:${positionMs}`);
    }
    setVolume() {}
    async dispose() {}
    end() {
        this.listener?.onEnded();
    }
    advance() {
        this.listener?.onAdvanced();
    }
    fail(error = new Error('decode')) {
        this.listener?.onError(error);
    }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(resolveImpl?: (title: string) => Promise<ResolvedPlayback>, options: ControllerOptions = {}) {
    const engine = new FakeEngine();
    const resolved: string[] = [];
    const controller = new PlayerController(engine, async (item) => {
        resolved.push(item.title);
        if (resolveImpl) {
            return resolveImpl(item.title);
        }
        return { ref: item.refs[0], stream: { url: `u://${item.title}`, kind: 'progressive', expiresAt: Date.now() + 3_600_000 }, skipped: [] };
    }, options);
    const songs = ['a', 'b', 'c'].map((title) => track('tidal', title, 'x'));
    return { engine, controller, resolved, songs };
}

describe('PlayerController gapless', () => {
    it('follows the engine when the preloaded track takes over, without loading', async () => {
        const { engine, controller, songs } = setup();
        await controller.playQueue(songs);
        await flush();
        engine.advance();
        await flush();
        expect(controller.current.track?.title).toBe('b');
        expect(engine.loaded.map((stream) => stream.url)).toEqual(['u://a']);
        expect(engine.preloaded.map((stream) => stream.url)).toEqual(['u://b', 'u://c']);
    });

    it('ignores an advance it never preloaded', async () => {
        const { engine, controller, songs } = setup();
        await controller.playQueue(songs, 2);
        await flush();
        engine.advance();
        await flush();
        expect(controller.current.track?.title).toBe('c');
    });
});

describe('PlayerController', () => {
    it('resolves and loads the track, then prefetches the next one', async () => {
        const { engine, controller, resolved, songs } = setup();
        await controller.playQueue(songs);
        await flush();
        expect(controller.current.status).toBe('playing');
        expect(engine.loaded.map((stream) => stream.url)).toEqual(['u://a']);
        expect(resolved).toEqual(['a', 'b']);
        expect(engine.preloaded.map((stream) => stream.url)).toEqual(['u://b']);
    });

    it('uses the prefetched stream when advancing, without resolving again', async () => {
        const { engine, controller, resolved, songs } = setup();
        await controller.playQueue(songs);
        await flush();
        engine.end();
        await flush();
        expect(controller.current.track?.title).toBe('b');
        expect(engine.loaded.map((stream) => stream.url)).toEqual(['u://a', 'u://b']);
        expect(resolved.filter((title) => title === 'b')).toHaveLength(1);
    });

    it('resolves again when the prefetched stream is about to expire', async () => {
        const { engine, controller, resolved, songs } = setup(async (title) => ({ ref: songs[0].refs[0], stream: { url: `u://${title}`, kind: 'progressive', expiresAt: Date.now() + 1000 }, skipped: [] }));
        await controller.playQueue(songs);
        await flush();
        engine.end();
        await flush();
        expect(resolved.filter((title) => title === 'b')).toHaveLength(2);
    });

    it('stops at the end of the queue', async () => {
        const { engine, controller, songs } = setup();
        await controller.playQueue(songs, 2);
        await flush();
        engine.end();
        await flush();
        expect(controller.current.status).toBe('idle');
        expect(engine.calls).toContain('stop');
    });

    it('goes back only near the start, otherwise restarts the track', async () => {
        const { engine, controller, songs } = setup();
        await controller.playQueue(songs, 1);
        await flush();
        engine.positionMs = 10_000;
        await controller.previous();
        expect(controller.current.track?.title).toBe('b');
        expect(engine.calls).toContain('seek:0');
        engine.positionMs = 500;
        await controller.previous();
        await flush();
        expect(controller.current.track?.title).toBe('a');
    });

    it('retries once with a fresh stream after an engine error, from the same position', async () => {
        const { engine, controller, resolved, songs } = setup();
        await controller.playQueue(songs);
        await flush();
        engine.positionMs = 42_000;
        engine.fail();
        await flush();
        expect(resolved.filter((title) => title === 'a')).toHaveLength(2);
        expect(engine.loadOptions[1].startAtMs).toBe(42_000);
        expect(controller.current.track?.title).toBe('a');
    });

    it('skips a track whose sources are all gone and plays the next', async () => {
        const { engine, controller, songs } = setup(async (title) => {
            if (title === 'a') {
                throw new Error('no source');
            }
            return { ref: songs[1].refs[0], stream: { url: `u://${title}`, kind: 'progressive' }, skipped: [] };
        });
        await controller.playQueue(songs);
        await flush();
        expect(controller.current.track?.title).toBe('b');
        expect(engine.loaded.map((stream) => stream.url)).toEqual(['u://b']);
    });

    it('lets a newer play win over a slow earlier resolve', async () => {
        const releases: (() => void)[] = [];
        const { engine, controller, songs } = setup(
            (title) =>
                new Promise((resolve) => {
                    releases.push(() => resolve({ ref: songs[0].refs[0], stream: { url: `u://${title}`, kind: 'progressive' }, skipped: [] }));
                })
        );
        const first = controller.playQueue(songs, 0);
        const second = controller.playQueue(songs, 2);
        await flush();
        releases.forEach((release) => release());
        await Promise.all([first, second]);
        await flush();
        expect(engine.loaded.map((stream) => stream.url)).toEqual(['u://c']);
    });

    it('pauses and resumes through the engine', async () => {
        const { engine, controller, songs } = setup();
        await controller.playQueue(songs);
        await controller.toggle();
        expect(controller.current.status).toBe('paused');
        await controller.toggle();
        expect(controller.current.status).toBe('playing');
        expect(engine.calls).toEqual(['pause', 'play']);
    });
});

describe('PlayerController position', () => {
    it('keeps position and duration finite when the engine reports a value that is not a number', async () => {
        const { engine, controller, songs } = setup();
        await controller.playQueue(songs, 0);
        engine.positionMs = Number.NaN;
        engine.durationMs = Number.NaN;
        expect(controller.current.positionMs).toBe(0);
        expect(controller.current.durationMs).toBe(songs[0].durationMs);
    });
});

describe('PlayerController queue edits', () => {
    const titlesOf = (controller: PlayerController) => controller.queue.tracks.map((item) => item.title).join('');

    it('preloads the track that became next after a reorder, so gapless plays it', async () => {
        const { engine, controller, songs } = setup();
        await controller.playQueue(songs);
        await flush();
        controller.moveInQueue(2, 1);
        await flush();
        expect(titlesOf(controller)).toBe('acb');
        expect(engine.preloaded.map((stream) => stream.url)).toEqual(['u://b', 'u://c']);
        engine.advance();
        await flush();
        expect(controller.current.track?.title).toBe('c');
        expect(engine.loaded).toHaveLength(1);
    });

    it('drops the preload when the next track is removed and nothing follows', async () => {
        const { engine, controller, songs } = setup();
        await controller.playQueue(songs.slice(0, 2));
        await flush();
        controller.removeFromQueue(1);
        await flush();
        expect(engine.cleared).toBe(1);
        expect(controller.current.canNext).toBe(false);
    });

    it('removing the track that plays moves on to the one that followed it', async () => {
        const { engine, controller, songs } = setup();
        await controller.playQueue(songs);
        await flush();
        await controller.removeFromQueue(0);
        await flush();
        expect(controller.current.track?.title).toBe('b');
        expect(titlesOf(controller)).toBe('bc');
        expect(engine.loaded.map((stream) => stream.url)).toEqual(['u://a', 'u://b']);
    });

    it('removing the only track that plays stops', async () => {
        const { controller, songs } = setup();
        await controller.playQueue([songs[0]]);
        await flush();
        await controller.removeFromQueue(0);
        expect(controller.current.status).toBe('idle');
        expect(controller.current.track).toBeUndefined();
    });

    it('removing a track before the playing one keeps it playing', async () => {
        const { engine, controller, songs } = setup();
        await controller.playQueue(songs, 2);
        await flush();
        await controller.removeFromQueue(0);
        expect(controller.current.track?.title).toBe('c');
        expect(engine.loaded).toHaveLength(1);
    });

    it('follows an edit made on the queue itself (the context menu does that)', async () => {
        const { engine, controller, songs } = setup();
        await controller.playQueue(songs);
        await flush();
        controller.queue.playNext([track('tidal', 'z', 'x')]);
        await flush();
        expect(engine.preloaded.map((stream) => stream.url)).toEqual(['u://b', 'u://z']);
    });

    it('does not resolve anything for a queue replaced by playQueue until it plays', async () => {
        const { resolved, controller, songs } = setup();
        await controller.playQueue(songs);
        await flush();
        expect(resolved).toEqual(['a', 'b']);
    });
});

describe('PlayerController track starts', () => {
    it('reports each track once it plays, including one that took over gaplessly', async () => {
        const started: string[] = [];
        const { engine, controller, songs } = setup(undefined, { onStarted: (item) => started.push(item.title) });
        await controller.playQueue(songs);
        await flush();
        expect(started).toEqual(['a']);
        engine.advance();
        await flush();
        expect(started).toEqual(['a', 'b']);
        await controller.next();
        expect(started).toEqual(['a', 'b', 'c']);
    });

    it('does not report a track that could not load', async () => {
        const started: string[] = [];
        const { controller, songs } = setup(async () => Promise.reject(new Error('gone')), { onStarted: (item) => started.push(item.title) });
        await controller.playQueue(songs.slice(0, 1));
        await flush();
        expect(started).toEqual([]);
    });
});

describe('PlayerController listening history', () => {
    function withHistory() {
        const listens: string[] = [];
        const setupResult = setup(undefined, { onListened: (item, listenedMs) => listens.push(`${item.title}:${listenedMs}`) });
        return { ...setupResult, listens };
    }

    it('reports a skipped track with the time it played', async () => {
        const { engine, controller, songs, listens } = withHistory();
        await controller.playQueue(songs);
        await flush();
        engine.positionMs = 42_000;
        await controller.next();
        expect(listens).toEqual(['a:42000']);
    });

    it('reports a track that ended as played to its end', async () => {
        const { engine, controller, songs, listens } = withHistory();
        await controller.playQueue(songs);
        await flush();
        engine.positionMs = 5_000;
        engine.end();
        await flush();
        expect(listens).toEqual(['a:200000']);
        expect(controller.current.track?.title).toBe('b');
    });

    it('reports the track a gapless advance left behind, once', async () => {
        const { engine, controller, songs, listens } = withHistory();
        await controller.playQueue(songs);
        await flush();
        engine.advance();
        await flush();
        expect(listens).toEqual(['a:200000']);
    });

    it('reports on stop and when a new queue replaces the playing one, and never twice for one play', async () => {
        const { engine, controller, songs, listens } = withHistory();
        await controller.playQueue(songs);
        await flush();
        engine.positionMs = 31_000;
        await controller.playQueue([songs[2]]);
        await flush();
        engine.positionMs = 9_000;
        await controller.stop();
        await controller.stop();
        expect(listens).toEqual(['a:31000', 'c:9000']);
    });

    it('does not report a restart of the same track by Previous', async () => {
        const { engine, controller, songs, listens } = withHistory();
        await controller.playQueue(songs);
        await flush();
        engine.positionMs = 20_000;
        await controller.previous();
        expect(listens).toEqual([]);
    });
});

describe('PlayerController autoplay', () => {
    const radio = ['r1', 'r2'].map((title) => track('tidal', title, 'x'));
    const withRadio = () => {
        const seeds: string[] = [];
        const setupResult = setup(undefined, {
            autoplay: async (seed) => {
                seeds.push(seed.title);
                return radio;
            }
        });
        return { ...setupResult, seeds };
    };

    it('adds the radio of the last track when turned on, marked as autoplay', async () => {
        const { controller, songs, seeds } = withRadio();
        await controller.playQueue([songs[0]]);
        await flush();
        controller.setAutoplay(true);
        await flush();
        expect(seeds).toEqual(['a']);
        expect(controller.current.autoplay).toBe(true);
        expect(controller.queue.tracks.map((item) => controller.queue.isAutoplay(item))).toEqual([false, true, true]);
        expect(controller.current.canNext).toBe(true);
    });

    it('waits for the last track before asking for a radio, and asks once per track', async () => {
        const { engine, controller, songs, seeds } = withRadio();
        controller.setAutoplay(true);
        await controller.playQueue(songs.slice(0, 2));
        await flush();
        expect(seeds).toEqual([]);
        engine.advance();
        await flush();
        expect(seeds).toEqual(['b']);
        expect(controller.queue.tracks.map((item) => item.title).join('')).toBe('abr1r2');
    });

    it('turning it off removes what it added and keeps the rest', async () => {
        const { controller, songs } = withRadio();
        await controller.playQueue([songs[0]]);
        controller.setAutoplay(true);
        await flush();
        controller.setAutoplay(false);
        expect(controller.queue.tracks.map((item) => item.title).join('')).toBe('a');
        expect(controller.current.autoplay).toBe(false);
    });

    it('skips radio tracks the queue already holds', async () => {
        const held = track('tidal', 'a', 'x');
        const { controller } = setup(undefined, { autoplay: async () => [{ ...held }, radio[0]] });
        await controller.playQueue([held]);
        controller.setAutoplay(true);
        await flush();
        expect(controller.queue.tracks.map((item) => item.title).join('')).toBe('ar1');
    });

    it('does not ask when the queue repeats', async () => {
        const { controller, songs, seeds } = withRadio();
        controller.setRepeat('all');
        await controller.playQueue([songs[0]]);
        controller.setAutoplay(true);
        await flush();
        expect(seeds).toEqual([]);
    });
});

describe('PlayerController queue origin', () => {
    it('remembers where the queue came from until another queue replaces it', async () => {
        const { controller, songs } = setup();
        await controller.playQueue(songs, 0, { kind: 'album', title: 'Harbour Lights' });
        expect(controller.current.context).toEqual({ kind: 'album', title: 'Harbour Lights' });
        await controller.playQueue(songs);
        expect(controller.current.context).toBeUndefined();
    });
});

describe('PlayerController local copies', () => {
    const copyPlayback = (item: Track): ResolvedPlayback => ({ ref: { source: 'local', id: 'file-1', origin: 'tidal' }, stream: { url: '/music/a.flac', kind: 'progressive' }, skipped: [], copy: 'downloaded' });

    it('streams on the retry when the failing stream was a local copy', async () => {
        const engine = new FakeEngine();
        const asked: (boolean | undefined)[] = [];
        const [song] = [track('tidal', 'a', 'x')];
        const controller = new PlayerController(engine, async (item, options) => {
            asked.push(options?.skipLocalCopy);
            return options?.skipLocalCopy ? { ref: item.refs[0], stream: { url: 'tidal://a', kind: 'hls' }, skipped: [] } : copyPlayback(item);
        });
        await controller.playQueue([song]);
        await flush();
        expect(controller.current.playing?.copy).toBe('downloaded');
        engine.fail();
        await flush();
        expect(asked).toEqual([undefined, true]);
        expect(engine.loaded.map((stream) => stream.url)).toEqual(['/music/a.flac', 'tidal://a']);
        expect(controller.current.playing?.copy).toBeUndefined();
    });

    it('does not ask to skip the copy when the failing stream was a remote one', async () => {
        const engine = new FakeEngine();
        const asked: (boolean | undefined)[] = [];
        const controller = new PlayerController(engine, async (item, options) => {
            asked.push(options?.skipLocalCopy);
            return { ref: item.refs[0], stream: { url: 'tidal://a', kind: 'hls' }, skipped: [] };
        });
        await controller.playQueue([track('tidal', 'a', 'x')]);
        await flush();
        engine.fail();
        await flush();
        expect(asked).toEqual([undefined, undefined]);
    });
});

describe('PlayerController content rules', () => {
    const blockedTitles = (...titles: string[]) => ({ isBlocked: (item: Track) => titles.includes(item.title) });

    it('skips a blocked track at the start of the queue', async () => {
        const { engine, controller, songs } = setup(undefined, blockedTitles('a'));
        await controller.playQueue(songs);
        await flush();
        expect(controller.current.track?.title).toBe('b');
        expect(engine.loaded.map((stream) => stream.url)).toEqual(['u://b']);
    });

    it('never preloads a blocked track and moves over it when the track ends', async () => {
        const { engine, controller, resolved, songs } = setup(undefined, blockedTitles('b'));
        await controller.playQueue(songs);
        await flush();
        expect(engine.preloaded).toEqual([]);
        engine.end();
        await flush();
        expect(controller.current.track?.title).toBe('c');
        expect(resolved).not.toContain('b');
    });

    it('stops when everything that is left is blocked', async () => {
        const { engine, controller, songs } = setup(undefined, blockedTitles('b', 'c'));
        await controller.playQueue(songs);
        await flush();
        engine.end();
        await flush();
        expect(controller.current.status).toBe('idle');
    });

    it('does not loop on a queue that is blocked entirely and repeats', async () => {
        const { controller, songs } = setup(undefined, blockedTitles('a', 'b', 'c'));
        controller.setRepeat('all');
        await controller.playQueue(songs);
        await flush();
        expect(controller.current.status).toBe('idle');
    });

    it('prefetches nothing when prefetch is off', async () => {
        const { engine, controller, resolved, songs } = setup(undefined, { prefetch: () => false });
        await controller.playQueue(songs);
        await flush();
        expect(resolved).toEqual(['a']);
        expect(engine.preloaded).toEqual([]);
        engine.end();
        await flush();
        expect(controller.current.track?.title).toBe('b');
        expect(engine.loaded.map((stream) => stream.url)).toEqual(['u://a', 'u://b']);
    });
});

describe('PlayerController clear queue', () => {
    it('keeps the playing track and drops the rest, with its preload', async () => {
        const { engine, controller, songs } = setup();
        await controller.playQueue(songs, 1);
        await flush();
        controller.clearQueue();
        await flush();
        expect(controller.queue.tracks.map((item) => item.title)).toEqual(['b']);
        expect(controller.current.status).toBe('playing');
        expect(controller.current.canNext).toBe(false);
        expect(engine.loaded).toHaveLength(1);
        expect(engine.cleared).toBe(1);
    });
});

describe('PlayerController pause after current', () => {
    it('loads the next track paused when the current one ends, once', async () => {
        const { engine, controller, songs } = setup();
        await controller.playQueue(songs);
        await flush();
        controller.setPauseAfterCurrent(true);
        expect(controller.current.pauseAfter).toBe(true);
        engine.end();
        await flush();
        expect(controller.current.track?.title).toBe('b');
        expect(controller.current.status).toBe('paused');
        expect(controller.current.pauseAfter).toBe(false);
        expect(engine.loaded.map((stream) => stream.url)).toEqual(['u://a', 'u://b']);
        expect(engine.loadOptions[1].autoPlay).toBe(false);
        await controller.play();
        expect(controller.current.status).toBe('playing');
        engine.end();
        await flush();
        expect(controller.current.track?.title).toBe('c');
        expect(engine.loadOptions[2].autoPlay).toBe(true);
    });

    it('drops the preload so the engine does not hand over by itself, and preloads again when switched off', async () => {
        const { engine, controller, songs } = setup();
        await controller.playQueue(songs);
        await flush();
        controller.setPauseAfterCurrent(true);
        await flush();
        expect(engine.cleared).toBe(1);
        controller.setPauseAfterCurrent(false);
        await flush();
        expect(engine.preloaded.map((stream) => stream.url)).toEqual(['u://b', 'u://b']);
        expect(controller.current.pauseAfter).toBe(false);
    });

    it('does not preload the next track while it is set', async () => {
        const { engine, controller, songs } = setup();
        await controller.playQueue(songs);
        await flush();
        controller.setPauseAfterCurrent(true);
        await controller.next();
        await flush();
        expect(controller.current.pauseAfter).toBe(false);
        expect(controller.current.track?.title).toBe('b');
        expect(engine.loadOptions[1].autoPlay).toBe(true);
    });

    it('stops at the end of the queue and forgets the flag', async () => {
        const { engine, controller, songs } = setup();
        await controller.playQueue(songs, 2);
        await flush();
        controller.setPauseAfterCurrent(true);
        engine.end();
        await flush();
        expect(controller.current.status).toBe('idle');
        expect(controller.current.pauseAfter).toBe(false);
    });

    it('reports the track that was loaded paused when it starts to play', async () => {
        const started: string[] = [];
        const { engine, controller, songs } = setup(undefined, { onStarted: (item) => started.push(item.title) });
        await controller.playQueue(songs);
        await flush();
        controller.setPauseAfterCurrent(true);
        engine.end();
        await flush();
        expect(started).toEqual(['a']);
        await controller.play();
        expect(started).toEqual(['a', 'b']);
    });

    it('takes nothing when nothing plays', () => {
        const { controller } = setup();
        controller.setPauseAfterCurrent(true);
        expect(controller.current.pauseAfter).toBe(false);
    });
});

describe('PlayerController restore', () => {
    it('shows the restored track paused at its saved position and loads it from there on play', async () => {
        const { engine, controller, songs } = setup();
        controller.restore({ items: songs, index: 1, shuffle: false, repeat: 'off' }, 42_000);
        expect(controller.current.track?.title).toBe('b');
        expect(controller.current.status).toBe('paused');
        expect(controller.current.positionMs).toBe(42_000);
        expect(engine.loaded).toHaveLength(0);
        await controller.play();
        await flush();
        expect(controller.current.status).toBe('playing');
        expect(engine.loaded.map((stream) => stream.url)).toEqual(['u://b']);
        expect(engine.loadOptions[0]).toEqual({ autoPlay: true, startAtMs: 42_000 });
    });

    it('a seek before the first play moves the point it starts from', async () => {
        const { engine, controller, songs } = setup();
        controller.restore({ items: songs, index: 0, shuffle: false, repeat: 'off' }, 1_000);
        await controller.seek(9_000);
        expect(engine.calls).toEqual([]);
        await controller.play();
        expect(engine.loadOptions[0].startAtMs).toBe(9_000);
    });

    it('moving to another track forgets the saved position', async () => {
        const { engine, controller, songs } = setup();
        controller.restore({ items: songs, index: 0, shuffle: false, repeat: 'off' }, 30_000);
        await controller.next();
        await flush();
        expect(engine.loadOptions[0].startAtMs).toBeUndefined();
        expect(controller.current.track?.title).toBe('b');
    });
});
