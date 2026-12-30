import type { Artwork, Playlist, SourceId, Track } from '../model/types';
import type { PlaylistInfo } from './PlaylistStore';

export const SOURCE_LABEL: Record<SourceId, string> = { tidal: 'Tidal', youtube: 'YouTube Music', local: 'Local' };

export type TrackAvailability = { playable: true } | { playable: false; reason: 'source-off' | 'unavailable'; message: string };

function names(sources: readonly SourceId[]): string {
    const labels = sources.map((source) => SOURCE_LABEL[source]);
    return labels.length > 1 ? `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}` : labels[0];
}

/** Whether a track of a playlist can play with these sources on. A track that cannot stays in its playlist, greyed, with `message` as its one line. */
export function availabilityOf(track: Track, enabled: readonly SourceId[]): TrackAvailability {
    const usable = track.refs.filter((ref) => enabled.includes(ref.source));
    if (!usable.length) {
        const owners = [...new Set(track.refs.map((ref) => ref.source))];
        return { playable: false, reason: 'source-off', message: owners.length ? `Only on ${names(owners)}, which ${owners.length > 1 ? 'are' : 'is'} off` : 'Not available' };
    }
    if (usable.every((ref) => ref.available === false)) {
        return { playable: false, reason: 'unavailable', message: `Not available on ${names([...new Set(usable.map((ref) => ref.source))])}` };
    }
    return { playable: true };
}

export interface AddTarget {
    id: string;
    name: string;
    /** `local` for the user's own playlists, else the source that owns the playlist. */
    origin: 'local' | SourceId;
    trackCount: number;
    cover: Artwork[];
    sources: SourceId[];
    contains: boolean;
    readOnly: boolean;
    /** Why a read-only row is disabled. */
    disabledReason?: string;
}

/** Rows of the Add to playlist sheet: own playlists first, then the playlists of Tidal / YouTube. Those are disabled unless `writable` has their `source:id` (Tidal playlists the user created), mapped to whether they hold the track. */
export function addTargets(local: readonly { playlist: PlaylistInfo; contains: boolean }[], remote: readonly Playlist[], options: { writable?: ReadonlyMap<string, boolean> } = {}): AddTarget[] {
    return [
        ...local.map(({ playlist, contains }) => ({
            id: playlist.id,
            name: playlist.name,
            origin: 'local' as const,
            trackCount: playlist.trackCount,
            cover: playlist.cover,
            sources: playlist.sources,
            contains,
            readOnly: false
        })),
        ...remote.flatMap((playlist) => {
            const source = playlist.refs[0]?.source;
            const id = source ? `${source}:${playlist.refs[0].id}` : '';
            const writable = options.writable?.has(id) ?? false;
            return source
                ? [
                      {
                          id,
                          name: playlist.title,
                          origin: source,
                          trackCount: playlist.trackCount ?? 0,
                          cover: playlist.artwork ? [playlist.artwork] : [],
                          sources: [source],
                          contains: writable && options.writable?.get(id) === true,
                          readOnly: !writable,
                          disabledReason: writable ? undefined : `${SOURCE_LABEL[source]} playlists are read-only here`
                      }
                  ]
                : [];
        })
    ];
}
