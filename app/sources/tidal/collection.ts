import type { Artwork, Playlist } from '~/core/model/types';
import type { HttpPort, HttpResponse } from '~/core/source';
import { type TidalAuth, TidalLoginError } from './auth';
import { type Query, type TidalClient, NEVER_CACHE, TidalApiError } from './client';
import { TIDAL } from './config';
import { fetchAll, getJson } from './http';
import { type TidalPlaylistJson, mapPlaylist, parseTidalDate } from './mappers';
import { MIX_REF_PREFIX } from './mixes';

/** What TidalSwift reads and writes for the collection of a user: the playlists they follow and the mixes they saved (`Favorites.addPlaylist`, `Session.collectionMixes`, `addMixesToCollection`). */
export interface TidalCollection {
    /** The playlists the user follows, newest first. Their own playlists are not in it. */
    followedPlaylists(signal?: AbortSignal): Promise<FollowedPlaylist[]>;
    followPlaylist(uuid: string, signal?: AbortSignal): Promise<void>;
    unfollowPlaylist(uuid: string, signal?: AbortSignal): Promise<void>;
    /** The mixes the user saved. The ref id of each carries `MIX_REF_PREFIX`. */
    savedMixes(signal?: AbortSignal): Promise<SavedMix[]>;
    /** `ids` are ref ids (with or without the prefix). */
    saveMixes(ids: readonly string[], signal?: AbortSignal): Promise<void>;
    removeMixes(ids: readonly string[], signal?: AbortSignal): Promise<void>;
}

export interface FollowedPlaylist {
    playlist: Playlist;
    /** Epoch ms the user followed it, when Tidal says. */
    followedAt?: number;
}

export interface SavedMix {
    playlist: Playlist;
    savedAt?: number;
}

interface TidalFavouritePlaylistJson {
    created?: string;
    item?: TidalPlaylistJson;
}

interface TidalCollectionMixJson {
    addedAt?: string;
    data?: {
        id?: string;
        title?: string | null;
        subTitle?: string | null;
        mixType?: string;
        titleTextInfo?: { text?: string | null } | null;
        subTitleTextInfo?: { text?: string | null } | null;
        images?: Record<string, { url?: string } | undefined> | null;
    };
}

export interface TidalCollectionMixesJson {
    items?: TidalCollectionMixJson[];
    cursor?: string | null;
}

/** Promo subtitles of the generated mixes are sentences, not a list of artists. */
const PROMO_MIX_TYPES = new Set(['DISCOVERY_MIX', 'NEW_RELEASE_MIX', 'WELCOME_MIX']);
const MIX_PAGE_SIZE = 50;
const MAX_MIX_PAGES = 20;

export function parseFollowedPlaylists(items: readonly TidalFavouritePlaylistJson[]): FollowedPlaylist[] {
    return items.flatMap((entry) => (entry.item?.uuid ? [{ playlist: mapPlaylist(entry.item), followedAt: parseTidalDate(entry.created) }] : []));
}

function mixArtwork(images: NonNullable<TidalCollectionMixJson['data']>['images']): Artwork | undefined {
    const url = (images?.MEDIUM ?? images?.LARGE ?? images?.SMALL)?.url;
    return url ? { url, titleInImage: true } : undefined;
}

export function parseCollectionMixes(json: TidalCollectionMixesJson): SavedMix[] {
    return (json.items ?? []).flatMap((item) => {
        const { data } = item;
        if (!data?.id) {
            return [];
        }
        const subtitle = data.subTitle ?? data.subTitleTextInfo?.text;
        const playlist: Playlist = {
            kind: 'playlist',
            title: data.title ?? data.titleTextInfo?.text ?? '',
            description: (data.mixType && PROMO_MIX_TYPES.has(data.mixType) ? undefined : subtitle) || undefined,
            artwork: mixArtwork(data.images),
            refs: [{ source: 'tidal', id: `${MIX_REF_PREFIX}${data.id}` }]
        };
        return [{ playlist, savedAt: parseTidalDate(item.addedAt) }];
    });
}

/** `/v2/favorites/mixes/add|remove` answers with the ids it refused; an answer that does not say anything counts as done (TidalSwift: the body shape is unverified). */
export function mixChangeRejected(body: { itemsNotAdded?: string[]; itemsNotRemoved?: string[] } | undefined, removing: boolean, ids: readonly string[]): boolean {
    const rejected = removing ? body?.itemsNotRemoved : body?.itemsNotAdded;
    return ids.some((id) => rejected?.includes(id));
}

const mixId = (refId: string) => (refId.startsWith(MIX_REF_PREFIX) ? refId.slice(MIX_REF_PREFIX.length) : refId);

export interface TidalCollectionDeps {
    client: TidalClient;
    http: HttpPort;
    auth: Pick<TidalAuth, 'authorization' | 'refresh' | 'session'>;
}

export function createTidalCollection({ auth, client, http }: TidalCollectionDeps): TidalCollection {
    const userId = () => {
        const { userId: id } = auth.session;
        if (!id) {
            throw new TidalLoginError('Sign in to Tidal first', 'not-logged-in');
        }
        return id;
    };

    async function failure(response: HttpResponse): Promise<TidalApiError> {
        const body = await response.json<{ subStatus?: number; userMessage?: string }>().catch(() => undefined);
        return new TidalApiError(response.status, body?.subStatus, body?.userMessage ?? `Tidal answered ${response.status}`);
    }

    /** The v2 mix routes are PUTs with the parameters in the url, which the client has no helper for. */
    async function changeMixes(ids: readonly string[], removing: boolean, signal?: AbortSignal): Promise<void> {
        const mixIds = ids.map(mixId);
        const query = new URLSearchParams({ countryCode: client.countryCode, mixIds: mixIds.join(','), onArtifactNotFound: 'FAIL' });
        const send = async () =>
            http.request({
                method: 'PUT',
                url: `${TIDAL.apiV2Url}/favorites/mixes/${removing ? 'remove' : 'add'}?${query.toString()}`,
                headers: { Authorization: await auth.authorization(), 'User-Agent': TIDAL.userAgent, 'x-tidal-client-version': TIDAL.clientVersion, 'X-Tidal-Token': TIDAL.apiToken },
                // the native http layer refuses a PUT without a body; the parameters are all in the url
                body: '{}',
                signal,
                cache: NEVER_CACHE
            });
        let response = await send();
        if (response.status === 401) {
            await auth.refresh();
            response = await send();
        }
        if (response.status < 200 || response.status >= 300) {
            throw await failure(response);
        }
        const body = await response.json<{ itemsNotAdded?: string[]; itemsNotRemoved?: string[] }>().catch(() => undefined);
        if (mixChangeRejected(body, removing, mixIds)) {
            throw new TidalApiError(response.status, undefined, `Tidal did not ${removing ? 'remove' : 'save'} the mix`);
        }
    }

    return {
        async followedPlaylists(signal) {
            const items = await fetchAll<TidalFavouritePlaylistJson>(client, `users/${userId()}/favorites/playlists`, { order: 'DATE', orderDirection: 'DESC' }, { signal, cache: NEVER_CACHE });
            // Tidal lists the playlists the user created among the favourites: those are not follows
            return parseFollowedPlaylists(items).filter((entry) => entry.playlist.ownerId !== String(userId()));
        },
        followPlaylist: (uuid, signal) => client.write('POST', `users/${userId()}/favorites/playlists`, { uuids: uuid }, { signal }),
        unfollowPlaylist: (uuid, signal) => client.write('DELETE', `users/${userId()}/favorites/playlists/${uuid}`, {}, { signal }),
        async savedMixes(signal) {
            const mixes: SavedMix[] = [];
            const seen = new Set<string>();
            let cursor: string | undefined;
            for (let pages = 0; pages < MAX_MIX_PAGES; pages++) {
                const query: Query = { limit: MIX_PAGE_SIZE, cursor };
                const page = await getJson<TidalCollectionMixesJson>(client, 'my-collection/mixes', query, { api: 'v2', signal, cache: NEVER_CACHE });
                const fresh = parseCollectionMixes(page).filter((mix) => !seen.has(mix.playlist.refs[0].id));
                fresh.forEach((mix) => seen.add(mix.playlist.refs[0].id));
                mixes.push(...fresh);
                // a cursor that keeps answering the same page must not loop
                if (!page.cursor || !fresh.length) {
                    break;
                }
                cursor = page.cursor;
            }
            return mixes;
        },
        saveMixes: (ids, signal) => changeMixes(ids, false, signal),
        removeMixes: (ids, signal) => changeMixes(ids, true, signal)
    };
}
