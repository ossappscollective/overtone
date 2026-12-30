import type { LibraryItem } from '../library/query';
import { artistKey } from '../match/normalize';
import type { Album, Artist, Artwork, Playlist, Shelf, SourceId, Track } from '../model/types';

// The Home feed as data. Every section loads on its own and reports its own state, so the screen draws a skeleton per section and a slow or failed source empties one section, never the page.

export type HomeSection<T> = { state: 'loading' } | { state: 'empty' } | { state: 'failed'; message: string } | { state: 'ready'; data: T; failedSources: SourceId[] };

export type HomeCardKind = 'liked' | 'downloads' | 'recents' | 'radio' | 'dailyDiscovery' | 'newArrivals' | 'addedThisWeek' | 'sourceMix';

/** A quick tile or a mix card. `tracks` is what a tap plays, `albums` what New arrivals lists, `seed` what a radio starts from, `playlist` a mix a source made. */
export interface HomeCard {
    id: string;
    kind: HomeCardKind;
    title: string;
    subtitle?: string;
    count?: number;
    cover: Artwork[];
    /** Set when the card belongs to one source (the source dot). */
    source?: SourceId;
    tracks?: Track[];
    albums?: Album[];
    seed?: Track;
    playlist?: Playlist;
}

export interface SimilarArtists {
    seed: Artist;
    artists: Artist[];
}

export interface HomeModel {
    tiles: HomeSection<HomeCard[]>;
    jumpBackIn: HomeSection<Album[]>;
    madeForYou: HomeSection<HomeCard[]>;
    because: HomeSection<SimilarArtists[]>;
    fromDevice: HomeSection<Track[]>;
}

export interface HomePorts {
    now(): number;
    /** Newest first. */
    recentTracks(limit: number): Promise<Track[]>;
    recentAlbums(limit: number): Promise<Album[]>;
    recentArtists(limit: number): Promise<Artist[]>;
    /** Every track of the library (liked, scanned, downloaded), merged, with play counts. */
    libraryTracks(): Promise<LibraryItem<Track>[]>;
    likedTracks(): Promise<Track[]>;
    /** Albums of the library (liked, scanned) with their release date. */
    libraryAlbums(): Promise<LibraryItem<Album>[]>;
    /** The enabled sources that may offer their own mixes. A source with nothing to offer answers `[]`. */
    sources: readonly { id: SourceId; home(): Promise<Shelf[]> }[];
    /** Similar artists of a seed, already merged across sources (`MusicHub.artist(seed).similar`). */
    similarArtists(seed: Artist): Promise<Artist[]>;
}

export function loadingHome(): HomeModel {
    return { tiles: { state: 'loading' }, jumpBackIn: { state: 'loading' }, madeForYou: { state: 'loading' }, because: { state: 'loading' }, fromDevice: { state: 'loading' } };
}

const WEEK_MS = 7 * 24 * 3_600_000;
const NEW_ARRIVAL_DAYS = 90;
const DAILY_SIZE = 30;
const MIN_DISCOVERY_POOL = 10;
const RAIL_SIZE = 12;
const SEED_COUNT = 2;
const MIXES_PER_SOURCE = 10;

function coverOf(tracks: readonly { artwork?: Artwork }[]): Artwork[] {
    const cover: Artwork[] = [];
    for (const item of tracks) {
        if (item.artwork && cover.length < 4 && !cover.some((artwork) => artwork.url === item.artwork?.url)) {
            cover.push(item.artwork);
        }
    }
    return cover;
}

/** Deterministic shuffle: the same day always gives the same picks, a new day new ones. */
function seededShuffle<T>(items: readonly T[], seed: string): T[] {
    let state = 0;
    for (const char of seed) {
        state = (Math.imul(state, 31) + char.charCodeAt(0)) >>> 0;
    }
    const next = () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let value = state;
        value = Math.imul(value ^ (value >>> 15), value | 1);
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
    const result = [...items];
    for (let index = result.length - 1; index > 0; index--) {
        const swap = Math.floor(next() * (index + 1));
        [result[index], result[swap]] = [result[swap], result[index]];
    }
    return result;
}

/** What you saved and rarely play: the never-played tracks of the library (the least played when there are too few), picked by the day. */
export function dailyDiscovery(items: readonly LibraryItem<Track>[], now: number): Track[] {
    const unplayed = items.filter((item) => item.playCount === 0);
    const pool = unplayed.length >= MIN_DISCOVERY_POOL ? unplayed : [...items].sort((first, second) => first.playCount - second.playCount).slice(0, Math.max(MIN_DISCOVERY_POOL, unplayed.length));
    return seededShuffle(pool, new Date(now).toISOString().slice(0, 10))
        .slice(0, DAILY_SIZE)
        .map((item) => item.entity);
}

export function addedThisWeek(items: readonly LibraryItem<Track>[], now: number): Track[] {
    return items
        .filter((item) => item.addedAt > now - WEEK_MS && item.addedAt <= now)
        .sort((first, second) => second.addedAt - first.addedAt)
        .map((item) => item.entity);
}

/** Albums released in the last 90 days. A release date that is only a year says nothing about "new" and is ignored. */
export function newArrivals(items: readonly LibraryItem<Album>[], now: number): Album[] {
    const dated = items.flatMap((item) => {
        const date = item.entity.releaseDate ?? item.releaseDate;
        const time = date && date.length >= 10 ? Date.parse(date) : Number.NaN;
        return time <= now && time > now - NEW_ARRIVAL_DAYS * 24 * 3_600_000 ? [{ album: item.entity, time }] : [];
    });
    return dated.sort((first, second) => second.time - first.time).map(({ album }) => album);
}

function sourceMixes(shelves: readonly Shelf[], source: SourceId): HomeCard[] {
    return shelves
        .flatMap((shelf) => shelf.items)
        .filter((item): item is Playlist => item.kind === 'playlist')
        .slice(0, MIXES_PER_SOURCE)
        .map((playlist) => ({ id: `mix:${source}:${playlist.refs[0]?.id ?? playlist.title}`, kind: 'sourceMix' as const, title: playlist.title, subtitle: playlist.description, count: playlist.trackCount, cover: coverOf([playlist]), source, playlist }));
}

type Loaded<T> = { data: T; failedSources?: SourceId[] };

function describe(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

/**
 * Starts every section at once and calls `onUpdate` with the whole model each time one settles. Resolves with the final model. A section that throws is `failed` on its own; the library is read once and shared.
 * "My Daily Discovery", "My New Arrivals" and "Added this week" are computed here from the history, likes and library; a source adds mixes of its own only when its `home()` has playlists.
 */
export async function loadHome(ports: HomePorts, onUpdate: (model: HomeModel) => void = () => undefined): Promise<HomeModel> {
    let model = loadingHome();
    const settle = async <T extends unknown[]>(key: keyof HomeModel, load: () => Promise<Loaded<T>>) => {
        let next: HomeSection<T>;
        try {
            const { data, failedSources = [] } = await load();
            next = data.length ? { state: 'ready', data, failedSources } : { state: 'empty' };
        } catch (error) {
            next = { state: 'failed', message: describe(error) };
        }
        model = { ...model, [key]: next };
        onUpdate(model);
    };
    const library = ports.libraryTracks();
    const albums = ports.libraryAlbums();
    library.catch(() => undefined);
    albums.catch(() => undefined);
    const now = ports.now();

    const sections = [
        settle(
            'tiles',
            async () => {
                const [items, albumItems, liked, recents] = await Promise.all([library, albums, ports.likedTracks(), ports.recentTracks(RAIL_SIZE)]);
                const downloaded = items.filter((item) => item.downloaded).map((item) => item.entity);
                const daily = dailyDiscovery(items, now);
                const week = addedThisWeek(items, now);
                const arrivals = newArrivals(albumItems, now);
                const cards: (HomeCard | undefined)[] = [
                    { id: 'liked', kind: 'liked', title: 'Liked songs', count: liked.length, cover: coverOf(liked), tracks: liked },
                    daily.length ? { id: 'daily', kind: 'dailyDiscovery', title: 'My Daily Discovery', count: daily.length, cover: coverOf(daily), tracks: daily } : undefined,
                    recents[0] ? { id: 'radio', kind: 'radio', title: `${recents[0].title} radio`, subtitle: recents[0].artists[0]?.name, cover: coverOf([recents[0]]), seed: recents[0] } : undefined,
                    { id: 'downloads', kind: 'downloads', title: 'Downloads', count: downloaded.length, cover: coverOf(downloaded), tracks: downloaded },
                    arrivals.length ? { id: 'arrivals', kind: 'newArrivals', title: 'My New Arrivals', count: arrivals.length, cover: coverOf(arrivals), albums: arrivals } : undefined,
                    week.length ? { id: 'week', kind: 'addedThisWeek', title: 'Added this week', count: week.length, cover: coverOf(week), tracks: week } : undefined,
                    recents.length ? { id: 'recents', kind: 'recents', title: 'Recently played', count: recents.length, cover: coverOf(recents), tracks: recents } : undefined
                ];
                return { data: cards.filter((card): card is HomeCard => !!card) };
            }
        ),
        settle('jumpBackIn', async () => ({ data: await ports.recentAlbums(RAIL_SIZE) })),
        settle(
            'madeForYou',
            async () => {
                const [items, albumItems] = await Promise.all([library, albums]);
                const daily = dailyDiscovery(items, now);
                const arrivals = newArrivals(albumItems, now);
                const own: HomeCard[] = [
                    ...(daily.length ? [{ id: 'daily', kind: 'dailyDiscovery' as const, title: 'My Daily Discovery', subtitle: 'Saved, not played yet', count: daily.length, cover: coverOf(daily), tracks: daily }] : []),
                    ...(arrivals.length ? [{ id: 'arrivals', kind: 'newArrivals' as const, title: 'My New Arrivals', subtitle: 'Released lately', count: arrivals.length, cover: coverOf(arrivals), albums: arrivals }] : [])
                ];
                const failedSources: SourceId[] = [];
                const fromSources = await Promise.all(
                    ports.sources.map(async (source) => {
                        try {
                            return sourceMixes(await source.home(), source.id);
                        } catch {
                            failedSources.push(source.id);
                            return [];
                        }
                    })
                );
                const mixes = fromSources.flat();
                // the source's own Daily Discovery / New Arrivals is the real one: the local card only stands in when the source has none
                return { data: [...own.filter((card) => !mixes.some((mix) => mix.title === card.title)), ...mixes], failedSources };
            }
        ),
        settle(
            'because',
            async () => {
                const seeds = await ports.recentArtists(SEED_COUNT);
                const results = await Promise.allSettled(seeds.map(async (seed) => ({ seed, artists: (await ports.similarArtists(seed)).filter((artist) => artistKey(artist.name) !== artistKey(seed.name)) })));
                const ok = results.flatMap((result) => (result.status === 'fulfilled' && result.value.artists.length ? [result.value] : []));
                const firstFailure = results.find((result): result is PromiseRejectedResult => result.status === 'rejected');
                if (!ok.length && firstFailure) {
                    throw firstFailure.reason;
                }
                return { data: ok };
            }
        ),
        settle(
            'fromDevice',
            async () => {
                const items = await library;
                return { data: items.filter((item) => !item.downloaded && item.entity.refs.some((ref) => ref.source === 'local')).sort((first, second) => second.addedAt - first.addedAt).slice(0, RAIL_SIZE).map((item) => item.entity) };
            }
        )
    ];
    await Promise.all(sections);
    return model;
}
