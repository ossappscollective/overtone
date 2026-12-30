import type { StreamInfo } from '../source';

export type EngineStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error';

export interface EngineCapabilities {
    /** Sends `StreamInfo.headers` with every request of the stream. */
    headers: boolean;
    /** Plays an HLS master playlist, fMP4 FLAC included. */
    hls: boolean;
    /** Starts the preloaded next item without a gap. */
    gapless: boolean;
}

export interface EngineListener {
    onStatus(status: EngineStatus): void;
    /** The last queued item reached its end. */
    onEnded(): void;
    /** The preloaded item took over from the one that finished, with no gap and no `load` call. */
    onAdvanced(): void;
    onError(error: Error): void;
}

/** What the player controller plays through. The implementation is `StreamAudioEngine` (`@nativescript-community/audio-stream`); `docs/AUDIO_PLUGIN_GAPS.md` is the history of why `audio` was not enough. */
export interface AudioEngine {
    readonly capabilities: EngineCapabilities;
    readonly positionMs: number;
    readonly durationMs: number;
    setListener(listener: EngineListener): void;
    load(stream: StreamInfo, options: { autoPlay: boolean; startAtMs?: number }): Promise<void>;
    /** Prepares the item to follow, so `load` of the same stream is instant. May be a no-op. */
    preload(stream: StreamInfo): Promise<void>;
    /** Forgets the preloaded item: the track that followed it left the queue and nothing replaces it. */
    clearPreload?(): void;
    play(): Promise<void>;
    pause(): Promise<void>;
    stop(): Promise<void>;
    seekTo(positionMs: number): Promise<void>;
    setVolume(volume: number): void;
    dispose(): Promise<void>;
}
