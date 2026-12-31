import { getImagePipeline } from '@nativescript-community/ui-image';
import { type Readable, get, readable } from 'svelte/store';
import type { DownloadItem } from '~/core/download/DownloadManager';
import { MusicHub } from '~/core/hub/MusicHub';
import { artworkUrl } from '~/core/model/artwork';
import type { Track } from '~/core/model/types';
import { createCurrentLike } from '~/core/player/currentLike';
import { PlayerController, type PlayerState, type QueueContext } from '~/core/player/PlayerController';
import { SqlLinkStore } from '~/core/db/LinkStore';
import { blockReason } from '~/core/content/content';
import { TidalAuth } from '~/sources/tidal/auth';
import { TidalClient } from '~/sources/tidal/client';
import { TidalSource } from '~/sources/tidal/TidalSource';
import { LocalSource } from '~/sources/local/LocalSource';
import { YouTubeSource } from '~/sources/youtube/YouTubeSource';
import { getDatabase } from './db/database';
import { createDownloads } from './download';
import { createStreamPrefetch, startStreamPrefetch } from './download/streamPrefetch';
import { fileExists } from './local/LocalDevice';
import { localStore } from './local/store';
import { nativeHttp } from './http';
import { getNowPlayingPublisher } from './player/NowPlayingPublisher';
import { localCopyPorts } from './player/localCopies';
import { StreamAudioEngine } from './player/StreamAudioEngine';
import { favourites, playHistory } from './library/stores';
import { scrobbleListened, scrobbleStarted } from './scrobble';
import { randomBytes, tidalClientUniqueKey, tidalTokenStore } from './secrets';
import { currentSettings } from './settings';
import { customTidalClient } from './tidal/customClient';
import { autoplay, currentContentRules, preferAtmosDownload, preferAtmosStream, prefetchTracks, subscriptionCap } from './tidal/tidalSettings';

const RADIO_RECENT_TRACKS = 50;

export const tidalAuth = new TidalAuth(nativeHttp, tidalTokenStore, randomBytes, tidalClientUniqueKey(), Date.now, TIDAL_DEVICE_CLIENT_SECRET, customTidalClient);
export const tidalClient = new TidalClient(nativeHttp, tidalAuth);

export const hub = new MusicHub(
    {
        tidal: new TidalSource(tidalClient, { tierCap: subscriptionCap, preferAtmos: (forDownload) => get(forDownload ? preferAtmosDownload : preferAtmosStream) }),
        youtube: new YouTubeSource(nativeHttp, { mp4Only: __IOS__ }),
        local: new LocalSource(localStore, { exists: fileExists })
    },
    currentSettings,
    {
        get: async (ref, target) => (await linkStore()).get(ref, target),
        put: async (ref, target, counterpart) => (await linkStore()).put(ref, target, counterpart)
    },
    localCopyPorts,
    {
        recentlyPlayed: async () => (await playHistory.recentTracks(RADIO_RECENT_TRACKS)).map((recent) => recent.track),
        allowTrack: (track) => !blockReason(track, currentContentRules()),
        onRadio: (report) => DEV_LOG && console.log('[radio]', JSON.stringify(report))
    }
);

let links: Promise<SqlLinkStore> | undefined;
function linkStore() {
    links ??= getDatabase().then((port) => new SqlLinkStore(port));
    return links;
}

const engine = new StreamAudioEngine();
const streamPrefetch = createStreamPrefetch({ resolve: (track, options) => hub.resolve(track, undefined, options), engine });

export const player = new PlayerController(engine, (track, options) => streamPrefetch.resolve(track, options), {
    onListened: (track, listenedMs) => {
        void playHistory.record(track, listenedMs).catch((error) => console.error('play history', error));
        scrobbleListened(track, listenedMs);
    },
    onStarted: scrobbleStarted,
    autoplay: (seed) => hub.radio(seed),
    isBlocked: (track) => !!blockReason(track, currentContentRules()),
    prefetch: () => get(prefetchTracks) > 0
});
autoplay.subscribe((enabled) => player.setAutoplay(enabled));
startStreamPrefetch(streamPrefetch, player);

export const playerState: Readable<PlayerState> = readable(player.current, (set) => player.subscribe(set));

export const downloads = createDownloads((ref, context) => hub.resolveRef(ref, context));
/** Emits whenever a download changes (progress included, throttled by the manager). The manager is not a store: a row reads `downloads.stateOf` inside a `$derived` that depends on this one. */
export const downloadChanges: Readable<readonly DownloadItem[]> = readable([], (set) => downloads.subscribe(set));

export function playTracks(tracks: readonly Track[], index = 0, context?: QueueContext) {
    return player.playQueue(tracks, index, context);
}

/** Whether the playing track is liked: the heart of Now playing and the like button of the notification / lock screen. */
export const currentLike = createCurrentLike(player, favourites);

const publisher = getNowPlayingPublisher();
publisher.setHandler({
    play: () => void player.play(),
    pause: () => void player.pause(),
    toggle: () => void player.toggle(),
    next: () => void player.next(),
    previous: () => void player.previous(),
    seek: (positionMs) => void player.seek(positionMs),
    seekBy: (deltaMs) => void player.seek(player.current.positionMs + deltaMs),
    toggleLike: () => void currentLike.toggle(),
    stop: () => void player.stop(),
    toggleShuffle: () => player.setShuffle(!player.queue.shuffle),
    cycleRepeat: () => player.setRepeat(player.queue.repeat === 'off' ? 'all' : player.queue.repeat === 'all' ? 'one' : 'off')
});

const SOURCE_LABEL = { tidal: 'Tidal', youtube: 'YouTube Music', local: 'Library' } as const;
const COPY_LABEL = { downloaded: 'Downloaded', library: 'On this device' } as const;
const NOTIFICATION_COVER_SIZE = 640;

let prefetchedArtwork: string | undefined;

let lastPublished = '';

function publish(state: PlayerState) {
    const liked = currentLike.value;
    const publishKey = [state.track?.refs[0]?.id, state.status, state.playing?.ref.id, state.canNext, state.canPrevious, state.shuffle, state.repeat, liked].join('|');
    const next = player.queue.peekNext()?.artwork;
    const nextUrl = artworkUrl(next, NOTIFICATION_COVER_SIZE);
    if (nextUrl && nextUrl !== prefetchedArtwork) {
        prefetchedArtwork = nextUrl;
        void getImagePipeline().prefetchToDiskCache(nextUrl).catch(() => undefined);
    }
    if (publishKey === lastPublished) {
        return;
    }
    lastPublished = publishKey;
    if (!state.track || state.status === 'idle') {
        publisher.update(undefined);
        return;
    }
    const playing = state.playing;
    DEV_LOG && console.log('[player] now playing', state.track.title, state.status, playing ? `${playing.ref.source}${playing.ref.origin ? `/${playing.ref.origin}` : ''} copy=${playing.copy ?? 'none'} ${playing.stream.url.slice(0, 80)}` : '-');
    const quality = playing?.stream.quality;
    const detail = quality?.codec ? ` · ${quality.codec.toUpperCase()}` : quality?.tier ? ` · ${quality.tier}` : '';
    publisher.update({
        title: state.track.title,
        artist: state.track.artists.map((artist) => artist.name).join(', '),
        album: state.track.album?.title,
        artworkUrl: artworkUrl(state.track.artwork, NOTIFICATION_COVER_SIZE),
        sourceLabel: playing ? `${playing.copy ? COPY_LABEL[playing.copy] : SOURCE_LABEL[playing.ref.source]}${detail}` : undefined,
        durationMs: state.durationMs,
        positionMs: state.positionMs,
        playing: state.status === 'playing',
        canNext: state.canNext,
        canPrevious: state.canPrevious,
        shuffle: state.shuffle,
        repeat: state.repeat,
        liked
    });
}

player.subscribe(publish);
currentLike.subscribe(() => publish(player.current));
