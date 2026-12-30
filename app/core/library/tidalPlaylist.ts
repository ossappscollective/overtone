import type { Track } from '../model/types';

/** Positions in a playlist of the copies of `target` (by Tidal id), the last first: removing them one after the other leaves the earlier positions valid. */
export function positionsOfTidalTrack(tracks: readonly Track[], target: Track): number[] {
    const ids = new Set(target.refs.filter((ref) => ref.source === 'tidal').map((ref) => ref.id));
    return tracks.flatMap((track, index) => (track.refs.some((ref) => ref.source === 'tidal' && ids.has(ref.id)) ? [index] : [])).reverse();
}
