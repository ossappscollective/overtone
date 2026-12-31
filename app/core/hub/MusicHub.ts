import { emptySearchResults, SOURCE_IDS, type Album, type AlbumPage, type Artist, type ArtistPage, type BrowseMode, type Entity, type Playlist, type PlaylistPage, type SearchResults, type SourceId, type SourceRef, type Track } from '../model/types';
import { bridgeQuery, pickAlbumCounterpart, pickArtistCounterpart, pickTrackCounterpart } from '../unify/bridge';
import { mergeSearchResults, fuseRanks, type UnifiedSearchResults } from '../unify/fusion';
import { mergeAlbums, mergeArtistCopies, mergeTrackCopies, mergeTracks } from '../unify/merge';
import { type ResolvedPlayback, resolvePlayback } from '../unify/playback';
import { type PriorityConfig, sortRefs } from '../unify/priority';
import { findLocalCopies, type LocalCopyPorts } from '../player/localCopy';
import type { ResolveOptions } from '../player/PlayerController';
import type { Source, StreamContext, StreamInfo } from '../source';
import { mergeRadio, type RadioList } from './radio';

export interface HubSettings {
    mode: BrowseMode;
    priority: PriorityConfig;
    /** Ceiling per source; Tidal HLS asks for it, YouTube picks a bitrate under it. */
    streamContext: Omit<StreamContext, 'signal'>;
    searchTimeoutMs: number;
    /** Scanned files of the same recording play before a stream, when `priority.offlineFirst` is on. Defaults to on. */
    preferLocalLibrary?: boolean;
}


/** Remembers which counterpart of an entity was found in which source, so bridging searches once. The app backs it with the `entity_link` table. */
export interface LinkStore {
    get(ref: SourceRef, target: SourceId): Promise<SourceRef | null | undefined>;
    put(ref: SourceRef, target: SourceId, counterpart: SourceRef | null): Promise<void>;
}

export const memoryLinkStore = (): LinkStore => {
    const links = new Map<string, SourceRef | null>();
    const keyOf = (ref: SourceRef, target: SourceId) => `${ref.source}:${ref.id}>${target}`;
    return {
        get: async (ref, target) => links.get(keyOf(ref, target)),
        put: async (ref, target, counterpart) => {
            links.set(keyOf(ref, target), counterpart);
        }
    };
};

function withTimeout<T>(promise: Promise<T>, milliseconds: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('timeout')), milliseconds);
        promise.then(
            (value) => {
                clearTimeout(timer);
                resolve(value);
            },
            (error) => {
                clearTimeout(timer);
                reject(error);
            }
        );
    });
}

/** What a radio asked of each source, for the log: how many tracks it gave, or why it gave none. */
export interface RadioReport {
    seed: string;
    sources: Partial<Record<SourceId, { count: number } | { error: string }>>;
    /** Tracks in the merged radio. */
    total: number;
}

export interface HubHooks {
    /** What the user played lately, newest first: a radio leaves those songs out. */
    recentlyPlayed?: () => Promise<readonly Track[]>;
    onRadio?: (report: RadioReport) => void;
    /** False for a track the user turned away (explicit with the filter on, a blocked artist or track): it is left out of search results and radios. */
    allowTrack?: (track: Track) => boolean;
}

export interface SearchProgress {
    results: UnifiedSearchResults;
    answered: SourceId[];
    failed: SourceId[];
    done: boolean;
}

/** What the screens talk to. Fans a request out to the sources the mode enables, merges the answers, and plays through the priority list. */
export class MusicHub {
    constructor(
        private readonly sources: Partial<Record<SourceId, Source>>,
        private readonly settings: () => HubSettings,
        private readonly links: LinkStore = memoryLinkStore(),
        private readonly localFiles?: Omit<LocalCopyPorts, 'counterparts'>,
        private readonly hooks: HubHooks = {}
    ) {}

    enabledSources(): Source[] {
        const { mode, priority } = this.settings();
        const wanted = mode === 'unified' ? priority.order : [mode];
        return wanted.map((id) => this.sources[id]).filter((source): source is Source => !!source);
    }

    /** `onProgress` fires each time a source answers, so a slow source never holds the others back. */
    async search(query: string, onProgress?: (progress: SearchProgress) => void, signal?: AbortSignal): Promise<SearchProgress> {
        const { priority, searchTimeoutMs } = this.settings();
        const perSource: Partial<Record<SourceId, SearchResults>> = {};
        const answered: SourceId[] = [];
        const failed: SourceId[] = [];
        const snapshot = (done: boolean): SearchProgress => {
            const results = mergeSearchResults(perSource, priority);
            const { allowTrack } = this.hooks;
            return { results: allowTrack ? { ...results, tracks: results.tracks.filter(allowTrack) } : results, answered: [...answered], failed: [...failed], done };
        };
        await Promise.all(
            this.enabledSources().map(async (source) => {
                try {
                    perSource[source.id] = await withTimeout(source.search(query, { signal }), searchTimeoutMs);
                    answered.push(source.id);
                } catch (error) {
                    if (signal?.aborted) {
                        return;
                    }
                    perSource[source.id] = emptySearchResults();
                    failed.push(source.id);
                }
                if (!signal?.aborted) {
                    onProgress?.(snapshot(false));
                }
            })
        );
        return snapshot(true);
    }

    /** The artist page of every source that knows the artist, bridged by name to the enabled sources that do not, merged into one. */
    async artist(artist: Artist, signal?: AbortSignal): Promise<ArtistPage> {
        const refs = sortRefs(await this.completeRefs(artist, (source) => source.search(artist.name, { limit: 10, signal }).then((results) => results.artists), pickArtistCounterpart), this.settings().priority);
        const pages = await Promise.all(
            refs.map(async (ref) => {
                try {
                    return await this.sources[ref.source]?.artist(ref.id, { signal });
                } catch {
                    return undefined;
                }
            })
        );
        const found = pages.filter((page): page is ArtistPage => !!page);
        if (!found.length) {
            return { artist, topTracks: [], albums: [], similar: [] };
        }
        const withBio = found.find((page) => page.bio);
        return { ...this.mergeArtistPages(found), bioSource: withBio?.artist.refs[0]?.source };
    }

    /** The playlists of the user's account at each enabled source that has one. A source that cannot answer (signed out) is left out. */
    async accountPlaylists(signal?: AbortSignal): Promise<Playlist[]> {
        const lists = await Promise.all(
            this.enabledSources().map(async (source) => {
                try {
                    return (await source.account?.playlists(signal)) ?? [];
                } catch {
                    return [];
                }
            })
        );
        return lists.flat();
    }

    async album(album: Album, signal?: AbortSignal): Promise<AlbumPage> {
        const refs = await this.completeRefs(album, (source) => source.search(`${album.artists[0]?.name ?? ''} ${album.title}`, { limit: 10, signal }).then((results) => results.albums), pickAlbumCounterpart);
        const pages = (
            await Promise.all(
                sortRefs(refs, this.settings().priority).map(async (ref) => {
                    try {
                        return await this.sources[ref.source]?.album(ref.id, { signal });
                    } catch {
                        return undefined;
                    }
                })
            )
        ).filter((page): page is AlbumPage => !!page);
        if (!pages.length) {
            throw new Error(`No source has the album "${album.title}"`);
        }
        const { priority } = this.settings();
        const lead = pages[0];
        const [mergedAlbum] = mergeAlbums(pages.map((page) => page.album), priority);
        const others = pages.slice(1).flatMap((page) => page.tracks);
        const tracks = lead.tracks.map((track) => {
            const copies = [track, ...others.filter((candidate) => pickTrackCounterpart(track, [candidate]))];
            return mergeTrackCopies(copies, priority);
        });
        return { album: mergedAlbum, tracks };
    }

    /**
     * Tracks that sound like the seed. Every enabled source is asked in parallel for its own radio (the seed is looked up in a source that does not have it first), a failing or slow source is left out,
     * and the answers are merged as `mergeRadio` says: interleaved by source priority, the seed and what was played lately removed.
     */
    async radio(seed: Entity): Promise<Track[]> {
        const { priority, searchTimeoutMs } = this.settings();
        const origin = seed.kind === 'album' ? artistOfAlbum(seed) : seed;
        if (!origin) {
            return [];
        }
        const report: RadioReport['sources'] = {};
        const [lists, recent] = await Promise.all([
            Promise.all(
                this.enabledSources()
                    .filter((source) => source.capabilities.radio)
                    .map(async (source): Promise<RadioList> => {
                        try {
                            const tracks = await withTimeout(this.radioOf(source, origin), searchTimeoutMs * 2);
                            report[source.id] = { count: tracks.length };
                            return { source: source.id, tracks };
                        } catch (error) {
                            report[source.id] = { error: error instanceof Error ? error.message : String(error) };
                            return { source: source.id, tracks: [] };
                        }
                    })
            ),
            Promise.resolve(this.hooks.recentlyPlayed?.()).then((played) => played ?? [], () => [])
        ]);
        const { allowTrack } = this.hooks;
        const merged = mergeRadio(lists, { priority, seed: origin, recent });
        const tracks = allowTrack ? merged.filter(allowTrack) : merged;
        this.hooks.onRadio?.({ seed: origin.kind === 'artist' ? origin.name : origin.kind === 'track' ? origin.title : '', sources: report, total: tracks.length });
        return tracks;
    }

    private async radioOf(source: Source, seed: Entity): Promise<Track[]> {
        const target = await this.seedIn(source, seed);
        return target ? source.radio(target) : [];
    }

    /** The seed as `source` knows it: itself when it has a ref there, else its counterpart found by search (remembered), else for a song its lead artist. */
    private async seedIn(source: Source, seed: Entity): Promise<Entity | undefined> {
        if (seed.refs.some((ref) => ref.source === source.id)) {
            return seed;
        }
        if (this.settings().mode !== 'unified' || !source.capabilities.search) {
            return undefined;
        }
        if (seed.kind === 'artist') {
            return this.findArtist(source, seed);
        }
        if (seed.kind !== 'track') {
            return undefined;
        }
        const home = seed.refs[0];
        const cached = home ? await this.links.get(home, source.id) : undefined;
        if (cached) {
            return { ...seed, refs: [cached] };
        }
        if (cached === undefined) {
            const match = pickTrackCounterpart(seed, (await source.search(bridgeQuery(seed), { limit: 10 })).tracks);
            if (home) {
                await this.links.put(home, source.id, match?.candidate.refs[0] ?? null);
            }
            if (match) {
                return match.candidate;
            }
        }
        const lead = seed.artists[0];
        if (!lead) {
            return undefined;
        }
        const artist: Artist = { kind: 'artist', name: lead.name, mbid: lead.mbid, refs: lead.refs };
        return artist.refs.some((ref) => ref.source === source.id) ? artist : this.findArtist(source, artist);
    }

    private async findArtist(source: Source, artist: Artist): Promise<Artist | undefined> {
        return pickArtistCounterpart(artist, (await source.search(artist.name, { limit: 10 })).artists)?.candidate;
    }

    /** The tracks of a playlist, from the first source of its refs that answers. */
    async playlist(playlist: Playlist, signal?: AbortSignal): Promise<PlaylistPage> {
        for (const ref of sortRefs(playlist.refs, this.settings().priority)) {
            try {
                const page = await this.sources[ref.source]?.playlist(ref.id, { signal });
                if (page) {
                    return page;
                }
            } catch {
                // the next source may have it
            }
        }
        throw new Error(`No source has the playlist "${playlist.title}"`);
    }

    /** The stream of one ref in its own source, no priority walk: what a download needs. */
    resolveRef(ref: SourceRef, context: StreamContext): Promise<StreamInfo> {
        const source = this.sources[ref.source];
        return source ? source.resolveStream(ref, context) : Promise.reject(new Error(`Source ${ref.source} is not available`));
    }

    /** Plays a downloaded or scanned copy of the song when there is one (unless the user pinned a source), else resolves the stream through the priority list, falling back from one source to the next. */
    async resolve(track: Track, signal?: AbortSignal, options: ResolveOptions = {}): Promise<ResolvedPlayback> {
        const { priority, streamContext, preferLocalLibrary } = this.settings();
        const context = { ...streamContext, signal };
        const pinned = options.skipLocalCopy || track.pinnedSource || !priority.order.includes('local');
        const local = pinned ? undefined : await this.resolveLocalCopy(track, { offlineFirst: !!priority.offlineFirst, preferLocalLibrary: preferLocalLibrary ?? true }, context);
        if (local) {
            return local;
        }
        const streamable = options.skipLocalCopy && track.refs.some((ref) => ref.source !== 'local') ? { ...track, refs: track.refs.filter((ref) => ref.source !== 'local') } : track;
        const playback = await resolvePlayback(
            streamable,
            priority,
            (ref, streamOf) => {
                const source = this.sources[ref.source];
                if (!source) {
                    return Promise.reject(new Error(`Source ${ref.source} is not available`));
                }
                return source.resolveStream(ref, streamOf);
            },
            context
        );
        return playback.ref.source === 'local' ? { ...playback, copy: playback.ref.origin ? 'downloaded' : 'library' } : playback;
    }

    /** A copy that cannot be found, or whose file is gone, only means the track streams: this never throws. */
    private async resolveLocalCopy(track: Track, options: { offlineFirst: boolean; preferLocalLibrary: boolean }, context: StreamContext): Promise<ResolvedPlayback | undefined> {
        const local = this.sources.local;
        if (!local || !this.localFiles) {
            return undefined;
        }
        try {
            const copies = await findLocalCopies(track, { ...this.localFiles, counterparts: (ref) => this.linkedRefs(ref) }, options);
            for (const copy of copies) {
                try {
                    return { ref: copy.ref, stream: await local.resolveStream(copy.ref, context), skipped: [], copy: copy.kind };
                } catch {
                    // the file was deleted since it was indexed: the next copy, then the stream
                }
            }
        } catch {
            // the stores are not ready or broke: stream
        }
        return undefined;
    }

    /** What `entity_link` already knows of a ref in the other remote sources; no search is made. */
    private async linkedRefs(ref: SourceRef): Promise<SourceRef[]> {
        const found: SourceRef[] = [];
        for (const target of SOURCE_IDS) {
            if (target !== 'local' && target !== ref.source) {
                const counterpart = await this.links.get(ref, target);
                if (counterpart) {
                    found.push(counterpart);
                }
            }
        }
        return found;
    }

    private mergeArtistPages(pages: ArtistPage[]): ArtistPage {
        const { priority } = this.settings();
        if (pages.length === 1) {
            return pages[0];
        }
        const sources = (page: ArtistPage) => page.artist.refs[0].source;
        const topLists = pages.map((page) => ({ source: sources(page), items: page.topTracks }));
        const merged = mergeTracks(
            topLists.flatMap((list) => list.items),
            priority
        );
        const byRef = new Map(merged.flatMap((track) => track.refs.map((ref) => [`${ref.source}:${ref.id}`, track] as const)));
        const similarCopies = pages.flatMap((page) => page.similar);
        const similarMerged = mergeAllArtists(similarCopies, priority);
        const similarByRef = new Map(similarMerged.flatMap((artist) => artist.refs.map((ref) => [`${ref.source}:${ref.id}`, artist] as const)));
        return {
            artist: mergeArtistCopies(
                pages.map((page) => page.artist),
                priority
            ),
            bio: pages.find((page) => page.bio)?.bio,
            topTracks: fuseRanks(
                topLists.map((list) => ({ source: list.source, items: list.items.map((item) => byRef.get(`${item.refs[0].source}:${item.refs[0].id}`)).filter((track): track is Track => !!track) })),
                priority
            ).map(({ item }) => item),
            albums: mergeAlbums(
                pages.flatMap((page) => page.albums),
                priority
            ).sort((first, second) => (second.releaseDate ?? '').localeCompare(first.releaseDate ?? '')),
            appearsOn: mergeAlbums(
                pages.flatMap((page) => page.appearsOn ?? []),
                priority
            ).sort((first, second) => (second.releaseDate ?? '').localeCompare(first.releaseDate ?? '')),
            similar: fuseRanks(
                pages.map((page) => ({ source: sources(page), items: page.similar.map((item) => similarByRef.get(`${item.refs[0].source}:${item.refs[0].id}`)).filter((artist): artist is Artist => !!artist) })),
                priority
            ).map(({ item }) => item)
        };
    }

    /** The refs of `entity` plus, for each enabled source it has none in, the counterpart a search finds there. A miss is remembered too. */
    private async completeRefs<T extends Album | Artist>(entity: T, searchIn: (source: Source) => Promise<T[]>, pick: (target: T, candidates: readonly T[]) => { candidate: T } | undefined): Promise<SourceRef[]> {
        const refs = [...entity.refs];
        const { mode } = this.settings();
        if (mode !== 'unified') {
            // an item opened from a recent search or a link may belong to another source than the one shown: it opens from its own
            const shown = refs.filter((ref) => ref.source === mode);
            return shown.length ? shown : refs;
        }
        const known = new Set(refs.map((ref) => ref.source));
        const home = refs[0];
        await Promise.all(
            this.enabledSources()
                .filter((source) => !known.has(source.id) && source.capabilities.search && source.id !== 'local')
                .map(async (source) => {
                    const cached = await this.links.get(home, source.id);
                    if (cached !== undefined) {
                        if (cached) {
                            refs.push(cached);
                        }
                        return;
                    }
                    try {
                        const match = pick(entity, await searchIn(source));
                        const counterpart = match?.candidate.refs[0] ?? null;
                        await this.links.put(home, source.id, counterpart);
                        if (counterpart) {
                            refs.push(counterpart);
                        }
                    } catch {
                        // a source that cannot be searched now is simply not in this page; nothing is cached so the next visit retries
                    }
                })
        );
        return refs;
    }
}

function artistOfAlbum(album: Album): Artist | undefined {
    const lead = album.artists[0];
    return lead && { kind: 'artist', name: lead.name, mbid: lead.mbid, refs: lead.refs };
}

function mergeAllArtists(artists: readonly Artist[], priority: PriorityConfig): Artist[] {
    const byKey = new Map<string, Artist[]>();
    for (const artist of artists) {
        const key = artist.name.toLowerCase().replace(/^the /, '').trim();
        byKey.set(key, [...(byKey.get(key) ?? []), artist]);
    }
    return [...byKey.values()].map((copies) => mergeArtistCopies(copies, priority));
}
