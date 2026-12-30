import type { Artwork, Track } from '~/core/model/types';

/** `2 h 51 min`, `48 min`: the length of an album or a playlist. Empty when there is none. */
export function longDuration(durationMs: number): string {
    if (durationMs <= 0) {
        return '';
    }
    const minutes = Math.max(1, Math.round(durationMs / 60_000));
    return minutes >= 60 ? `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min` : `${minutes} min`;
}

/** `42 songs · 2 h 51 min`: the line under the title of a list of songs. */
export function listSummary(count: number, durationMs: number): string {
    return [count ? `${count} ${count === 1 ? 'song' : 'songs'}` : '', longDuration(durationMs)].filter(Boolean).join(' · ');
}

/** The first distinct covers of `tracks`: what the 2 x 2 collage of a list shows. */
export function firstCovers(tracks: readonly Track[], limit = 4): Artwork[] {
    return tracks
        .flatMap((track) => (track.artwork ? [track.artwork] : []))
        .filter((artwork, index, all) => all.findIndex((other) => other.url === artwork.url) === index)
        .slice(0, limit);
}
