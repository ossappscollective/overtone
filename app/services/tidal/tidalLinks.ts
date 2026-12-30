import { AndroidApplication, type AndroidActivityNewIntentEventData, Application } from '@nativescript/core';
import { get } from 'svelte/store';
import type { Album, Artist, Playlist } from '~/core/model/types';
import { type TidalLink, findTidalLink, parseTidalLink } from '~/core/tidal/links';
import { createLinkQueue } from '~/core/tidal/linkQueue';
import { openEntity, openPlaylist } from '~/components/home/openEntity';
import { openVideo } from '~/components/video/openVideo';
import { tidalClient } from '~/services/app';
import { mapTrack } from '~/sources/tidal/mappers';
import { MIX_REF_PREFIX } from '~/sources/tidal/mixes';
import { videoById } from '~/sources/tidal/videos';
import { listenForLinks, setLinkHandlerEnabled } from './linkHandler';
import { handleLoginCallback } from './TidalLoginService';
import { handleTidalLinks } from './tidalSettings';
import { showToast } from '~/components/common/toast';

const ref = (id: string) => [{ source: 'tidal' as const, id }];

/** Opens the page a link points to. A track opens its album, as TidalSwift does; a mix opens as the playlist page it is, a video plays on its own screen. */
export async function openTidalLink(link: TidalLink): Promise<void> {
    switch (link.kind) {
        case 'artist': {
            const artist: Artist = { kind: 'artist', name: '', refs: ref(link.id) };
            return openEntity(artist);
        }
        case 'album': {
            const album: Album = { kind: 'album', title: '', artists: [], refs: ref(link.id) };
            return openEntity(album);
        }
        case 'playlist': {
            const playlist: Playlist = { kind: 'playlist', title: '', refs: ref(link.id) };
            return openEntity(playlist);
        }
        case 'mix':
            return openPlaylist({ kind: 'playlist', title: 'Mix', refs: ref(`${MIX_REF_PREFIX}${link.id}`) });
        case 'video':
            return openVideo(await videoById(tidalClient, link.id));
        case 'track': {
            const track = mapTrack(await tidalClient.track(link.id));
            if (track.album) {
                return openEntity({ kind: 'album', title: track.album.title, artists: track.artists, refs: track.album.refs, artwork: track.artwork });
            }
        }
    }
}

async function open(link: TidalLink): Promise<void> {
    DEV_LOG && console.log('[link] open', link.kind, link.id);
    try {
        await openTidalLink(link);
    } catch (error) {
        console.error('tidal link failed', link.kind, error);
        void showToast('Could not open this Tidal link');
    }
}

/** What the system handed the app: a Tidal link opens its page when "Handle Tidal links" is on; anything else is ignored. */
export async function handleIncomingUrl(url: string): Promise<boolean> {
    const link = get(handleTidalLinks) ? parseTidalLink(url) : undefined;
    if (!link) {
        return false;
    }
    await open(link);
    return true;
}

/** A link pasted (or submitted) in the Search field: it opens whatever the "Handle Tidal links" setting says, since the user asked for it. */
export async function openPastedLink(text: string): Promise<boolean> {
    const link = findTidalLink(text);
    if (!link) {
        return false;
    }
    await open(link);
    return true;
}

/** iOS: the urls the system hands over before the first page is on screen wait here; the login redirect is not a link to open. */
const iosLinks = createLinkQueue((url) => {
    if (!handleLoginCallback(url)) {
        void handleIncomingUrl(url);
    }
});

/** Android: the link that started the app, and the ones that arrive while it runs (the activity is `singleTask`). iOS: see `listenForLinks`. */
export function startTidalLinks() {
    handleTidalLinks.subscribe((enabled) => setLinkHandlerEnabled(enabled));
    if (!__ANDROID__) {
        listenForLinks((url) => iosLinks.push(url));
        Application.once(Application.displayedEvent, () => iosLinks.ready());
        return;
    }
    Application.android.on(AndroidApplication.activityNewIntentEvent, (args: AndroidActivityNewIntentEventData) => {
        const data = args.intent?.getData();
        if (data) {
            void handleIncomingUrl(data.toString());
        }
    });
    // a cold start: the first page has to be on screen before another one is pushed on it
    Application.once(Application.displayedEvent, () => {
        const data = Application.android.startActivity?.getIntent()?.getData();
        if (data) {
            void handleIncomingUrl(data.toString());
        }
    });
}
