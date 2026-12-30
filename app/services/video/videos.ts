import { get, writable } from 'svelte/store';
import type { Video } from '~/core/model/types';
import { addFavouriteVideo, artistVideos, favouriteVideos, removeFavouriteVideo, searchVideos, videoStreamUrl } from '~/sources/tidal/videos';
import { tidalAuth, tidalClient } from '../app';
import { videoQuality } from './videoSettings';

const idOf = (video: Video) => video.refs[0].id;

function userId(): number {
    const { userId: id } = tidalAuth.session;
    if (!id) {
        throw new Error('Sign in to Tidal first');
    }
    return id;
}

const favouriteIds = writable<ReadonlySet<string>>(new Set());
/** The ids of the favourite videos, known after the first `loadFavouriteVideos`. */
export const favouriteVideoIds = { subscribe: favouriteIds.subscribe };

/** The favourite videos, newest first. Also refreshes `favouriteVideoIds`. */
export async function loadFavouriteVideos(signal?: AbortSignal): Promise<Video[]> {
    const videos = await favouriteVideos(tidalClient, userId(), { signal });
    favouriteIds.set(new Set(videos.map(idOf)));
    return videos;
}

let loadedFavourites: Promise<unknown> | undefined;
/** Loads the favourites once, for a screen that only needs to know whether one video is a favourite. */
export function ensureFavouriteVideos(): Promise<unknown> {
    loadedFavourites ??= loadFavouriteVideos().catch((error) => {
        loadedFavourites = undefined;
        throw error;
    });
    return loadedFavourites;
}

/** Adds or removes the favourite. The id set changes first so the heart answers at once, and goes back when Tidal refuses. */
export async function setVideoFavourite(video: Video, favourite: boolean): Promise<void> {
    const id = idOf(video);
    const change = (add: boolean) =>
        favouriteIds.update((ids) => {
            const next = new Set(ids);
            if (add) {
                next.add(id);
            } else {
                next.delete(id);
            }
            return next;
        });
    change(favourite);
    try {
        await (favourite ? addFavouriteVideo(tidalClient, userId(), id) : removeFavouriteVideo(tidalClient, userId(), id));
    } catch (error) {
        change(!favourite);
        throw error;
    }
}

export const loadArtistVideos = (artistId: string, signal?: AbortSignal) => artistVideos(tidalClient, artistId, { signal });

export const searchTidalVideos = (term: string, limit?: number, signal?: AbortSignal) => searchVideos(tidalClient, term, limit, { signal });

export const resolveVideoStream = (video: Video, signal?: AbortSignal) => videoStreamUrl(tidalClient, idOf(video), { signal, quality: get(videoQuality) });
