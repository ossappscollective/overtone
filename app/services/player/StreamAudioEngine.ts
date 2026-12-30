import { type ErrorEventData, type ItemChangedEventData, StreamPlayer, StreamPlayerEvents, type StateEventData } from '@nativescript-community/audio-stream';
import type { AudioEngine, EngineCapabilities, EngineListener, EngineStatus } from '~/core/player/AudioEngine';
import { get } from 'svelte/store';
import { replayGainFor } from '~/core/settings/audio';
import type { StreamInfo } from '~/core/source';
import { sharedOkHttpClient } from '../http';
import { normalisation } from '../settings';

const STATUS_OF: Record<string, EngineStatus> = {
    idle: 'idle',
    loading: 'loading',
    buffering: 'loading',
    paused: 'paused',
    playing: 'playing',
    ended: 'ended',
    error: 'error'
};

function toSource(stream: StreamInfo) {
    return { url: stream.url, headers: stream.headers, kind: stream.kind };
}

/** The app's engine: `StreamPlayer` of `@nativescript-community/audio-stream` (Media3 on Android, AVQueuePlayer on iOS): streaming, HLS, request headers, gapless. */
export class StreamAudioEngine implements AudioEngine {
    readonly capabilities: EngineCapabilities = { headers: true, hls: true, gapless: true };
    private readonly player = new StreamPlayer({ okHttpClient: sharedOkHttpClient() });
    private listener?: EngineListener;
    /** The streams that play and that is preloaded: their ReplayGain is applied as each one starts. */
    private current?: StreamInfo;
    private next?: StreamInfo;

    constructor() {
        this.player.on(StreamPlayerEvents.state, (event: StateEventData) => {
            DEV_LOG && console.log('[engine] state', event.state);
            this.listener?.onStatus(STATUS_OF[event.state] ?? 'idle');
        });
        this.player.on(StreamPlayerEvents.itemChanged, (event: ItemChangedEventData) => {
            DEV_LOG && console.log('[engine] itemChanged', event.id, event.reason);
            if (event.reason === 'auto') {
                this.current = this.next;
                this.next = undefined;
                this.applyGain();
                this.listener?.onAdvanced();
            }
        });
        // switching normalisation on or off applies to the track that is playing
        normalisation.subscribe(() => this.current && this.applyGain());
        this.player.on(StreamPlayerEvents.ended, () => {
            DEV_LOG && console.log('[engine] ended');
            this.listener?.onEnded();
        });
        this.player.on(StreamPlayerEvents.error, (event: ErrorEventData) => {
            DEV_LOG && console.log('[engine] error', event.error.kind, event.error.code, event.error.message);
            this.listener?.onError(event.error);
        });
    }

    get positionMs() {
        return this.player.positionMs;
    }

    get durationMs() {
        return this.player.durationMs;
    }

    setListener(listener: EngineListener) {
        this.listener = listener;
    }

    async load(stream: StreamInfo, options: { autoPlay: boolean; startAtMs?: number }) {
        await this.player.load(toSource(stream), options);
        this.current = stream;
        this.next = undefined;
        this.applyGain();
    }

    async preload(stream: StreamInfo) {
        await this.player.preloadNext(toSource(stream));
        this.next = stream;
    }

    clearPreload() {
        this.player.clearNext();
        this.next = undefined;
    }

    private applyGain() {
        const gain = this.current ? replayGainFor(get(normalisation), this.current) : 0;
        DEV_LOG && console.log('[engine] replay gain', gain);
        this.player.setReplayGain(gain);
    }

    play() {
        return this.player.play();
    }

    pause() {
        return this.player.pause();
    }

    stop() {
        return this.player.stop();
    }

    seekTo(positionMs: number) {
        return this.player.seekTo(positionMs);
    }

    setVolume(volume: number) {
        this.player.setVolume(volume);
    }

    dispose() {
        return this.player.dispose();
    }
}
