import { albumFingerprint, artistKey, normalizeIsrc, normalizeUpc, trackFingerprint } from './normalize';
import type { Album, Artist, Track } from '../model/types';

export const DURATION_TOLERANCE_MS = 3000;

class DisjointSet {
    private readonly parents: number[];

    constructor(size: number) {
        this.parents = Array.from({ length: size }, (_, index) => index);
    }

    find(index: number): number {
        let root = index;
        while (this.parents[root] !== root) {
            root = this.parents[root];
        }
        let cursor = index;
        while (this.parents[cursor] !== root) {
            const next = this.parents[cursor];
            this.parents[cursor] = root;
            cursor = next;
        }
        return root;
    }

    union(first: number, second: number) {
        const firstRoot = this.find(first);
        const secondRoot = this.find(second);
        if (firstRoot !== secondRoot) {
            this.parents[Math.max(firstRoot, secondRoot)] = Math.min(firstRoot, secondRoot);
        }
    }
}

function groupBy<T>(items: readonly T[], keyOf: (item: T, index: number) => string | undefined): Map<string, number[]> {
    const groups = new Map<string, number[]>();
    items.forEach((item, index) => {
        const key = keyOf(item, index);
        if (!key) {
            return;
        }
        const group = groups.get(key);
        if (group) {
            group.push(index);
        } else {
            groups.set(key, [index]);
        }
    });
    return groups;
}

function unionAll(set: DisjointSet, group: readonly number[]) {
    for (let position = 1; position < group.length; position++) {
        set.union(group[0], group[position]);
    }
}

function collect<T>(items: readonly T[], set: DisjointSet): T[][] {
    const clusters = new Map<number, T[]>();
    items.forEach((item, index) => {
        const root = set.find(index);
        const cluster = clusters.get(root);
        if (cluster) {
            cluster.push(item);
        } else {
            clusters.set(root, [item]);
        }
    });
    return [...clusters.entries()].sort(([first], [second]) => first - second).map(([, cluster]) => cluster);
}

/** Single linkage on the duration: neighbours closer than the tolerance end up in one chain, however long the chain. */
function unionByDuration<T>(set: DisjointSet, items: readonly T[], group: readonly number[], durationOf: (item: T) => number | undefined) {
    const withDuration = group.filter((index) => durationOf(items[index]) !== undefined).sort((first, second) => (durationOf(items[first]) ?? 0) - (durationOf(items[second]) ?? 0));
    const withoutDuration = group.filter((index) => durationOf(items[index]) === undefined);
    for (let position = 1; position < withDuration.length; position++) {
        const gap = (durationOf(items[withDuration[position]]) ?? 0) - (durationOf(items[withDuration[position - 1]]) ?? 0);
        if (gap <= DURATION_TOLERANCE_MS) {
            set.union(withDuration[position - 1], withDuration[position]);
        }
    }
    // a source that does not tell the length cannot be told apart: it joins the first chain
    if (withDuration.length && withoutDuration.length) {
        for (const index of withoutDuration) {
            set.union(withDuration[0], index);
        }
    } else {
        unionAll(set, withoutDuration);
    }
}

export function clusterTracks(tracks: readonly Track[]): Track[][] {
    const set = new DisjointSet(tracks.length);
    for (const group of groupBy(tracks, (track) => normalizeIsrc(track.isrc)).values()) {
        unionAll(set, group);
    }
    for (const group of groupBy(tracks, (track) => track.mbid).values()) {
        unionAll(set, group);
    }
    for (const group of groupBy(tracks, trackFingerprint).values()) {
        unionByDuration(set, tracks, group, (track) => (track.durationMs > 0 ? track.durationMs : undefined));
    }
    return collect(tracks, set);
}

const TRACK_COUNT_TOLERANCE = 2;

export function clusterAlbums(albums: readonly Album[]): Album[][] {
    const set = new DisjointSet(albums.length);
    for (const group of groupBy(albums, (album) => normalizeUpc(album.upc)).values()) {
        unionAll(set, group);
    }
    for (const group of groupBy(albums, (album) => album.mbid).values()) {
        unionAll(set, group);
    }
    for (const group of groupBy(albums, albumFingerprint).values()) {
        const counted = group.filter((index) => albums[index].trackCount);
        const uncounted = group.filter((index) => !albums[index].trackCount);
        const ordered = [...counted].sort((first, second) => (albums[first].trackCount ?? 0) - (albums[second].trackCount ?? 0));
        for (let position = 1; position < ordered.length; position++) {
            const gap = (albums[ordered[position]].trackCount ?? 0) - (albums[ordered[position - 1]].trackCount ?? 0);
            if (gap <= TRACK_COUNT_TOLERANCE) {
                set.union(ordered[position - 1], ordered[position]);
            }
        }
        if (ordered.length) {
            for (const index of uncounted) {
                set.union(ordered[0], index);
            }
        } else {
            unionAll(set, uncounted);
        }
    }
    return collect(albums, set);
}

export interface ArtistClusterOptions {
    /** Album fingerprints known for an artist copy. Two same-name artists with known and disjoint discographies are different people. */
    discographyOf?: (artist: Artist) => ReadonlySet<string> | undefined;
}

export function clusterArtists(artists: readonly Artist[], options: ArtistClusterOptions = {}): Artist[][] {
    const set = new DisjointSet(artists.length);
    for (const group of groupBy(artists, (artist) => artist.mbid).values()) {
        unionAll(set, group);
    }
    for (const group of groupBy(artists, (artist) => artistKey(artist.name)).values()) {
        const discographies = group.map((index) => options.discographyOf?.(artists[index]));
        for (let position = 1; position < group.length; position++) {
            const earlier = discographies[position - 1];
            const current = discographies[position];
            const disjoint = earlier && current && earlier.size > 0 && current.size > 0 && ![...current].some((fingerprint) => earlier.has(fingerprint));
            if (!disjoint) {
                set.union(group[position - 1], group[position]);
            }
        }
    }
    return collect(artists, set);
}
