import { artistKey, normalizeIsrc, trackFingerprint } from '../match/normalize';
import type { ArtistLite, Track } from '../model/types';

/** An artist or a track the user turned away. `keys` are the identities it is known by: source ids, and the name (artist) or the title and lead artist (track), so a copy in another source matches too. */
export interface BlockedEntry {
    kind: 'artist' | 'track';
    /** Shown in the list that takes the block back. */
    name: string;
    keys: string[];
}

export interface ContentRules {
    allowExplicit: boolean;
    blocked: readonly BlockedEntry[];
}

export type BlockReason = 'explicit' | 'artist' | 'track';

const refKeys = (refs: readonly { source: string; id: string }[]) => refs.map((ref) => `${ref.source}:${ref.id}`);

export function artistEntry(artist: Pick<ArtistLite, 'name' | 'refs'>): BlockedEntry {
    return { kind: 'artist', name: artist.name, keys: [...refKeys(artist.refs), `name:${artistKey(artist.name)}`] };
}

export function trackEntry(track: Track): BlockedEntry {
    const isrc = normalizeIsrc(track.isrc);
    return { kind: 'track', name: `${track.title} · ${track.artists.map((artist) => artist.name).join(', ')}`, keys: [...refKeys(track.refs), ...(isrc ? [`isrc:${isrc}`] : []), `fp:${trackFingerprint(track)}`] };
}

const sameEntry = (left: BlockedEntry, right: BlockedEntry) => left.kind === right.kind && left.keys.some((key) => right.keys.includes(key));

export function isArtistBlocked(artist: Pick<ArtistLite, 'name' | 'refs'>, blocked: readonly BlockedEntry[]): boolean {
    const entry = artistEntry(artist);
    return blocked.some((candidate) => sameEntry(candidate, entry));
}

export function isTrackBlocked(track: Track, blocked: readonly BlockedEntry[]): boolean {
    const entry = trackEntry(track);
    return blocked.some((candidate) => sameEntry(candidate, entry));
}

/** Why a track must not play, or undefined when it may. */
export function blockReason(track: Track, rules: ContentRules): BlockReason | undefined {
    if (isTrackBlocked(track, rules.blocked)) {
        return 'track';
    }
    if (track.artists.some((artist) => isArtistBlocked(artist, rules.blocked))) {
        return 'artist';
    }
    return !rules.allowExplicit && track.explicit ? 'explicit' : undefined;
}

export function addBlocked(list: readonly BlockedEntry[], entry: BlockedEntry): BlockedEntry[] {
    return list.some((candidate) => sameEntry(candidate, entry)) ? [...list] : [...list, entry];
}

export function removeBlocked(list: readonly BlockedEntry[], entry: BlockedEntry): BlockedEntry[] {
    return list.filter((candidate) => !sameEntry(candidate, entry));
}

export function filterTracks(tracks: readonly Track[], rules: ContentRules): Track[] {
    return tracks.filter((track) => !blockReason(track, rules));
}
