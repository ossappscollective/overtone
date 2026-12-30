import { ImageSource, Utils } from '@nativescript/core';
import { fetchArtwork } from '~/services/artwork';
import { SDK_VERSION } from '@nativescript/core/utils';
import type { NowPlayingInfo, RemoteHandler } from '../NowPlaying';

const NOTIFICATION_ID = 31337;
const CHANNEL_ID = 'musicplayer_playback';
const FLAG_IMMUTABLE = 0x04000000;
const SEEK_STEP_MS = 15_000;

const PlaybackStateCompat = android.support.v4.media.session.PlaybackStateCompat;
const MediaMetadataCompat = android.support.v4.media.MediaMetadataCompat;
const MediaSessionCompat = android.support.v4.media.session.MediaSessionCompat;

let instance: MediaSessionService | undefined;
let handler: RemoteHandler | undefined;
let pendingInfo: NowPlayingInfo | undefined;
const readyCallbacks: ((service: MediaSessionService) => void)[] = [];

export function getServiceInstance() {
    return instance;
}

export function setRemoteHandler(value: RemoteHandler) {
    handler = value;
}

export function getRemoteHandler() {
    return handler;
}

/** Resolves once the Android service exists: `startForegroundService` returns before `onCreate` ran. */
export function whenServiceReady(callback: (service: MediaSessionService) => void) {
    if (instance) {
        callback(instance);
    } else {
        readyCallbacks.push(callback);
    }
}

function iconId(name: string) {
    return Utils.android.resources.getDrawableId(name);
}

const artworkCache = new Map<string, android.graphics.Bitmap>();
/** A scanned file may embed a 3000 px cover: the notification and the session metadata cross a binder with a ~1 MB limit. */
const MAX_ARTWORK_PX = 640;
const ARTWORK_RETRY_MS = 3000;

function fitArtwork(bitmap: android.graphics.Bitmap): android.graphics.Bitmap {
    const longest = Math.max(bitmap.getWidth(), bitmap.getHeight());
    if (longest <= MAX_ARTWORK_PX) {
        return bitmap;
    }
    const scale = MAX_ARTWORK_PX / longest;
    return android.graphics.Bitmap.createScaledBitmap(bitmap, Math.round(bitmap.getWidth() * scale), Math.round(bitmap.getHeight() * scale), true);
}

async function loadArtwork(url: string | undefined): Promise<android.graphics.Bitmap | undefined> {
    if (!url) {
        return undefined;
    }
    const cached = artworkCache.get(url);
    if (cached) {
        return cached;
    }
    try {
        const source = url.startsWith('http') ? await fetchArtwork(url) : await ImageSource.fromFile(url);
        const full = source?.android as android.graphics.Bitmap | undefined;
        if (!full) {
            DEV_LOG && console.log('[artwork] no bitmap for', url);
            return undefined;
        }
        const bitmap = fitArtwork(full);
        if (artworkCache.size > 8) {
            artworkCache.clear();
        }
        artworkCache.set(url, bitmap);
        return bitmap;
    } catch (error) {
        DEV_LOG && console.log('[artwork] failed for', url, error);
        return undefined;
    }
}

@NativeClass
class SessionCallback extends android.support.v4.media.session.MediaSessionCompat.Callback {
    constructor() {
        super();
        return global.__native(this);
    }
    onPlay() {
        handler?.play();
    }
    onPause() {
        handler?.pause();
    }
    onSkipToNext() {
        handler?.next();
    }
    onSkipToPrevious() {
        handler?.previous();
    }
    onSeekTo(position: number) {
        handler?.seek(position);
    }
    onFastForward() {
        handler?.seekBy(SEEK_STEP_MS);
    }
    onRewind() {
        handler?.seekBy(-SEEK_STEP_MS);
    }
    onStop() {
        handler?.stop();
    }
    onSetShuffleMode() {
        handler?.toggleShuffle();
    }
    onSetRepeatMode() {
        handler?.cycleRepeat();
    }
    onCustomAction(action: string) {
        runAction(action);
    }
}

export function runAction(action: string) {
    switch (action) {
        case 'play':
            handler?.play();
            break;
        case 'pause':
            handler?.pause();
            break;
        case 'next':
            handler?.next();
            break;
        case 'previous':
            handler?.previous();
            break;
        case 'stop':
            handler?.stop();
            break;
        case 'shuffle':
            handler?.toggleShuffle();
            break;
        case 'repeat':
            handler?.cycleRepeat();
            break;
        case 'like':
            handler?.toggleLike();
            break;
    }
}

@NativeClass
@JavaProxy('__PACKAGE__.BgService')
export class MediaSessionService extends android.app.Service {
    session: android.support.v4.media.session.MediaSessionCompat;
    private foreground = false;
    private artworkUrl?: string;
    private generation = 0;

    onCreate() {
        instance = this;
        this.createChannel();
        this.session = new MediaSessionCompat(this, 'musicplayer');
        this.session.setFlags(MediaSessionCompat.FLAG_HANDLES_MEDIA_BUTTONS | MediaSessionCompat.FLAG_HANDLES_TRANSPORT_CONTROLS);
        this.session.setCallback(new SessionCallback());
        this.session.setActive(true);
        const callbacks = readyCallbacks.splice(0);
        callbacks.forEach((callback) => callback(this));
        if (pendingInfo) {
            this.show(pendingInfo);
        }
    }

    onStartCommand(intent: android.content.Intent, flags: number, startId: number) {
        // a media button or a notification action that started the service while the app was dead
        if (intent) {
            androidx.media.session.MediaButtonReceiver.handleIntent(this.session, intent);
        }
        if (!this.foreground) {
            this.startForegroundNow(this.buildNotification(pendingInfo, undefined));
        }
        return android.app.Service.START_NOT_STICKY;
    }

    onBind() {
        return null;
    }

    onTaskRemoved() {
        handler?.stop();
        this.stopSelf();
    }

    onDestroy() {
        this.session?.setActive(false);
        this.session?.release();
        instance = undefined;
        this.foreground = false;
    }

    /** Shows the notification at once with the cover if it is already cached, then again when the cover arrives: a slow image must never hold back the controls. */
    show(info: NowPlayingInfo) {
        pendingInfo = info;
        const generation = ++this.generation;
        const cached = info.artworkUrl ? artworkCache.get(info.artworkUrl) : undefined;
        this.render(info, cached);
        if (info.artworkUrl && !cached) {
            void this.loadAndRender(info, info.artworkUrl, generation, 1);
        }
    }

    /** A cover that could not be had (network, a hung request) is asked for once more a bit later: the notification stays without one until then. */
    private async loadAndRender(info: NowPlayingInfo, url: string, generation: number, attemptsLeft: number) {
        const artwork = await loadArtwork(url);
        if (generation !== this.generation) {
            return;
        }
        if (artwork) {
            this.render(info, artwork);
        } else if (attemptsLeft > 0) {
            setTimeout(() => void this.loadAndRender(info, url, generation, attemptsLeft - 1), ARTWORK_RETRY_MS);
        }
    }

    private render(info: NowPlayingInfo, artwork: android.graphics.Bitmap | undefined) {
        this.artworkUrl = info.artworkUrl;
        this.updateSession(info, artwork);
        const notification = this.buildNotification(info, artwork);
        if (info.playing) {
            this.startForegroundNow(notification);
        } else {
            if (this.foreground) {
                this.stopForegroundKeepNotification();
            }
            this.notificationManager().notify(NOTIFICATION_ID, notification);
        }
    }

    hide() {
        this.generation++;
        pendingInfo = undefined;
        this.foreground = false;
        this.stopForeground(true);
        this.notificationManager().cancel(NOTIFICATION_ID);
        this.session?.setActive(false);
        this.stopSelf();
    }

    private notificationManager() {
        return this.getSystemService(android.content.Context.NOTIFICATION_SERVICE) as android.app.NotificationManager;
    }

    private createChannel() {
        if (SDK_VERSION < 26) {
            return;
        }
        const channel = new android.app.NotificationChannel(CHANNEL_ID, 'Playback', android.app.NotificationManager.IMPORTANCE_LOW);
        channel.setShowBadge(false);
        channel.setSound(null, null);
        this.notificationManager().createNotificationChannel(channel);
    }

    private startForegroundNow(notification: android.app.Notification) {
        if (SDK_VERSION >= 29) {
            this.startForeground(NOTIFICATION_ID, notification, android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            this.startForeground(NOTIFICATION_ID, notification);
        }
        this.foreground = true;
    }

    private stopForegroundKeepNotification() {
        // detach: the notification stays and becomes swipeable while paused
        if (SDK_VERSION >= 24) {
            this.stopForeground(android.app.Service.STOP_FOREGROUND_DETACH);
        } else {
            this.stopForeground(false);
        }
        this.foreground = false;
    }

    private updateSession(info: NowPlayingInfo, artwork: android.graphics.Bitmap | undefined) {
        const metadata = new MediaMetadataCompat.Builder()
            .putString(MediaMetadataCompat.METADATA_KEY_TITLE, info.title)
            .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, info.artist)
            .putString(MediaMetadataCompat.METADATA_KEY_ALBUM, info.album ?? '')
            .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, info.durationMs);
        if (artwork) {
            metadata.putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, artwork);
            metadata.putBitmap(MediaMetadataCompat.METADATA_KEY_DISPLAY_ICON, artwork);
        }
        this.session.setMetadata(metadata.build());
        let actions = PlaybackStateCompat.ACTION_PLAY | PlaybackStateCompat.ACTION_PAUSE | PlaybackStateCompat.ACTION_PLAY_PAUSE | PlaybackStateCompat.ACTION_SEEK_TO | PlaybackStateCompat.ACTION_FAST_FORWARD | PlaybackStateCompat.ACTION_REWIND | PlaybackStateCompat.ACTION_STOP | PlaybackStateCompat.ACTION_SET_SHUFFLE_MODE | PlaybackStateCompat.ACTION_SET_REPEAT_MODE;
        if (info.canNext) {
            actions |= PlaybackStateCompat.ACTION_SKIP_TO_NEXT;
        }
        if (info.canPrevious) {
            actions |= PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS;
        }
        const state = new PlaybackStateCompat.Builder()
            .setActions(actions)
            .setState(info.playing ? PlaybackStateCompat.STATE_PLAYING : PlaybackStateCompat.STATE_PAUSED, info.positionMs, info.playing ? 1 : 0);
        // the heart for Android 13+ media controls, cars and wearables; the notification carries its own button
        state.addCustomAction(new PlaybackStateCompat.CustomAction.Builder('like', info.liked ? 'Remove from favourites' : 'Add to favourites', iconId(info.liked ? 'media_ic_heart_filled' : 'media_ic_heart')).build());
        this.session.setPlaybackState(state.build());
        this.session.setShuffleMode(info.shuffle ? PlaybackStateCompat.SHUFFLE_MODE_ALL : PlaybackStateCompat.SHUFFLE_MODE_NONE);
        this.session.setRepeatMode(info.repeat === 'one' ? PlaybackStateCompat.REPEAT_MODE_ONE : info.repeat === 'all' ? PlaybackStateCompat.REPEAT_MODE_ALL : PlaybackStateCompat.REPEAT_MODE_NONE);
        this.session.setActive(true);
    }

    private actionIntent(action: string) {
        const intent = new android.content.Intent('android.intent.action.MEDIA_CUSTOM_BUTTON');
        intent.setType(action);
        intent.setClass(this, this.getClassLoader().loadClass(__APP_ID__ + '.CustomMediaButtonReceiver'));
        return android.app.PendingIntent.getBroadcast(this, 0, intent, FLAG_IMMUTABLE);
    }

    private buildNotification(info: NowPlayingInfo | undefined, artwork: android.graphics.Bitmap | undefined): android.app.Notification {
        const NotificationCompat = androidx.core.app.NotificationCompat;
        const builder = new NotificationCompat.Builder(this, CHANNEL_ID);
        const launch = this.getPackageManager().getLaunchIntentForPackage(this.getPackageName());
        builder
            .setSmallIcon(Utils.android.resources.getDrawableId('ic_notification') || iconId('media_ic_play'))
            .setContentTitle(info?.title ?? '')
            .setContentText(info?.artist ?? '')
            .setSubText(info?.sourceLabel ?? null)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setSilent(true)
            .setOngoing(!!info?.playing)
            .setContentIntent(launch ? android.app.PendingIntent.getActivity(this, 0, launch, FLAG_IMMUTABLE) : null)
            .setDeleteIntent(this.actionIntent('stop'));
        if (artwork) {
            builder.setLargeIcon(artwork);
        }
        const compact: number[] = [];
        let index = 0;
        const add = (action: string, title: string, drawable: string) => {
            builder.addAction(iconId(drawable), title, this.actionIntent(action));
            compact.push(index++);
        };
        if (info?.canPrevious) {
            add('previous', 'Previous', 'media_ic_left');
        }
        add(info?.playing ? 'pause' : 'play', info?.playing ? 'Pause' : 'Play', info?.playing ? 'media_ic_pause' : 'media_ic_play');
        if (info?.canNext) {
            add('next', 'Next', 'media_ic_right');
        }
        if (info) {
            builder.addAction(iconId(info.liked ? 'media_ic_heart_filled' : 'media_ic_heart'), info.liked ? 'Remove from favourites' : 'Add to favourites', this.actionIntent('like'));
        }
        builder.addAction(iconId('media_ic_close'), 'Close', this.actionIntent('stop'));
        const style = new androidx.media.app.NotificationCompat.MediaStyle().setMediaSession(this.session.getSessionToken()).setShowActionsInCompactView(compact);
        builder.setStyle(style);
        return builder.build();
    }
}
