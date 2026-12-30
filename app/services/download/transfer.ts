import { cancelRequest, request } from '@nativescript-community/https';
import { File, Utils } from '@nativescript/core';
import { TransferError, type TransferPort } from '~/core/download/ports';
import { AbortError } from '~/core/source';

let nextTag = 0;
let fetched = 0;
/** Every byte[] that crosses into JS stays alive until V8 collects its ArrayBuffer, and V8 does not feel the Java heap: a 44 MB HLS download filled the 192 MB heap. */
const GC_EVERY_FETCHES = 8;

function failure(status: number | undefined, error: unknown): TransferError {
    return new TransferError(status, error instanceof Error ? error.message : String(error));
}

/** Runs `work` with a request tag that `signal` cancels natively. */
async function cancellable<T>(signal: AbortSignal | undefined, work: (tag: string) => Promise<T>): Promise<T> {
    if (signal?.aborted) {
        throw new AbortError();
    }
    const tag = `mp-dl-${++nextTag}`;
    const abort = () => cancelRequest(tag);
    signal?.addEventListener('abort', abort);
    try {
        return await work(tag);
    } catch (error) {
        if (signal?.aborted) {
            throw new AbortError();
        }
        throw error;
    } finally {
        signal?.removeEventListener('abort', abort);
    }
}

export const nativeTransfer: TransferPort = {
    downloadFile: ({ url, headers, tempPath, signal, onProgress }) =>
        cancellable(signal, async (tag) => {
            // the plugin writes the body here and goes on from what is there when the same file comes back
            const partial = `${tempPath}.dl`;
            try {
                const response = await request({ tag, url, method: 'GET', headers, timeout: 30, resumeFile: partial, onProgress, cachePolicy: 'noCache' });
                const status = response.statusCode ?? 0;
                if (status < 200 || status >= 300) {
                    throw new TransferError(status, `Download answered ${status}`);
                }
                const file = await response.content?.toFile(tempPath);
                return file?.size ?? File.fromPath(tempPath).size;
            } catch (error) {
                throw error instanceof TransferError ? error : failure(undefined, error);
            }
        }),
    fetchBytes: (url, headers, signal) =>
        cancellable(signal, async (tag) => {
            try {
                const response = await request({ tag, url, method: 'GET', headers, timeout: 30, cachePolicy: 'noCache' });
                const status = response.statusCode ?? 0;
                if (status < 200 || status >= 300) {
                    throw new TransferError(status, `Request answered ${status}`);
                }
                const buffer = await response.content?.toArrayBufferAsync();
                if (++fetched % GC_EVERY_FETCHES === 0) {
                    Utils.GC();
                }
                return buffer ? new Uint8Array(buffer) : new Uint8Array();
            } catch (error) {
                throw error instanceof TransferError ? error : failure(undefined, error);
            }
        }),
    discard: async (tempPath) => {
        for (const suffix of ['', '.dl', '.dl.resume']) {
            if (File.exists(tempPath + suffix)) {
                File.fromPath(tempPath + suffix).removeSync();
            }
        }
    }
};
