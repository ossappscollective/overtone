import type { Video } from '~/core/model/types';

export const videoArtists = (video: Video) => video.artists.map((artist) => artist.name).join(', ');

/** `Artist, Artist · 2000`: the line under a video title. */
export function videoSubtitle(video: Video): string {
    return [videoArtists(video), video.releaseDate?.slice(0, 4)].filter(Boolean).join(' · ');
}
