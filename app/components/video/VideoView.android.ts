import { Utils, View } from '@nativescript/core';
import type { VideoLoadOptions, VideoState } from './videoTypes';

// Media3 has no typings in the app: the classes come from the plugin of the audio player (`@nativescript-community/audio-stream`), which bundles `media3-exoplayer` and `-exoplayer-hls`
declare const androidx: any;

const STATE_IDLE = 1;
const STATE_BUFFERING = 2;
const STATE_READY = 3;
const STATE_ENDED = 4;
const USAGE_MEDIA = 1;
const CONTENT_TYPE_MOVIE = 3;

interface PendingLoad {
    url: string;
    options: VideoLoadOptions;
}

export class VideoView extends View {
    private player: any;
    private pending: PendingLoad | undefined;
    private requested = false;

    createNativeView() {
        return new android.view.TextureView(this._context);
    }

    initNativeView() {
        super.initNativeView();
        if (this.pending) {
            const { url, options } = this.pending;
            this.pending = undefined;
            this.start(url, options);
        }
    }

    disposeNativeView() {
        this.release();
        super.disposeNativeView();
    }

    get state(): VideoState {
        if (!this.player) {
            return 'idle';
        }
        if (this.player.getPlayerError()) {
            return 'error';
        }
        switch (this.player.getPlaybackState()) {
            case STATE_BUFFERING:
                return 'buffering';
            case STATE_READY:
                return this.player.getPlayWhenReady() ? 'playing' : 'paused';
            case STATE_ENDED:
                return 'ended';
            case STATE_IDLE:
            default:
                return this.requested ? 'loading' : 'idle';
        }
    }

    get positionMs(): number {
        return this.player ? Math.max(0, this.player.getCurrentPosition()) : 0;
    }

    get durationMs(): number {
        const duration = this.player ? this.player.getDuration() : 0;
        // C.TIME_UNSET is Long.MIN_VALUE
        return duration > 0 && duration < 1e15 ? duration : 0;
    }

    get errorMessage(): string | undefined {
        const failure = this.player?.getPlayerError();
        return failure ? `${failure.getErrorCodeName()}: ${failure.getMessage()}` : undefined;
    }

    load(url: string, options: VideoLoadOptions = {}) {
        if (this.nativeViewProtected) {
            this.start(url, options);
        } else {
            this.pending = { url, options };
        }
    }

    play() {
        if (!this.player) {
            return;
        }
        if (this.player.getPlaybackState() === STATE_ENDED) {
            this.player.seekTo(0);
        }
        this.player.setPlayWhenReady(true);
    }

    pause() {
        this.player?.setPlayWhenReady(false);
    }

    seekTo(positionMs: number) {
        this.player?.seekTo(positionMs);
    }

    release() {
        this.pending = undefined;
        this.requested = false;
        if (this.player) {
            this.player.release();
            this.player = undefined;
        }
    }

    private start(url: string, options: VideoLoadOptions) {
        this.release();
        const media3 = androidx.media3;
        const context = Utils.android.getApplicationContext();
        const attributes = new media3.common.AudioAttributes.Builder().setUsage(USAGE_MEDIA).setContentType(CONTENT_TYPE_MOVIE).build();
        this.player = new media3.exoplayer.ExoPlayer.Builder(context).setAudioAttributes(attributes, true).setHandleAudioBecomingNoisy(true).build();
        this.player.setVideoTextureView(this.nativeViewProtected);
        const dataSources = new media3.datasource.DefaultDataSource.Factory(context, new media3.datasource.DefaultHttpDataSource.Factory());
        const item = new media3.common.MediaItem.Builder().setUri(url).build();
        this.player.setMediaSource(new media3.exoplayer.hls.HlsMediaSource.Factory(dataSources).createMediaSource(item), options.startAtMs ?? 0);
        this.player.setPlayWhenReady(options.autoPlay !== false);
        this.player.prepare();
        this.requested = true;
    }
}
