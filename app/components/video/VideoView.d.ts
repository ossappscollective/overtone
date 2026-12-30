import { View } from '@nativescript/core';
import type { VideoLoadOptions, VideoState } from './videoTypes';

/**
 * A native video surface with its own player: Media3 `ExoPlayer` drawing on a `TextureView` (Android), `AVPlayer` in an `AVPlayerLayer` (iOS). Plays HLS. No controls: the screen draws them.
 * State is read, not pushed: the Media3 listener proxy never calls back under the NativeScript runtime (docs/AUDIO_PLUGIN_GAPS.md), so the owner polls.
 */
export declare class VideoView extends View {
    readonly state: VideoState;
    readonly positionMs: number;
    /** 0 until the stream is prepared. */
    readonly durationMs: number;
    /** The player's own words, once `state` is `error`. */
    readonly errorMessage: string | undefined;
    /** Plays `url` (it may be called before the view is on screen). */
    load(url: string, options?: VideoLoadOptions): void;
    play(): void;
    pause(): void;
    seekTo(positionMs: number): void;
    /** Frees the decoder. The view cannot play again. */
    release(): void;
}
