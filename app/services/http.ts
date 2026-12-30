import { CachePolicy as NativeCachePolicy, cancelRequest, getManager, request, setCache } from '@nativescript-community/https';
import { Utils, knownFolders, path } from '@nativescript/core';
import { get } from 'svelte/store';
import { cacheSizeMb } from '~/services/tidal/tidalSettings';
import { AbortError, type HttpPort, type HttpRequest, type HttpResponse } from '~/core/source';

let cacheReady = false;
let nextTag = 0;

/** One disk cache for every request of the app, in the cache folder the system may purge. Its size is the "Cache size" setting, read when the app starts. Safe to call twice. */
export function setupHttpCache() {
    if (cacheReady) {
        return;
    }
    cacheReady = true;
    const diskLocation = __ANDROID__ ? path.join(Utils.android.getApplicationContext().getCacheDir().getAbsolutePath(), 'http') : path.join(knownFolders.temp().path, 'http');
    setCache({ diskLocation, diskSize: get(cacheSizeMb) * 1024 * 1024, memorySize: 8 * 1024 * 1024 });
}

/** The OkHttp client of the https plugin, so `ui-image` downloads covers through the same connections, cache and interceptors. Android only. */
export function sharedOkHttpClient() {
    return __ANDROID__ ? getManager() : undefined;
}

function cachePolicyOf(policy: NonNullable<HttpRequest['cache']>['policy']): NativeCachePolicy | undefined {
    return policy && policy !== 'default' ? policy : undefined;
}

export const nativeHttp: HttpPort = {
    async request(options: HttpRequest): Promise<HttpResponse> {
        if (options.signal?.aborted) {
            throw new AbortError();
        }
        setupHttpCache();
        const headers: Record<string, string> = { ...options.headers };
        let content: string | undefined;
        let form: Record<string, string> | undefined;
        if (options.form) {
            // the plugin url-encodes an object `body` itself when the Content-Type says so, and ignores `content` then (it throws on the missing body)
            form = options.form;
            headers['Content-Type'] = 'application/x-www-form-urlencoded';
        } else if (options.body !== undefined) {
            content = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
            headers['Content-Type'] ??= 'application/json';
        }
        const tag = `mp-${++nextTag}`;
        const abort = () => cancelRequest(tag);
        options.signal?.addEventListener('abort', abort);
        try {
            const response = await request({
                tag,
                url: options.url,
                method: options.method ?? 'GET',
                headers,
                content,
                body: form,
                timeout: 15,
                cachePolicy: cachePolicyOf(options.cache?.policy),
                forceCacheMaxAge: options.method && options.method !== 'GET' ? undefined : options.cache?.maxAgeSeconds
            });
            if (options.signal?.aborted) {
                throw new AbortError();
            }
            const body = response.content;
            return {
                status: response.statusCode ?? 0,
                headers: (response.headers as Record<string, string>) ?? {},
                text: async () => (body ? await body.toStringAsync() : ''),
                json: async <T>() => (body ? ((await body.toJSONAsync()) as T) : ({} as T))
            };
        } catch (error) {
            if (options.signal?.aborted) {
                throw new AbortError();
            }
            throw error;
        } finally {
            options.signal?.removeEventListener('abort', abort);
        }
    }
};
