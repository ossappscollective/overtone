import { navigate } from '@shared/utils/svelte/ui';
import type { Video } from '~/core/model/types';
import { loadFavouriteVideos } from '~/services/video/videos';

/** The video player screen. It takes the audio player's place: music pauses while it is open. */
export async function openVideo(video: Video): Promise<void> {
    try {
        const VideoPlayerPage = (await import('./VideoPlayerPage.svelte')).default;
        navigate({ page: VideoPlayerPage, props: { video } });
    } catch (error) {
        console.error('open video', video.title, error);
    }
}

/** A page that lists videos (Library ▸ Videos, "Show all" of the artist rail). */
export async function openVideoList(title: string, load: () => Promise<Video[]>): Promise<void> {
    try {
        const VideoListPage = (await import('./VideoListPage.svelte')).default;
        navigate({ page: VideoListPage, props: { title, load } });
    } catch (error) {
        console.error('open video list', title, error);
    }
}

export const openFavouriteVideos = () => openVideoList('Videos', () => loadFavouriteVideos());
