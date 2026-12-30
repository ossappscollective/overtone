import { Utils } from '@nativescript/core';
import { SDK_VERSION } from '@nativescript/core/utils';
import type { NowPlayingInfo, NowPlayingPublisher, RemoteHandler } from './NowPlaying';
import { getServiceInstance, setRemoteHandler, whenServiceReady } from './android/MediaSessionService';

class AndroidPublisher implements NowPlayingPublisher {
    private starting = false;

    setHandler(handler: RemoteHandler) {
        setRemoteHandler(handler);
    }

    update(info: NowPlayingInfo | undefined) {
        const service = getServiceInstance();
        if (!info) {
            service?.hide();
            return;
        }
        if (service) {
            service.show(info);
            return;
        }
        this.start(info);
    }

    private start(info: NowPlayingInfo) {
        if (this.starting) {
            whenServiceReady((ready) => ready.show(info));
            return;
        }
        this.starting = true;
        const context = Utils.android.getApplicationContext();
        const intent = new android.content.Intent(context, context.getClassLoader().loadClass(__APP_ID__ + '.BgService'));
        if (SDK_VERSION >= 26) {
            context.startForegroundService(intent);
        } else {
            context.startService(intent);
        }
        whenServiceReady((ready) => {
            this.starting = false;
            ready.show(info);
        });
    }
}

let publisher: AndroidPublisher | undefined;

export function getNowPlayingPublisher(): NowPlayingPublisher {
    publisher ??= new AndroidPublisher();
    return publisher;
}
