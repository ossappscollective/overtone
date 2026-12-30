import { cancelRequest, request } from '@nativescript-community/https';
import { type ImageSource } from '@nativescript/core';
import { setupHttpCache } from './http';

const FETCH_TIMEOUT_MS = 10_000;
const pending = new Map<string, Promise<ImageSource | undefined>>();
let nextTag = 0;

/** A cover as an `ImageSource` for the lock screen and the notification, through the https plugin so the response lands in (and comes from) its disk cache. Covers never change under their url, hence the long max age. Resolves `undefined` when the cover cannot be had; a request that hangs is cancelled so the next call starts afresh. */
export function fetchArtwork(url: string): Promise<ImageSource | undefined> {
    const existing = pending.get(url);
    if (existing) {
        return existing;
    }
    setupHttpCache();
    const tag = `mp-artwork-${++nextTag}`;
    const fetched = request({ tag, url, method: 'GET', forceCacheMaxAge: 30 * 24 * 3600, timeout: 15 })
        .then((response) => response.content?.toImage())
        .catch((error) => (DEV_LOG && console.log('[artwork] fetch failed', url, error), undefined));
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<undefined>((resolve) => {
        timer = setTimeout(() => {
            DEV_LOG && console.log('[artwork] fetch timed out', url);
            cancelRequest(tag);
            resolve(undefined);
        }, FETCH_TIMEOUT_MS);
    });
    const load = Promise.race([fetched, timedOut]).finally(() => {
        clearTimeout(timer);
        pending.delete(url);
    });
    pending.set(url, load);
    return load;
}
