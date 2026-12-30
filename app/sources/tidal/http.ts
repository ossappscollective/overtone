import { type Page, type Query, type RequestOptions, type TidalClient } from './client';

export type TidalApi = 'v1' | 'v2' | 'openApi';

export interface JsonOptions extends RequestOptions {
    /** Which host `path` is relative to. Defaults to `v1`. */
    api?: TidalApi;
}

/** GET `path` on one of the Tidal hosts and type the answer. Parsing is the caller's job. */
export function getJson<T>(client: TidalClient, path: string, params: Query = {}, options: JsonOptions = {}): Promise<T> {
    const { api = 'v1', ...request } = options;
    return client[api]<T>(path, params, request);
}

export interface FetchAllOptions extends JsonOptions {
    /** Items per request. Defaults to 100. */
    pageSize?: number;
    /** Stop after this many items. Defaults to no limit. */
    max?: number;
}

/** The items of a `limit` / `offset` list, page after page until `totalNumberOfItems` or `max` is reached. An empty page ends the walk, whatever the total says. */
export async function fetchAll<T>(client: TidalClient, path: string, params: Query = {}, options: FetchAllOptions = {}): Promise<T[]> {
    const { pageSize = 100, max = Infinity, ...request } = options;
    const items: T[] = [];
    for (let offset = 0; items.length < max; offset += pageSize) {
        const page = await getJson<Page<T>>(client, path, { ...params, limit: pageSize, offset }, request);
        items.push(...page.items);
        if (!page.items.length || offset + pageSize >= (page.totalNumberOfItems ?? 0)) {
            break;
        }
    }
    return items.slice(0, max);
}

/** A `pages/<name>` document (home, explore, genre pages...) as the raw JSON; turning its modules into entities is up to the caller. `path` may leave out the `pages/` prefix. */
export function page<T = unknown>(client: TidalClient, path: string, params: Query = {}, options: RequestOptions = {}): Promise<T> {
    return client.v1<T>(path.startsWith('pages/') ? path : `pages/${path}`, { deviceType: 'DESKTOP', ...params }, options);
}
