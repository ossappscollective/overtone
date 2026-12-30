import type { Video } from '~/core/model/types';
import { DEFAULT_VIDEO_QUALITY, type VideoQuality } from '~/core/video/quality';
import { type CallOptions, NEVER_CACHE, type Page, type TidalClient } from './client';
import { TIDAL } from './config';
import { type FetchAllOptions, fetchAll, getJson } from './http';
import { type TidalArtistJson, mapArtistLite } from './mappers';

export interface TidalVideoJson {
    id: number;
    title: string;
    volumeNumber?: number;
    trackNumber?: number;
    /** Null for some videos. */
    releaseDate?: string | null;
    imagePath?: string | null;
    imageId?: string | null;
    /** Seconds. */
    duration: number;
    /** `MP4_1080P`... video quality is not the audio quality. */
    quality?: string;
    streamReady?: boolean;
    allowStreaming?: boolean;
    explicit?: boolean;
    popularity?: number;
    /** `Music Video`... */
    type?: string;
    artist?: TidalArtistJson;
    artists?: TidalArtistJson[];
}

export interface TidalVideoPlaybackJson {
    /** Base64 of `{ mimeType, urls }`. */
    manifest: string;
}

const THUMBNAIL = { width: 640, height: 360 };

function mapThumbnail(imageId: string | null | undefined): Video['artwork'] {
    return imageId ? { url: `${TIDAL.imageUrl}/${imageId.replace(/-/g, '/')}/${THUMBNAIL.width}x${THUMBNAIL.height}.jpg` } : undefined;
}

export function mapVideo(json: TidalVideoJson): Video {
    const artists = json.artists?.length ? json.artists : json.artist ? [json.artist] : [];
    return {
        kind: 'video',
        title: json.title,
        artists: artists.map(mapArtistLite),
        durationMs: json.duration * 1000,
        explicit: json.explicit,
        releaseDate: json.releaseDate?.slice(0, 10) || undefined,
        available: json.allowStreaming !== false && json.streamReady !== false,
        refs: [{ source: 'tidal', id: String(json.id) }],
        artwork: mapThumbnail(json.imageId)
    };
}

/** The HLS master playlist of a `playbackinfo` answer, undefined when the manifest is empty or unreadable. */
export function parseVideoStreamUrl(info: TidalVideoPlaybackJson): string | undefined {
    try {
        const manifest = JSON.parse(atob(info.manifest)) as { urls?: string[] };
        return manifest.urls?.[0];
    } catch {
        return undefined;
    }
}

export async function videoById(client: TidalClient, id: string, options: CallOptions = {}): Promise<Video> {
    return mapVideo(await getJson<TidalVideoJson>(client, `videos/${id}`, {}, options));
}

/** The HLS url of the video. Signed and short lived: ask right before playing. */
export async function videoStreamUrl(client: TidalClient, id: string, options: CallOptions & { quality?: VideoQuality } = {}): Promise<string> {
    const { quality = DEFAULT_VIDEO_QUALITY, ...callOptions } = options;
    const info = await getJson<TidalVideoPlaybackJson>(client, `videos/${id}/playbackinfo`, { videoquality: quality, playbackmode: 'STREAM', assetpresentation: 'FULL' }, { ...callOptions, cache: NEVER_CACHE });
    const url = parseVideoStreamUrl(info);
    if (!url) {
        throw new Error('Tidal returned no stream for this video');
    }
    return url;
}

export async function artistVideos(client: TidalClient, artistId: string, options: CallOptions = {}): Promise<Video[]> {
    const page = await getJson<Page<TidalVideoJson>>(client, `artists/${artistId}/videos`, { limit: 50 }, options);
    return page.items.map(mapVideo);
}

export async function searchVideos(client: TidalClient, term: string, limit = 20, options: CallOptions = {}): Promise<Video[]> {
    const answer = await getJson<{ videos?: Page<TidalVideoJson> }>(client, 'search/', { query: term, types: 'VIDEOS', limit }, { ...options, cache: { maxAgeSeconds: 60 } });
    return (answer.videos?.items ?? []).map(mapVideo);
}

/** The favourite videos, newest first (Tidal's default order repeats and skips items across pages, so the order is asked for). */
export async function favouriteVideos(client: TidalClient, userId: number, options: FetchAllOptions = {}): Promise<Video[]> {
    const entries = await fetchAll<{ item: TidalVideoJson }>(client, `users/${userId}/favorites/videos`, { order: 'DATE', orderDirection: 'DESC' }, { ...options, cache: NEVER_CACHE });
    return entries.map((entry) => mapVideo(entry.item));
}

export function addFavouriteVideo(client: TidalClient, userId: number, id: string, options: CallOptions = {}): Promise<void> {
    return client.write('POST', `users/${userId}/favorites/videos`, { videoIds: id }, options);
}

export function removeFavouriteVideo(client: TidalClient, userId: number, id: string, options: CallOptions = {}): Promise<void> {
    return client.write('DELETE', `users/${userId}/favorites/videos/${id}`, {}, options);
}
