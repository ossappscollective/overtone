import type { SourceId } from '../model/types';

/** A drag of the Settings list, in the indices of the whole list, where the sources are `count` consecutive rows from `first`. */
export function sourceDrag(first: number, count: number, from: number, to: number): { from: number; to: number } | undefined {
    const inside = (index: number) => index >= first && index < first + count;
    return inside(from) && inside(to) && from !== to ? { from: from - first, to: to - first } : undefined;
}

export interface SourceStatusInput {
    /** Songs found on the device (Local). */
    localSongs: number;
    tidalSignedIn: boolean;
    /** First enabled source in the order: the one that plays first. */
    firstEnabled?: SourceId;
}

/** The second line of a row of "Sources and order". */
export function sourceStatus(source: SourceId, { firstEnabled, localSongs, tidalSignedIn }: SourceStatusInput): string {
    const first = firstEnabled === source ? ' · plays first' : '';
    switch (source) {
        case 'local':
            return `${localSongs.toLocaleString('en-US')} ${localSongs === 1 ? 'song' : 'songs'}${first}`;
        case 'tidal':
            return tidalSignedIn ? `Signed in${first}` : 'Signed out · tap to sign in';
        case 'youtube':
            return `Works without an account${first}`;
    }
}
