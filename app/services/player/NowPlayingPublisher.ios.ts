import { ImageSource } from '@nativescript/core';
import { fetchArtwork } from '~/services/artwork';
import type { NowPlayingInfo, NowPlayingPublisher, RemoteHandler } from './NowPlaying';

const SKIP_SECONDS = 15;

class IOSPublisher implements NowPlayingPublisher {
    private handler?: RemoteHandler;
    private registered = false;
    private artworkUrl?: string;
    private latest?: NowPlayingInfo;
    private artwork?: MPMediaItemArtwork;
    private generation = 0;

    setHandler(handler: RemoteHandler) {
        this.handler = handler;
    }

    update(info: NowPlayingInfo | undefined) {
        const center = MPNowPlayingInfoCenter.defaultCenter();
        this.latest = info;
        if (!info) {
            this.generation++;
            center.nowPlayingInfo = null;
            center.playbackState = MPNowPlayingPlaybackState.Stopped;
            return;
        }
        this.registerCommands();
        const dictionary: Record<string, unknown> = {
            [MPMediaItemPropertyTitle]: info.title,
            [MPMediaItemPropertyArtist]: info.artist,
            [MPMediaItemPropertyAlbumTitle]: info.album ?? '',
            [MPMediaItemPropertyPlaybackDuration]: info.durationMs / 1000,
            [MPNowPlayingInfoPropertyElapsedPlaybackTime]: info.positionMs / 1000,
            [MPNowPlayingInfoPropertyPlaybackRate]: info.playing ? 1 : 0,
            [MPNowPlayingInfoPropertyDefaultPlaybackRate]: 1
        };
        if (this.artwork && this.artworkUrl === info.artworkUrl) {
            dictionary[MPMediaItemPropertyArtwork] = this.artwork;
        }
        center.nowPlayingInfo = NSDictionary.dictionaryWithDictionary(dictionary as never);
        center.playbackState = info.playing ? MPNowPlayingPlaybackState.Playing : MPNowPlayingPlaybackState.Paused;
        this.updateCommands(info);
        if (info.artworkUrl && info.artworkUrl !== this.artworkUrl) {
            void this.loadArtwork(info);
        }
    }

    private async loadArtwork(info: NowPlayingInfo) {
        const generation = ++this.generation;
        try {
            const url = info.artworkUrl;
            if (!url) {
                return;
            }
            const source = url.startsWith('http') ? await fetchArtwork(url) : await ImageSource.fromFile(url);
            const image = source?.ios as UIImage | undefined;
            if (!image || generation !== this.generation) {
                return;
            }
            this.artworkUrl = url;
            this.artwork = MPMediaItemArtwork.alloc().initWithBoundsSizeRequestHandler(image.size, () => image);
            // the latest info, not the one the load started with: its position is stale by now
            if (this.latest?.artworkUrl === url) {
                this.update(this.latest);
            }
        } catch {
            // a missing cover leaves the lock screen without one
        }
    }

    private registerCommands() {
        if (this.registered) {
            return;
        }
        this.registered = true;
        const commands = MPRemoteCommandCenter.sharedCommandCenter();
        const success = MPRemoteCommandHandlerStatus.Success;
        commands.playCommand.addTargetWithHandler(() => (this.handler?.play(), success));
        commands.pauseCommand.addTargetWithHandler(() => (this.handler?.pause(), success));
        commands.togglePlayPauseCommand.addTargetWithHandler(() => (this.handler?.toggle(), success));
        commands.nextTrackCommand.addTargetWithHandler(() => (this.handler?.next(), success));
        commands.previousTrackCommand.addTargetWithHandler(() => (this.handler?.previous(), success));
        commands.stopCommand.addTargetWithHandler(() => (this.handler?.stop(), success));
        commands.changePlaybackPositionCommand.addTargetWithHandler((event: MPChangePlaybackPositionCommandEvent) => (this.handler?.seek(event.positionTime * 1000), success));
        commands.changeShuffleModeCommand.addTargetWithHandler(() => (this.handler?.toggleShuffle(), success));
        commands.changeRepeatModeCommand.addTargetWithHandler(() => (this.handler?.cycleRepeat(), success));
        // like turns the heart on and dislike turns it off, whatever the current state: a double press must not undo itself
        commands.likeCommand.addTargetWithHandler(() => (this.latest?.liked ? undefined : this.handler?.toggleLike(), success));
        commands.dislikeCommand.addTargetWithHandler(() => (this.latest?.liked ? this.handler?.toggleLike() : undefined, success));
        commands.skipForwardCommand.preferredIntervals = NSArray.arrayWithArray([SKIP_SECONDS]);
        commands.skipBackwardCommand.preferredIntervals = NSArray.arrayWithArray([SKIP_SECONDS]);
        commands.skipForwardCommand.addTargetWithHandler(() => (this.handler?.seekBy(SKIP_SECONDS * 1000), success));
        commands.skipBackwardCommand.addTargetWithHandler(() => (this.handler?.seekBy(-SKIP_SECONDS * 1000), success));
        UIApplication.sharedApplication.beginReceivingRemoteControlEvents();
    }

    private updateCommands(info: NowPlayingInfo) {
        const commands = MPRemoteCommandCenter.sharedCommandCenter();
        commands.nextTrackCommand.enabled = info.canNext;
        commands.previousTrackCommand.enabled = info.canPrevious;
        commands.changePlaybackPositionCommand.enabled = info.durationMs > 0;
        commands.likeCommand.localizedTitle = 'Add to favourites';
        commands.likeCommand.active = info.liked;
        commands.dislikeCommand.localizedTitle = 'Remove from favourites';
        commands.dislikeCommand.active = !info.liked;
        commands.skipForwardCommand.enabled = info.durationMs > 0;
        commands.skipBackwardCommand.enabled = info.durationMs > 0;
        commands.changeShuffleModeCommand.currentShuffleType = info.shuffle ? MPShuffleType.Items : MPShuffleType.Off;
        commands.changeRepeatModeCommand.currentRepeatType = info.repeat === 'one' ? MPRepeatType.One : info.repeat === 'all' ? MPRepeatType.All : MPRepeatType.Off;
    }
}

let publisher: IOSPublisher | undefined;

export function getNowPlayingPublisher(): NowPlayingPublisher {
    publisher ??= new IOSPublisher();
    return publisher;
}
