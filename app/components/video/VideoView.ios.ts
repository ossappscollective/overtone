import { View } from '@nativescript/core';
import type { VideoLoadOptions, VideoState } from './videoTypes';

const TIMESCALE = 600;

function milliseconds(time: CMTime): number {
    const seconds = CMTimeGetSeconds(time);
    return Number.isFinite(seconds) ? Math.max(0, seconds * 1000) : 0;
}

export class VideoView extends View {
    private player: AVPlayer | undefined;
    private layer: AVPlayerLayer | undefined;
    private endObserver: NSObjectProtocol | undefined;
    private finished = false;
    private pending: { url: string; options: VideoLoadOptions } | undefined;

    createNativeView() {
        const view = UIView.new();
        view.backgroundColor = UIColor.blackColor;
        return view;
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

    onLayout(left: number, top: number, right: number, bottom: number) {
        super.onLayout(left, top, right, bottom);
        if (this.layer) {
            CATransaction.begin();
            CATransaction.setDisableActions(true);
            this.layer.frame = CGRectMake(0, 0, right - left, bottom - top);
            CATransaction.commit();
        }
    }

    get state(): VideoState {
        const player = this.player;
        const item = player?.currentItem;
        if (!player || !item) {
            return this.pending ? 'loading' : 'idle';
        }
        if (item.status === AVPlayerItemStatus.Failed) {
            return 'error';
        }
        if (this.finished) {
            return 'ended';
        }
        switch (player.timeControlStatus) {
            case AVPlayerTimeControlStatus.Playing:
                return 'playing';
            case AVPlayerTimeControlStatus.WaitingToPlayAtSpecifiedRate:
                return item.status === AVPlayerItemStatus.ReadyToPlay ? 'buffering' : 'loading';
            default:
                return item.status === AVPlayerItemStatus.ReadyToPlay ? 'paused' : 'loading';
        }
    }

    get positionMs(): number {
        return this.player ? milliseconds(this.player.currentTime()) : 0;
    }

    get durationMs(): number {
        return this.player?.currentItem ? milliseconds(this.player.currentItem.duration) : 0;
    }

    get errorMessage(): string | undefined {
        return this.player?.currentItem?.error?.localizedDescription;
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
        if (this.finished) {
            this.finished = false;
            this.player.seekToTime(CMTimeMakeWithSeconds(0, TIMESCALE));
        }
        this.player.play();
    }

    pause() {
        this.player?.pause();
    }

    seekTo(positionMs: number) {
        this.finished = false;
        this.player?.seekToTime(CMTimeMakeWithSeconds(positionMs / 1000, TIMESCALE));
    }

    release() {
        this.pending = undefined;
        if (this.endObserver) {
            NSNotificationCenter.defaultCenter.removeObserver(this.endObserver);
            this.endObserver = undefined;
        }
        this.player?.pause();
        this.player?.replaceCurrentItemWithPlayerItem(null);
        this.layer?.removeFromSuperlayer();
        this.layer = undefined;
        this.player = undefined;
    }

    private start(url: string, options: VideoLoadOptions) {
        this.release();
        this.finished = false;
        const item = AVPlayerItem.playerItemWithURL(NSURL.URLWithString(url));
        this.player = AVPlayer.playerWithPlayerItem(item);
        this.endObserver = NSNotificationCenter.defaultCenter.addObserverForNameObjectQueueUsingBlock(AVPlayerItemDidPlayToEndTimeNotification, item, null, () => {
            this.finished = true;
        });
        this.layer = AVPlayerLayer.playerLayerWithPlayer(this.player);
        this.layer.videoGravity = AVLayerVideoGravityResizeAspect;
        const view: UIView = this.nativeViewProtected;
        this.layer.frame = view.bounds;
        view.layer.addSublayer(this.layer);
        if (options.startAtMs) {
            this.player.seekToTime(CMTimeMakeWithSeconds(options.startAtMs / 1000, TIMESCALE));
        }
        if (options.autoPlay !== false) {
            this.player.play();
        }
    }
}
