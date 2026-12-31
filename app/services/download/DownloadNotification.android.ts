import { request } from '@nativescript-community/perms';
import { Utils } from '@nativescript/core';
import { SDK_VERSION } from '@nativescript/core/utils';
import type { DownloadItem } from '~/core/download/DownloadManager';

// A plain ongoing progress notification on its own channel. Not a foreground service yet: while the app is backgrounded without playback, Android may stop the process (see docs/ROADMAP.md).
const NOTIFICATION_ID = 31338;
const CHANNEL_ID = 'musicplayer_downloads';
const FLAG_IMMUTABLE = 0x04000000;

let channelReady = false;
let permissionAsked = false;

function notificationManager() {
    return Utils.android.getApplicationContext().getSystemService(android.content.Context.NOTIFICATION_SERVICE) as android.app.NotificationManager;
}

function ensureChannel() {
    if (channelReady || SDK_VERSION < 26) {
        return;
    }
    const channel = new android.app.NotificationChannel(CHANNEL_ID, 'Downloads', android.app.NotificationManager.IMPORTANCE_LOW);
    channel.setShowBadge(false);
    channel.setSound(null, null);
    notificationManager().createNotificationChannel(channel);
    channelReady = true;
}

/** Android 13 shows no notification until the user allowed them: asked once per run, when the first download needs it. */
function askPermissionOnce() {
    if (permissionAsked || SDK_VERSION < 33) {
        return;
    }
    permissionAsked = true;
    request('notification').catch((error) => console.warn('notification permission request failed', error));
}

/** Shows what is downloading, or removes the notification once the queue is empty. */
export function showDownloadNotification(items: readonly DownloadItem[]) {
    const active = items.filter((item) => item.status === 'queued' || item.status === 'running');
    if (!active.length) {
        notificationManager().cancel(NOTIFICATION_ID);
        return;
    }
    askPermissionOnce();
    ensureChannel();
    const context = Utils.android.getApplicationContext();
    const running = active.find((item) => item.status === 'running') ?? active[0];
    const launch = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
    const builder = new androidx.core.app.NotificationCompat.Builder(context, CHANNEL_ID)
        .setSmallIcon(Utils.android.resources.getDrawableId('ic_notification') || Utils.android.resources.getDrawableId('media_ic_play'))
        .setContentTitle(active.length > 1 ? `Downloading ${active.length} tracks` : 'Downloading')
        .setContentText(`${running.track.title} · ${running.track.artists.map((artist) => artist.name).join(', ')}`)
        .setOnlyAlertOnce(true)
        .setSilent(true)
        .setOngoing(true)
        .setShowWhen(false)
        .setProgress(100, Math.round(running.progress * 100), running.progress === 0)
        .setContentIntent(launch ? android.app.PendingIntent.getActivity(context, 0, launch, FLAG_IMMUTABLE) : null);
    notificationManager().notify(NOTIFICATION_ID, builder.build());
}
