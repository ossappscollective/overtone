import { type HttpPort, isAbortError } from '../source';
import { HlsError, assertAssemblable, codecName, highestBandwidthVariant, looksLikeMp4, parsePlaylist } from './hls';
import type { FilePort, TransferPort } from './ports';

/** What survives a restart: segments are appended in order, so the file holds exactly `segmentsDone` segments (plus the init segment) when its size equals `bytes`. */
export interface HlsResume {
    totalSegments: number;
    segmentsDone: number;
    bytes: number;
}

export interface HlsDownloadOptions {
    manifestUrl: string;
    headers?: Record<string, string>;
    http: HttpPort;
    transfer: TransferPort;
    files: FilePort;
    tempPath: string;
    signal?: AbortSignal;
    resume?: HlsResume;
    onProgress(progress: { segmentsDone: number; totalSegments: number; bytes: number }): void;
    /** Called as the resume state moves on, so the caller can persist it. */
    onResume(resume: HlsResume): void;
    segmentAttempts?: number;
}

async function playlistText(http: HttpPort, url: string, headers: Record<string, string> | undefined, signal?: AbortSignal): Promise<string> {
    const response = await http.request({ url, headers, cache: { policy: 'noCache' }, signal });
    if (response.status < 200 || response.status >= 300) {
        throw new HlsError('malformed', `Playlist request answered ${response.status}`);
    }
    return response.text();
}

/** Init segment and media segments concatenated in order into one fMP4 at `tempPath`. Port of TidalSwift's `HLSStreaming.assemble`. */
export async function downloadHls(options: HlsDownloadOptions): Promise<{ bytes: number; codec?: string }> {
    const { http, transfer, files, tempPath, signal, headers } = options;
    const master = parsePlaylist(await playlistText(http, options.manifestUrl, headers, signal), options.manifestUrl);
    let codec: string | undefined;
    let mediaPlaylist = master;
    if (master.kind === 'master') {
        const variant = highestBandwidthVariant(master.variants);
        codec = codecName(variant.codecs);
        mediaPlaylist = parsePlaylist(await playlistText(http, variant.url, headers, signal), variant.url);
    }
    if (mediaPlaylist.kind !== 'media') {
        throw new HlsError('malformed', 'The variant is not a media playlist');
    }
    const { media } = mediaPlaylist;
    assertAssemblable(media);
    const total = media.segmentUrls.length;
    const resumable = options.resume && options.resume.totalSegments === total && (await files.exists(tempPath)) && (await files.size(tempPath)) === options.resume.bytes;
    let bytes = 0;
    let done = 0;
    if (resumable && options.resume) {
        ({ bytes, segmentsDone: done } = options.resume);
    } else {
        await files.remove(tempPath);
        const init = await transfer.fetchBytes(media.initUrl, headers, signal);
        await files.append(tempPath, init);
        bytes = init.length;
    }
    const attempts = options.segmentAttempts ?? 3;
    for (let index = done; index < total; index++) {
        const segment = await fetchWithRetry(() => transfer.fetchBytes(media.segmentUrls[index], headers, signal), attempts, signal);
        await files.append(tempPath, segment);
        bytes += segment.length;
        done = index + 1;
        options.onProgress({ segmentsDone: done, totalSegments: total, bytes });
        options.onResume({ totalSegments: total, segmentsDone: done, bytes });
    }
    const head = await files.source(tempPath).read(0, 16);
    if (!looksLikeMp4(head, bytes)) {
        await files.remove(tempPath);
        throw new HlsError('notPlayable', 'The downloaded stream is not a playable MP4 file');
    }
    return { bytes, codec };
}

async function fetchWithRetry<T>(fetch: () => Promise<T>, attempts: number, signal?: AbortSignal): Promise<T> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= attempts; attempt++) {
        try {
            return await fetch();
        } catch (error) {
            if (isAbortError(error) || signal?.aborted) {
                throw error;
            }
            lastError = error;
        }
    }
    throw lastError;
}
