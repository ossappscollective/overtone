import { identityOf, refId, sameIdentity } from '../library/identity';
import type { SourceId, SourceRef, Track } from '../model/types';

/** A file of this device as a `local` track: the id of its ref is the `local_track` id. */
export interface LocalFile {
    track: Track;
    /** The copy is a finished download, whichever source it came from. */
    downloaded?: boolean;
    /** Source the download was made from. */
    origin?: SourceId;
}

/** What the lookup needs of the device, so it runs in node with fakes. The app backs them with `download`, `local_track` and `entity_link`. */
export interface LocalCopyPorts {
    /** The finished download of exactly this remote ref. */
    download(ref: SourceRef): Promise<LocalFile | undefined>;
    /** Files of the library that may be this recording (same title or same code): `isSameRecording` has the last word. */
    library(track: Track): Promise<readonly LocalFile[]>;
    /** The same song in other sources, as `entity_link` knows it. */
    counterparts?(ref: SourceRef): Promise<readonly SourceRef[]>;
}

export interface LocalCopyOptions {
    /** Master switch: downloaded copies, and scanned files too, play before any stream. */
    offlineFirst: boolean;
    /** Also use scanned files that are not downloads. */
    preferLocalLibrary: boolean;
}

export type LocalCopyKind = 'downloaded' | 'library';

export interface LocalCopy {
    kind: LocalCopyKind;
    /** The `local` ref to play; `origin` says which source a download came from. */
    ref: SourceRef;
}

/** Same ISRC or MusicBrainz id, or same title and lead artist with lengths within the clustering tolerance (edition text is ignored, live and other cuts are not). Tags alone need both lengths. */
export function isSameRecording(wanted: Track, file: Track): boolean {
    const first = identityOf(wanted);
    const second = identityOf(file);
    if (!sameIdentity(first, second)) {
        return false;
    }
    if ((first.code && first.code === second.code) || (first.mbid && first.mbid === second.mbid)) {
        return true;
    }
    return first.measure > 0 && second.measure > 0;
}

function sharesCode(wanted: Track, file: Track): boolean {
    const first = identityOf(wanted);
    const second = identityOf(file);
    return !!((first.code && first.code === second.code) || (first.mbid && first.mbid === second.mbid));
}

async function remoteRefs(track: Track, ports: LocalCopyPorts): Promise<SourceRef[]> {
    const refs = new Map<string, SourceRef>();
    for (const ref of track.refs) {
        refs.set(refId(ref), ref);
        for (const counterpart of (await ports.counterparts?.(ref)) ?? []) {
            refs.set(refId(counterpart), counterpart);
        }
    }
    return [...refs.values()].filter((ref) => ref.source !== 'local');
}

/** Local copies of a song, best first: downloads of any of its refs, then files of the library that are the same recording (an ISRC match before a tag match, then the closest length). A track that already is a local file has nothing to look for. */
export async function findLocalCopies(track: Track, ports: LocalCopyPorts, options: LocalCopyOptions): Promise<LocalCopy[]> {
    if (!options.offlineFirst || track.refs.some((ref) => ref.source === 'local')) {
        return [];
    }
    const found = new Map<string, LocalCopy>();
    const add = (kind: LocalCopyKind, file: LocalFile, origin: SourceId | undefined) => {
        const local = file.track.refs.find((ref) => ref.source === 'local');
        if (local && !found.has(local.id)) {
            found.set(local.id, { kind, ref: origin ? { ...local, origin } : local });
        }
    };
    for (const ref of await remoteRefs(track, ports)) {
        const file = await ports.download(ref);
        if (file) {
            add('downloaded', file, ref.source);
        }
    }
    const matches = (await ports.library(track)).filter((file) => isSameRecording(track, file.track) && (file.downloaded || options.preferLocalLibrary));
    const rank = (file: LocalFile) => [file.downloaded ? 0 : 1, sharesCode(track, file.track) ? 0 : 1, Math.abs(file.track.durationMs - track.durationMs)];
    matches.sort((first, second) => {
        const left = rank(first);
        const right = rank(second);
        return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
    });
    for (const file of matches) {
        add(file.downloaded ? 'downloaded' : 'library', file, file.downloaded ? file.origin : undefined);
    }
    return [...found.values()];
}

/** The line under the source name in Now playing while a copy of this device plays. */
export function offlineCaption(kind: LocalCopyKind | undefined): string | undefined {
    switch (kind) {
        case 'downloaded':
            return 'Offline · downloaded copy';
        case 'library':
            return 'Offline · file on this device';
        default:
            return undefined;
    }
}
