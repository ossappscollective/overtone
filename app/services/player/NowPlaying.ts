import type { RepeatMode } from '~/core/queue/PlayQueue';

export interface NowPlayingInfo {
    title: string;
    artist: string;
    album?: string;
    artworkUrl?: string;
    /** `Tidal · FLAC` style line for the notification sub text. */
    sourceLabel?: string;
    durationMs: number;
    positionMs: number;
    playing: boolean;
    canNext: boolean;
    canPrevious: boolean;
    shuffle: boolean;
    repeat: RepeatMode;
    /** The playing track is in the favourites: the like button of the notification and the lock screen. */
    liked: boolean;
}

/** What the lock screen, the notification, headsets and cars can ask the player to do. */
export interface RemoteHandler {
    play(): void;
    pause(): void;
    toggle(): void;
    next(): void;
    previous(): void;
    seek(positionMs: number): void;
    /** Fast forward and rewind keys and the ±15 s commands: moves from the current position. */
    seekBy(deltaMs: number): void;
    toggleLike(): void;
    stop(): void;
    toggleShuffle(): void;
    cycleRepeat(): void;
}

export interface NowPlayingPublisher {
    setHandler(handler: RemoteHandler): void;
    /** `undefined` removes the notification and ends the media session. */
    update(info: NowPlayingInfo | undefined): void;
}
