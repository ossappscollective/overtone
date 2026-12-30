import { longDuration } from '../detail/format';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `3 Jun 2026`. */
export function formatDay(epochMs: number): string {
    const date = new Date(epochMs);
    return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

/** `Created 2 Jan 2024 · Updated 7 Jun 2025`: what the source knows; an update on the day of creation is not repeated. */
export function datesLine(createdAt: number | undefined, updatedAt: number | undefined): string {
    const created = createdAt ? formatDay(createdAt) : '';
    const updated = updatedAt ? formatDay(updatedAt) : '';
    return [created ? `Created ${created}` : '', updated && updated !== created ? `Updated ${updated}` : ''].filter(Boolean).join(' · ');
}

/** The line under the title of a playlist page. */
export function playlistMeta({ durationMs, linked, songs, visibility }: { songs: number; durationMs: number; visibility?: 'public' | 'private'; linked: boolean }): string {
    return ['Playlist', songs ? `${songs} ${songs === 1 ? 'song' : 'songs'}` : '', longDuration(durationMs), visibility === 'public' ? 'Public' : visibility === 'private' ? 'Private' : '', linked ? 'Linked to Tidal' : ''].filter(Boolean).join(' · ');
}
