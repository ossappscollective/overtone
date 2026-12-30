import type { Album, Artist, Artwork, Entity, Playlist, Video } from '~/core/model/types';
import type { Query, TidalClient } from './client';
import { TIDAL } from './config';
import { getJson, page } from './http';
import { type TidalAlbumJson, type TidalArtistJson, type TidalPlaylistJson, type TidalTrackJson, mapAlbum, mapArtist, mapPlaylist, mapTrack } from './mappers';
import { MIX_REF_PREFIX, type TidalGenre, type TidalGenreJson, type TidalMixJson, PROMO_SUBTITLE, parseGenres } from './mixes';
import { type TidalVideoJson, mapVideo } from './videos';

/** What a tap on a promotion, a link tile or a "View all" opens. */
export type BrowseTarget =
    /** A `pages/...` document, shown by the generic page screen. */
    | { type: 'page'; path: string; title?: string }
    /** A paged list: `v1` `pages/data/...` and `genres/...` lists, `v2` "view all" paths of the home feed. `hint` says what its items are when they carry no discriminator. */
    | { type: 'list'; api: 'v1' | 'v2'; path: string; title?: string; hint?: ItemKind }
    /** Something with a page of its own; `entity` has only its ref (and the title when known), the page loads the rest. */
    | { type: 'entity'; entity: Album | Artist | Playlist }
    | { type: 'url'; url: string };

export interface Promotion {
    kind: 'promotion';
    id: string;
    title: string;
    subtitle?: string;
    /** The small line above the title ("New album", "Editor's pick"). */
    eyebrow?: string;
    artwork?: Artwork;
    target?: BrowseTarget;
}

export interface PageLink {
    kind: 'link';
    title: string;
    icon?: string;
    target: BrowseTarget;
}

export type BrowseItem = Entity | Video | Promotion | PageLink;

export type ModuleLayout = 'tracks' | 'albums' | 'artists' | 'playlists' | 'mixes' | 'videos' | 'mixed' | 'promotions' | 'links' | 'highlight' | 'text';

export interface BrowseModule {
    id: string;
    layout: ModuleLayout;
    title?: string;
    subtitle?: string;
    items: BrowseItem[];
    /** Body of a text block. */
    text?: string;
    /** Where "View all" goes; absent when the module shows everything it has. */
    viewAll?: BrowseTarget;
}

export interface BrowsePage {
    title?: string;
    modules: BrowseModule[];
    /** v2 feeds: pass it back to get the next modules. */
    cursor?: string;
}

export type ItemKind = 'track' | 'album' | 'artist' | 'playlist' | 'mix' | 'video';

/** The `{ items, totalNumberOfItems }` of one batch of a list, with the batch parsed. */
export interface BrowseBatch {
    items: BrowseItem[];
    total?: number;
}

type Raw = Record<string, unknown>;

const isRaw = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value);
const rawList = (value: unknown): Raw[] => (Array.isArray(value) ? value.filter(isRaw) : []);
const text = (value: unknown): string | undefined => (typeof value === 'string' && value ? value : undefined);
const num = (value: unknown): number | undefined => (typeof value === 'number' ? value : undefined);

const ITEM_KINDS: Record<string, ItemKind> = { TRACK: 'track', ALBUM: 'album', ARTIST: 'artist', PLAYLIST: 'playlist', MIX: 'mix', VIDEO: 'video' };

const LAYOUT_OF_KIND: Record<ItemKind, ModuleLayout> = { track: 'tracks', album: 'albums', artist: 'artists', playlist: 'playlists', mix: 'mixes', video: 'videos' };

const KIND_OF_LAYOUT: Partial<Record<ModuleLayout, ItemKind>> = { tracks: 'track', albums: 'album', artists: 'artist', playlists: 'playlist', mixes: 'mix', videos: 'video' };

const stubRef = (id: string) => [{ source: 'tidal' as const, id }];

// ---- mixes ----

interface TidalMixImagesJson {
    url: string;
}

/** v1 page mixes carry `subTitle` and `images.{SMALL,MEDIUM,LARGE}`; v2 ones `subtitleTextInfo.text` and `mixImages[{size,url}]`. */
function normalizeMix(payload: Raw): TidalMixJson | undefined {
    const id = text(payload.id);
    const title = text(payload.title) ?? (isRaw(payload.titleTextInfo) ? text(payload.titleTextInfo.text) : undefined);
    if (!id || !title) {
        return undefined;
    }
    const images: Record<string, TidalMixImagesJson> = {};
    if (isRaw(payload.images)) {
        for (const size of ['SMALL', 'MEDIUM', 'LARGE']) {
            const image = payload.images[size];
            if (isRaw(image) && text(image.url)) {
                images[size] = { url: String(image.url) };
            }
        }
    }
    for (const image of rawList(payload.mixImages)) {
        if (text(image.size) && text(image.url)) {
            images[String(image.size)] = { url: String(image.url) };
        }
    }
    const subtitleInfo = isRaw(payload.subtitleTextInfo) ? text(payload.subtitleTextInfo.text) : undefined;
    return {
        id,
        title,
        subTitle: text(payload.subTitle) ?? text(payload.subtitle) ?? subtitleInfo ?? text(payload.shortSubtitle),
        mixType: text(payload.mixType) ?? text(payload.type),
        images
    };
}

export function mapPageMix(payload: Raw): Playlist | undefined {
    const mix = normalizeMix(payload);
    if (!mix) {
        return undefined;
    }
    const url = (mix.images?.MEDIUM ?? mix.images?.LARGE ?? mix.images?.SMALL)?.url;
    return {
        kind: 'playlist',
        title: mix.title,
        description: (mix.mixType && PROMO_SUBTITLE.has(mix.mixType) ? undefined : mix.subTitle) || undefined,
        artwork: url ? { url, titleInImage: true } : undefined,
        refs: stubRef(`${MIX_REF_PREFIX}${mix.id}`)
    };
}

// ---- items ----

function imageUrl(imageId: string | undefined, width: number, height: number): string | undefined {
    return imageId ? `${TIDAL.imageUrl}/${imageId.replace(/-/g, '/')}/${width}x${height}.jpg` : undefined;
}

function promotionTarget(type: string | undefined, artifactId: string | undefined, title: string | undefined): BrowseTarget | undefined {
    if (!artifactId) {
        return undefined;
    }
    switch (type) {
        case 'ALBUM':
            return { type: 'entity', entity: { kind: 'album', title: title ?? '', artists: [], refs: stubRef(artifactId) } };
        case 'PLAYLIST':
            return { type: 'entity', entity: { kind: 'playlist', title: title ?? '', refs: stubRef(artifactId) } };
        case 'ARTIST':
            return { type: 'entity', entity: { kind: 'artist', name: title ?? '', refs: stubRef(artifactId) } };
        case 'CATEGORY_PAGES':
            return { type: 'page', path: artifactId.startsWith('pages/') ? artifactId : `pages/${artifactId}`, title };
        case 'EXTURL':
            return { type: 'url', url: artifactId };
        default:
            // tracks and videos have no screen a promotion can open
            return undefined;
    }
}

/** `FEATURED_PROMOTIONS` items, `/promotions` items and the `MAGAZINE` items of the v2 feed. */
function mapPromotion(payload: Raw): Promotion | undefined {
    const title = text(payload.shortHeader) ?? text(payload.header) ?? text(payload.title);
    const url = text(payload.imageURL) ?? text(payload.imageUrl) ?? imageUrl(text(payload.imageId), 1100, 800);
    if (!title && !url) {
        return undefined;
    }
    const artifactId = text(payload.artifactId);
    return {
        kind: 'promotion',
        id: String(payload.id ?? artifactId ?? title),
        title: title ?? '',
        subtitle: text(payload.shortSubHeader) ?? text(payload.subHeader),
        eyebrow: text(payload.group) ?? text(payload.groupName),
        artwork: url ? { url } : undefined,
        target: promotionTarget(text(payload.type), artifactId, title)
    };
}

function mapLink(payload: Raw): PageLink | undefined {
    const title = text(payload.title);
    const path = text(payload.apiPath);
    return title && path ? { kind: 'link', title, icon: text(payload.icon), target: { type: 'page', path, title } } : undefined;
}

/** v1 list items are the payload itself, so `type` is the album type or the playlist type and cannot tell what an item is: the module (`hint`) does, else its fields. */
function sniffKind(payload: Raw): ItemKind | undefined {
    if (text(payload.uuid)) {
        return 'playlist';
    }
    if (payload.mixType !== undefined || payload.mixImages !== undefined || (typeof payload.id === 'string' && payload.title !== undefined)) {
        return 'mix';
    }
    if (isRaw(payload.album) || payload.isrc !== undefined || payload.trackNumber !== undefined) {
        return 'track';
    }
    if (payload.imageId !== undefined && payload.duration !== undefined) {
        return 'video';
    }
    if (text(payload.name) && payload.title === undefined) {
        return 'artist';
    }
    if (payload.title !== undefined && (payload.cover !== undefined || payload.numberOfTracks !== undefined || payload.releaseDate !== undefined)) {
        return 'album';
    }
    return undefined;
}

/** One item of a module, a list batch or a feed: v1 items are the payload, v2 items wrap it in `data` (`{ type, data }`), mixed-type lists in `item`. */
export function mapItem(raw: Raw, hint?: ItemKind): BrowseItem | undefined {
    const wrapped = isRaw(raw.data) ? raw.data : isRaw(raw.item) ? raw.item : undefined;
    const payload = wrapped ?? raw;
    if (text(payload.artifactId)) {
        return mapPromotion(payload);
    }
    if (text(payload.apiPath)) {
        return mapLink(payload);
    }
    // a wrapper that names a type the app does not know (`DEEP_LINK`) is not guessed at; one with no type (`ITEM_LIST_WITH_ROLES`) takes the module's
    const kind = wrapped ? (ITEM_KINDS[String(raw.type)] ?? (raw.type === undefined ? hint : undefined)) : (hint ?? sniffKind(payload));
    switch (kind) {
        case 'track':
            return text(payload.title) ? mapTrack(withAnalysis(payload) as unknown as TidalTrackJson) : undefined;
        case 'album':
            return text(payload.title) ? mapAlbum(payload as unknown as TidalAlbumJson) : undefined;
        case 'artist':
            return text(payload.name) ? mapArtist(payload as unknown as TidalArtistJson) : undefined;
        case 'playlist':
            return text(payload.uuid) ? mapPlaylist(payload as unknown as TidalPlaylistJson) : undefined;
        case 'mix':
            return mapPageMix(payload);
        case 'video':
            return text(payload.title) ? mapVideo({ duration: 0, ...payload } as unknown as TidalVideoJson) : undefined;
        default:
            return undefined;
    }
}

/** v2 tracks hold the bpm and key in `audioAnalysisAttributes` (the bpm as a string). */
function withAnalysis(payload: Raw): Raw {
    const analysis = payload.audioAnalysisAttributes;
    if (!isRaw(analysis)) {
        return payload;
    }
    const bpm = Number(analysis.bpm);
    return { ...payload, bpm: Number.isFinite(bpm) && bpm > 0 ? bpm : undefined, key: text(analysis.key), keyScale: text(analysis.keyScale) };
}

function mapItems(items: unknown, hint?: ItemKind): BrowseItem[] {
    return rawList(items).flatMap((raw) => {
        const item = mapItem(raw, hint);
        return item ? [item] : [];
    });
}

// ---- modules ----

const HINT_OF_MODULE: Record<string, ItemKind> = { ALBUM_LIST: 'album', ARTIST_LIST: 'artist', TRACK_LIST: 'track', PLAYLIST_LIST: 'playlist', MIX_LIST: 'mix', VIDEO_LIST: 'video', ALBUM_ITEMS: 'track', ITEM_LIST_WITH_ROLES: 'track' };

const V1_MIXED_MODULES = new Set(['MIXED_TYPES_LIST', 'PAGE_LINKS', 'PAGE_LINKS_CLOUD', 'FEATURED_PROMOTIONS', 'MULTIPLE_TOP_PROMOTIONS']);

function layoutOf(items: BrowseItem[]): ModuleLayout | undefined {
    const first = items[0];
    if (!first) {
        return undefined;
    }
    if (first.kind === 'promotion') {
        return 'promotions';
    }
    if (first.kind === 'link') {
        return 'links';
    }
    const layout = (item: BrowseItem): ModuleLayout => (item.kind === 'playlist' && item.refs[0]?.id.startsWith(MIX_REF_PREFIX) ? 'mixes' : item.kind === 'link' || item.kind === 'promotion' ? 'mixed' : LAYOUT_OF_KIND[item.kind]);
    const firstLayout = layout(first);
    return items.every((item) => layout(item) === firstLayout) ? firstLayout : 'mixed';
}

function viewAllOf(raw: Raw, items: BrowseItem[], hint: ItemKind | undefined, title: string | undefined): BrowseTarget | undefined {
    const showMore = isRaw(raw.showMore) ? raw.showMore : undefined;
    const apiPath = text(showMore?.apiPath);
    if (apiPath) {
        return { type: 'page', path: apiPath, title: title ?? text(showMore?.title) };
    }
    const viewAll = text(raw.viewAll);
    if (viewAll) {
        return { type: 'list', api: 'v2', path: viewAll, title, hint };
    }
    const paged = isRaw(raw.pagedList) ? raw.pagedList : undefined;
    const dataPath = text(paged?.dataApiPath);
    const total = num(paged?.totalNumberOfItems);
    return dataPath && total !== undefined && total > items.length ? { type: 'list', api: 'v1', path: dataPath, title, hint } : undefined;
}

/** One module of a v1 page (`rows[].modules[]`) or a v2 feed (`items[]`); undefined for headers and types the app has no card for. */
export function parseModule(raw: Raw, index = 0): BrowseModule | undefined {
    const type = text(raw.type) ?? '';
    const id = text(raw.id) ?? text(raw.moduleId) ?? `${type}-${index}`;
    const title = text(raw.title) || undefined;
    const subtitle = text(raw.description) ?? text(raw.subtitle);
    if (type === 'TEXT_BLOCK') {
        const body = text(raw.text);
        return body ? { id, layout: 'text', title, items: [], text: body } : undefined;
    }
    if (type === 'HIGHLIGHT_MODULE') {
        const highlights = mapItems(raw.highlights ?? (isRaw(raw.pagedList) ? raw.pagedList.items : raw.items));
        return highlights.length ? { id, layout: 'highlight', title, subtitle, items: highlights } : undefined;
    }
    if (type === 'MIX_HEADER' || type === 'ARTIST_HEADER' || type === 'ALBUM_HEADER' || type === 'SOCIAL') {
        return undefined;
    }
    const hint = HINT_OF_MODULE[type];
    // a v1 module (`pagedList`) of a type the app has no card for stays out; the v2 feed has many types and its items say what they are
    if (isRaw(raw.pagedList) && !hint && !V1_MIXED_MODULES.has(type)) {
        return undefined;
    }
    const source = isRaw(raw.pagedList) ? raw.pagedList.items : raw.items;
    const items = mapItems(source, hint);
    const layout = type === 'PAGE_LINKS' || type === 'PAGE_LINKS_CLOUD' || type === 'SHORTCUT_LIST' ? (items.every((item) => item.kind === 'link') ? 'links' : layoutOf(items)) : layoutOf(items);
    if (!layout || !items.length) {
        return undefined;
    }
    return { id, layout, title, subtitle, items, viewAll: viewAllOf(raw, items, hint ?? KIND_OF_LAYOUT[layout], title) };
}

/** A v1 page (`rows[].modules[]`) or a v2 one (`items[]`). Modules that came out empty are dropped. */
export function parsePage(json: unknown): BrowsePage {
    const root = isRaw(json) ? json : {};
    const v1Modules = rawList(root.rows).flatMap((row) => rawList(row.modules));
    const rawModules = v1Modules.length ? v1Modules : rawList(root.items);
    const modules = rawModules.flatMap((raw, index) => {
        const module = parseModule(raw, index);
        return module ? [module] : [];
    });
    const next = isRaw(root.page) ? text(root.page.cursor) : undefined;
    return { title: text(root.title), modules, cursor: next };
}

/** A `pagedList` batch (v1 `pages/data/...`, `genres/...`: `items` + `totalNumberOfItems`) or a v2 view-all (`items` only). */
export function parseBatch(json: unknown, hint?: ItemKind): BrowseBatch {
    const root = isRaw(json) ? json : {};
    return { items: mapItems(root.items, hint), total: num(root.totalNumberOfItems) };
}

// ---- requests ----

export interface PageRequestOptions {
    signal?: AbortSignal;
    locale?: string;
}

const DEFAULT_LOCALE = 'en_US';

/** Current UTC offset as `±HH:MM`, as the v2 feed expects. */
export function timeOffset(date: Date = new Date()): string {
    const minutes = -date.getTimezoneOffset();
    const absolute = Math.abs(minutes);
    return `${minutes < 0 ? '-' : '+'}${String(Math.floor(absolute / 60)).padStart(2, '0')}:${String(absolute % 60).padStart(2, '0')}`;
}

const v2Query = (locale: string): Query => ({ deviceType: 'DESKTOP', platform: 'DESKTOP', locale, timeOffset: timeOffset() });

/** `v2/home/feed/<slug>`: `static` is "For you", `editorial` Staff picks, `uploads` Uploads. The feed paginates by cursor and sends no `limit`. */
export async function homeFeed(client: TidalClient, slug = 'static', options: PageRequestOptions & { cursor?: string } = {}): Promise<BrowsePage> {
    const { cursor, locale = DEFAULT_LOCALE, signal } = options;
    return parsePage(await getJson(client, `home/feed/${slug}`, { ...v2Query(locale), cursor }, { api: 'v2', signal }));
}

/** Any `pages/...` document (explore, genre pages, single-module pages). */
export async function loadPage(client: TidalClient, path: string, options: PageRequestOptions = {}): Promise<BrowsePage> {
    const { locale = DEFAULT_LOCALE, signal } = options;
    return parsePage(await page(client, path, { deviceType: 'BROWSER', platform: 'WEB', locale }, { signal }));
}

/** One batch of a list: a v1 `pages/data/...` (`pagedList` of a module) or `genres/...` list, or a v2 "view all". */
export async function loadBatch(client: TidalClient, target: { api: 'v1' | 'v2'; path: string; hint?: ItemKind }, offset: number, limit: number, options: PageRequestOptions = {}): Promise<BrowseBatch> {
    const { locale = DEFAULT_LOCALE, signal } = options;
    const query: Query = target.api === 'v2' ? { ...v2Query(locale), offset, limit } : target.path.startsWith('pages/') ? { deviceType: 'BROWSER', locale, offset, limit } : { offset, limit };
    return parseBatch(await getJson(client, target.path, query, { api: target.api, signal }), target.hint);
}

/** `pages/explore`, with Tidal's moods as a row of links and the featured promotions in front when the page has none of its own. */
export async function loadExplore(client: TidalClient, options: PageRequestOptions = {}): Promise<BrowsePage> {
    const [explore, moodList, promotions] = await Promise.all([loadPage(client, 'pages/explore', options), moods(client, options.signal).catch(() => []), featured(client, options.signal).catch(() => [])]);
    const modules = [...explore.modules];
    if (promotions.length && !modules.some((module) => module.layout === 'promotions')) {
        modules.unshift({ id: 'featured', layout: 'promotions', title: 'Featured', items: promotions });
    }
    if (moodList.length) {
        const moodsModule: BrowseModule = { id: 'moods', layout: 'links', title: 'Moods', items: moodList.map((mood): PageLink => ({ kind: 'link', title: mood.name, target: { type: 'list', api: 'v1', path: `moods/${mood.path}/playlists`, title: mood.name, hint: 'playlist' } })) };
        modules.splice(Math.min(1, modules.length), 0, moodsModule);
    }
    return { ...explore, modules };
}

// ---- featured, moods, genres ----

/** `promotions`: the featured items Tidal pushes (campaigns, new albums, playlists). */
export async function featured(client: TidalClient, signal?: AbortSignal): Promise<Promotion[]> {
    const json = await getJson<{ items?: unknown }>(client, 'promotions', {}, { signal });
    return rawList(json.items).flatMap((raw) => {
        const promotion = mapPromotion(raw);
        return promotion ? [promotion] : [];
    });
}

export async function moods(client: TidalClient, signal?: AbortSignal): Promise<TidalGenre[]> {
    return parseGenres(await getJson<TidalGenreJson[]>(client, 'moods', {}, { signal }));
}

export async function genres(client: TidalClient, signal?: AbortSignal): Promise<TidalGenre[]> {
    return parseGenres(await getJson<TidalGenreJson[]>(client, 'genres', {}, { signal }));
}

const GENRE_BATCH = 30;

/** The first batch of each list a genre has; the "View all" of each module pages the rest. */
export async function genrePage(client: TidalClient, genre: TidalGenre, signal?: AbortSignal): Promise<BrowsePage> {
    const kinds: { kind: Exclude<ItemKind, 'mix' | 'video' | 'artist'>; segment: string; title: string }[] = [
        { kind: 'playlist', segment: 'playlists', title: 'Playlists' },
        { kind: 'album', segment: 'albums', title: 'Albums' },
        { kind: 'track', segment: 'tracks', title: 'Songs' }
    ];
    const modules = await Promise.all(
        kinds.map(async ({ kind, segment, title }): Promise<BrowseModule | undefined> => {
            const path = `genres/${genre.path}/${segment}`;
            const batch = parseBatch(await getJson(client, path, { limit: GENRE_BATCH, offset: 0 }, { signal }).catch(() => undefined), kind);
            return batch.items.length ? { id: `${genre.path}-${segment}`, layout: LAYOUT_OF_KIND[kind], title, items: batch.items, viewAll: { type: 'list', api: 'v1', path, title: `${genre.name} · ${title}`, hint: kind } } : undefined;
        })
    );
    return { title: genre.name, modules: modules.flatMap((module) => (module ? [module] : [])) };
}
