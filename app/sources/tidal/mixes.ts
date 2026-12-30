import type { Artwork, Playlist } from '~/core/model/types';
import type { TidalTrackJson } from './mappers';

/** A Tidal mix is not a playlist uuid: the source tells the two apart by this prefix on the ref id. */
export const MIX_REF_PREFIX = 'mix:';

interface TidalMixImageJson {
    url: string;
    width?: number;
    height?: number;
}

/** One item of `pages/my_collection_my_mixes` (TidalSwift `MixesItem`). */
export interface TidalMixJson {
    id: string;
    title: string;
    subTitle?: string | null;
    description?: string | null;
    mixType?: string;
    images?: { SMALL?: TidalMixImageJson; MEDIUM?: TidalMixImageJson; LARGE?: TidalMixImageJson } | null;
}

export interface TidalMixesPageJson {
    rows?: { modules?: { pagedList?: { items?: TidalMixJson[] } }[] }[];
}

export interface TidalGenreJson {
    name: string;
    path: string;
    hasTracks?: boolean;
}

export interface TidalGenre {
    name: string;
    path: string;
}

/** Lower comes first: what Tidal itself shows first on the page. Video mixes, the header row and types added later are left out. */
const MIX_ORDER: Record<string, number> = {
    DISCOVERY_MIX: 0,
    NEW_RELEASE_MIX: 1,
    WELCOME_MIX: 2,
    DAILY_MIX: 3,
    HISTORY_MONTHLY_MIX: 4,
    HISTORY_YEARLY_MIX: 5,
    HISTORY_ALLTIME_MIX: 6,
    ARTIST_MIX: 7,
    TRACK_MIX: 8,
    SONGWRITER_MIX: 9,
    PRODUCER_MIX: 10
};

/** The subtitle of these is a promo sentence, not a list of artists: it would only be cut off on a card. */
export const PROMO_SUBTITLE = new Set(['DISCOVERY_MIX', 'NEW_RELEASE_MIX', 'WELCOME_MIX']);

function mixArtwork(images: TidalMixJson['images']): Artwork | undefined {
    const url = (images?.MEDIUM ?? images?.LARGE ?? images?.SMALL)?.url;
    return url ? { url, titleInImage: true } : undefined;
}

/** The mixes of the user's collection page as playlists; the ref id carries `MIX_REF_PREFIX`. */
export function parseMixes(json: TidalMixesPageJson): Playlist[] {
    const items = json.rows?.[0]?.modules?.[0]?.pagedList?.items ?? [];
    return items
        .flatMap((item, index) => (item.mixType && item.mixType in MIX_ORDER ? [{ item, index, order: MIX_ORDER[item.mixType] }] : []))
        .sort((first, second) => first.order - second.order || first.index - second.index)
        .map(({ item }) => ({
            kind: 'playlist' as const,
            title: item.title,
            description: (item.mixType && PROMO_SUBTITLE.has(item.mixType) ? undefined : item.subTitle) || undefined,
            artwork: mixArtwork(item.images),
            refs: [{ source: 'tidal' as const, id: `${MIX_REF_PREFIX}${item.id}` }]
        }));
}

/** `mixes/{id}/items`: plain tracks (TidalSwift) or `{ type, item }` wrappers like the playlist routes; videos are not songs. */
export function parseMixItems(json: { items?: unknown[] }): TidalTrackJson[] {
    return (json.items ?? []).flatMap((entry) => {
        const wrapped = entry as { type?: string; item?: TidalTrackJson };
        if (wrapped.type === 'video') {
            return [];
        }
        return [wrapped.item ?? (entry as TidalTrackJson)];
    });
}

/** `genres`: the catalog genres that have songs, in the order Tidal lists them. */
export function parseGenres(json: TidalGenreJson[]): TidalGenre[] {
    return json.filter((genre) => genre.hasTracks !== false).map((genre) => ({ name: genre.name, path: genre.path }));
}
