import { DURATION_TOLERANCE_MS } from '../match/cluster';
import { albumFingerprint, artistKey, normalizeIsrc, normalizeUpc, trackFingerprint } from '../match/normalize';
import type { Album, Artist, SourceId, SourceRef, Track } from '../model/types';

export type IdentityKind = 'track' | 'album' | 'artist';
export type IdentityEntity = Track | Album | Artist;

/** What two copies of one thing have in common, whichever source they come from: the same rules `core/match` clusters with, kept as plain columns so a store can persist them. */
export interface Identity {
    kind: IdentityKind;
    /** ISRC for a track, UPC for an album. */
    code?: string;
    mbid?: string;
    /** `title-core|primary artist` for a track or album, the folded name for an artist. */
    fp: string;
    /** Track: duration in ms. Album: track count. Artist: 0. Zero means unknown. */
    measure: number;
}

const ALBUM_COUNT_TOLERANCE = 2;

export function identityOf(entity: IdentityEntity): Identity {
    switch (entity.kind) {
        case 'track':
            return { kind: 'track', code: normalizeIsrc(entity.isrc), mbid: entity.mbid || undefined, fp: trackFingerprint(entity), measure: Math.max(0, entity.durationMs) };
        case 'album':
            return { kind: 'album', code: normalizeUpc(entity.upc), mbid: entity.mbid || undefined, fp: albumFingerprint(entity), measure: entity.trackCount ?? 0 };
        case 'artist':
            return { kind: 'artist', mbid: entity.mbid || undefined, fp: artistKey(entity.name), measure: 0 };
    }
}

/** Stable text for an identity, strongest id first. */
export function identityKey(identity: Identity): string {
    if (identity.code) {
        return `${identity.kind === 'album' ? 'upc' : 'isrc'}:${identity.code}`;
    }
    return identity.mbid ? `mbid:${identity.mbid}` : `fp:${identity.fp}`;
}

function measuresAgree(kind: IdentityKind, first: number, second: number): boolean {
    if (!first || !second || kind === 'artist') {
        return true;
    }
    return Math.abs(first - second) <= (kind === 'track' ? DURATION_TOLERANCE_MS : ALBUM_COUNT_TOLERANCE);
}

export function sameIdentity(first: Identity, second: Identity): boolean {
    if (first.kind !== second.kind) {
        return false;
    }
    if (first.code && first.code === second.code) {
        return true;
    }
    if (first.mbid && first.mbid === second.mbid) {
        return true;
    }
    return first.fp !== '' && first.fp === second.fp && measuresAgree(first.kind, first.measure, second.measure);
}

export const refId = (ref: SourceRef) => `${ref.source}:${ref.id}`;

/** Sources an entity can be found under: a downloaded copy counts for the source it came from as well as for `local`. */
export function refSources(refs: readonly SourceRef[]): Set<SourceId> {
    const sources = new Set<SourceId>();
    for (const ref of refs) {
        sources.add(ref.source);
        if (ref.origin) {
            sources.add(ref.origin);
        }
    }
    return sources;
}

function append<T>(map: Map<string, T[]>, key: string, value: T) {
    const list = map.get(key);
    if (list) {
        list.push(value);
    } else {
        map.set(key, [value]);
    }
}

/** Finds, among values added with their identity and refs, the ones that are the same thing as a candidate: the same source ref, the same ISRC / UPC / MBID, or the same fingerprint with a compatible duration. */
export class IdentityIndex<T> {
    private readonly byRef = new Map<string, T[]>();
    private readonly byCode = new Map<string, T[]>();
    private readonly byMbid = new Map<string, T[]>();
    private readonly byFingerprint = new Map<string, T[]>();
    private readonly identities = new Map<T, Identity>();

    add(value: T, identity: Identity, refs: readonly SourceRef[]): void {
        this.identities.set(value, identity);
        for (const ref of refs) {
            append(this.byRef, refId(ref), value);
        }
        if (identity.code) {
            append(this.byCode, identity.code, value);
        }
        if (identity.mbid) {
            append(this.byMbid, identity.mbid, value);
        }
        if (identity.fp) {
            append(this.byFingerprint, identity.fp, value);
        }
    }

    findByRefs(refs: readonly SourceRef[]): T[] {
        return [...new Set(refs.flatMap((ref) => this.byRef.get(refId(ref)) ?? []))];
    }

    find(identity: Identity, refs: readonly SourceRef[]): T[] {
        const found = new Set(this.findByRefs(refs));
        for (const value of (identity.code ? this.byCode.get(identity.code) : undefined) ?? []) {
            found.add(value);
        }
        for (const value of (identity.mbid ? this.byMbid.get(identity.mbid) : undefined) ?? []) {
            found.add(value);
        }
        for (const value of this.byFingerprint.get(identity.fp) ?? []) {
            const other = this.identities.get(value);
            if (other && measuresAgree(identity.kind, identity.measure, other.measure)) {
                found.add(value);
            }
        }
        return [...found];
    }
}
